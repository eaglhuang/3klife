/** 扣款中斷表：道具／券／糧／材料／精力／結義點數／升級／一次性領取。一個入口一列。 */
import { TestSuite } from './TestRunner';
import { crashTest, withFreshSingletons, CostCtx, CostRow, readData, tick } from './CostCrashRig';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { createLocalApi, LocalApiBundle } from '../assets/scripts/core/api/localserver/createLocalApi';
import { GachaWalletPort } from '../assets/scripts/core/api/localserver/GachaWalletPort';
import { SilverRoutedWallet } from '../assets/scripts/core/api/localserver/SilverWalletPort';
import { registerOutingBoxEffects } from '../assets/scripts/core/outing/OutingBoxEffects';
import { outingBoxGrantKey } from '../assets/scripts/core/outing/MysteryBox';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { claimYear1GoalReward } from '../assets/scripts/core/systems/Year1GoalsReward';
import { Year1GoalsController } from '../assets/scripts/ui/core/Year1GoalsController';
import { WishAltarController } from '../assets/scripts/ui/core/WishAltarController';
import { TournamentPanelController } from '../assets/scripts/ui/core/TournamentPanelController';
import { territoryUpgradeOf } from '../assets/scripts/ui/scenes/lobby/LobbyRivalUpgrade';
import { bagHostOf } from '../assets/scripts/ui/scenes/lobby/LobbyStorageModel';
import { createTournamentState } from '../assets/scripts/core/systems/TournamentLocal';
import { startWish } from '../assets/scripts/core/systems/WishPool';
import { isLifeWishClaimed, deriveWish, LIFE_WISHES_CONFIG } from '../assets/scripts/core/life/LifeWishes';
import { DEFAULT_LIFE_SKILLS } from '../assets/scripts/core/life/LifeSkills';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { DEFAULT_LIFE_GOODS, DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';
import { loginDayOf } from '../assets/scripts/core/systems/LoginStreak';
import { mockSeasonPassLevelUp } from '../assets/scripts/core/systems/SeasonPass';
import { ITEM_GOV_BOOST_FARMING } from '../assets/scripts/core/systems/ItemDef';
import * as inv from '../assets/scripts/core/systems/PlayerInventory';
import * as def from '../assets/scripts/core/systems/ItemDef';
import { ITEM_EXTREME_CHALLENGE_ORDER } from '../assets/scripts/core/systems/ExtremeTaskBoard';
import type { Year1GoalDef } from '../assets/scripts/core/systems/Year1Goals';
import type { Year1RewardKind } from '../assets/scripts/core/systems/Year1GoalsReward';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const NOW = Date.UTC(2026, 10, 2, 4);
const rewardConfig = () => normalizeRewardConfig(readData('reward-config'));

// ── 接線（與 ServiceLoader 同款：本機 API＋ApiSaveGateway）。開檔前就要接，所以掛在 load 上 ──
const bundles = new WeakMap<GameSession, LocalApiBundle>();
const nurturePorts = new WeakMap<GameSession, any>();

function wire(session: GameSession): LocalApiBundle {
    const have = bundles.get(session);
    if (have) return have;
    const store = (session as any)._save;
    const bundle = createLocalApi(store, { now: () => 1_000 });
    bundles.set(session, bundle);
    session.setSaveService(new ApiSaveGateway(bundle.api, store));
    session.setRandomSource(() => 0.4);
    // 市井奇遇資料開關預設關；本表照開著的樣子測
    session.setStreetEncounterEnabled(true);
    bundle.setItemAuthority(session.itemAuthority());
    session.setItemApi(bundle.api);
    bundle.setRewardAuthority(session.rewardAuthority());
    bundle.setRewardConfig(rewardConfig());
    bundle.registerRewardEffect('grain', (effect: any) => {
        const { applied } = session.creditMilitaryFood(Math.trunc(effect.amount));
        return { applied: { ...effect, amount: applied }, trace: [`GRAIN+${applied}`], undo: async () => { session.creditMilitaryFood(-applied); } };
    });
    registerOutingBoxEffects((kind, handler) => bundle.registerRewardEffect(kind, handler), session);
    session.setRewardApi(bundle.api);
    const port = {
        state: null as any,
        getState() { return this.state ? JSON.parse(JSON.stringify(this.state)) : undefined; },
        restoreState(next: any) { this.state = next ? JSON.parse(JSON.stringify(next)) : null; },
    };
    nurturePorts.set(session, port);
    session.setNurtureStatePort(port as any);
    return bundle;
}

/** 接好錢包（要拿到 ctx 才行） */
function full(c: CostCtx): LocalApiBundle {
    const bundle = wire(c.session);
    bundle.setWallet(new SilverRoutedWallet(new GachaWalletPort(c.gacha as never), c.session.silverLedger));
    return bundle;
}

const settle = async (): Promise<void> => { for (let i = 0; i < 12; i++) await tick(); };
const s = (c: CostCtx): any => c.session;
const count = (c: CostCtx, id: string): number => c.session.itemCount(id);
const give = async (c: CostCtx, id: string, n: number): Promise<void> => { full(c); await c.session.addItem(id, n, 'SHOP'); };
const general = (c: CostCtx, id: string): any => c.session.roster.find((g) => g.id === id) ?? {};
const gen = (id: string, extra: Record<string, unknown> = {}): GeneralConfig => ({
    id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, str: 60, int: 60, lea: 60, pol: 60, cha: 60, luk: 40,
    vitality: 100, maxVitality: 100, maxLifespan: 70, genes: [], learnedTactics: [], fate: { choice: 'accept' }, ...extra,
}) as unknown as GeneralConfig;

/** 大廳私有方法：用真的 LobbyScene.prototype，只給它需要的欄位 */
function lobby(c: CostCtx, fields: Record<string, unknown>): any {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    services().initialize();
    (services() as any).session = c.session;
    const scene = Object.create(LobbyScene.prototype);
    Object.assign(scene, { _localGachaService: c.gacha }, fields);
    return scene;
}

const oracleProbe = (name: string, probe: (c: CostCtx) => Promise<boolean>, done: (c: CostCtx) => boolean): CostRow => ({
    name,
    arrange: (c) => give(c, def.ITEM_ORACLE_TOKEN, 6),
    act: (c) => probe(c),
    cost: (c) => count(c, def.ITEM_ORACLE_TOKEN),
    effect: done,
});

const RELIEF_GOOD = 'good_smithing';
const QR_STAGE = 'encounter-1';
const reliefItem = productItemIdOf(RELIEF_GOOD, DEFAULT_PRODUCT_STOCK_CONFIG);

const wishAltar = (c: CostCtx, nowMs: number): WishAltarController => new WishAltarController({
    now: () => nowMs,
    pool: () => c.session.wishPool,
    speedCards: () => count(c, def.ITEM_WISH_SPEED_CARD),
    startWish: (itemId, t) => c.session.startWish(itemId, t),
    speedUp: (wishId, cards, t) => c.session.speedUpWish(wishId, cards, t),
    claim: (t) => c.session.claimWishes(t),
});
const arrangeWish = async (c: CostCtx): Promise<void> => {
    full(c);
    const started = startWish(c.session.wishPool, def.ITEM_VITALITY_PILL, NOW);
    if ('reason' in started) throw new Error(`startWish ${started.reason}`);
    s(c)._wishPool = started.state;
};

const WISH_GENERAL = 'gen_claim_1';
const WISH_FRIENDS = ['friend_a', 'friend_b', 'friend_c'];
const WISH_STATS = { str: 10, int: 10, lea: 10, pol: 10, cha: 90, luk: 10 };
const lifeWishOf = () => deriveWish(WISH_GENERAL, WISH_STATS, LIFE_WISHES_CONFIG.seed, { skillIds: DEFAULT_LIFE_SKILLS.skills.map((x) => x.id), friendIds: WISH_FRIENDS })!;

const y1Goals = (c: CostCtx): Year1GoalsController => {
    const bundle = full(c);
    return new Year1GoalsController({
        session: {
            get year1Goals() { return c.session.year1Goals; },
            markYear1GoalClaimed: (id: string) => c.session.markYear1GoalClaimed(id),
            excludeFromYearSilverIncome: (n: number) => c.session.excludeFromYearSilverIncome(n),
        } as never,
        claim: (goal: Year1GoalDef, kind: Year1RewardKind) => claimYear1GoalReward(bundle.api, goal, kind),
        t: (key: string) => key,
        get table() { return c.session.year1GoalTable; },
        toast: () => undefined,
    } as never);
};

export const ITEM_ROWS: CostRow[] = [
    {
        name: '治理效率道具 useGovernanceEfficiencyItem',
        arrange: (c) => give(c, ITEM_GOV_BOOST_FARMING, 2),
        act: (c) => c.session.useGovernanceEfficiencyItem(ITEM_GOV_BOOST_FARMING),
        cost: (c) => count(c, ITEM_GOV_BOOST_FARMING),
        effect: (c) => s(c)._governanceBoosts,
    },
    {
        name: '血脈歸宗令 mergeBloodlineFor',
        roster: [gen('v1', { bloodlineId: 'BL', genes: [{ id: 'F1', type: 'Red' }] }), gen('v2', { bloodlineId: 'BL', genes: [{ id: 'F2', type: 'Red' }, { id: 'F3', type: 'Red' }] })],
        arrange: (c) => give(c, inv.ITEM_MERGE_TOKEN, 2),
        act: (c) => c.session.mergeBloodlineFor('v1', 'v2'),
        cost: (c) => count(c, inv.ITEM_MERGE_TOKEN),
        effect: (c) => [general(c, 'v1').genes?.length, general(c, 'v2').mergedOutFactors ?? []],
    },
    oracleProbe('求籤令 譜牒密考 probePedigree', (c) => c.session.probePedigree('a', 'b'), (c) => c.session.isPedigreeProbed('a', 'b')),
    oracleProbe('求籤令 隱藏血脈 probeHiddenLineage', (c) => c.session.probeHiddenLineage('a', 'b'), (c) => c.session.isHiddenLineageProbed('a', 'b')),
    oracleProbe('求籤令 單維細查 probeStat', (c) => c.session.probeStat('a', 'str'), (c) => c.session.isStatProbed('a', 'str')),
    {
        name: '試用券招募 hireTrialMercenary',
        arrange: (c) => { full(c); },
        act: (c) => c.session.hireTrialMercenary('merc-9', gen('gen-9')),
        cost: (c) => count(c, inv.ITEM_TRIAL_TICKET),
        effect: (c) => c.session.mercenaries.mercenaries.map((m) => m.uid),
    },
    {
        name: '轉職令 changeJob',
        roster: [gen('liu', { age: 20, primaryClass: 'Warrior' })],
        arrange: (c) => give(c, inv.ITEM_JOB_CHANGE_ORDER, 2),
        act: (c) => c.session.changeJob('liu', 'Scholar'),
        cost: (c) => count(c, inv.ITEM_JOB_CHANGE_ORDER),
        effect: (c) => general(c, 'liu').subClass ?? null,
    },
    {
        name: '名將傳道令 performLegendaryMentoringFor（傳承）',
        arrange: async (c) => {
            await give(c, def.ITEM_LEGENDARY_MENTORING_TICKET, 2);
            nurturePorts.get(c.session).state = { sessions: [{ sessionId: 's1', childId: 'kid', status: 'active', round: 3, mentoringModeLog: [] }], admission: { season: 0, used: 0 } };
        },
        act: (c) => c.session.performLegendaryMentoringFor('gen-a', 'kid', 'SKILL_A'),
        cost: (c) => count(c, def.ITEM_LEGENDARY_MENTORING_TICKET),
        effect: (c) => nurturePorts.get(c.session).state?.sessions[0].mentoringModeLog?.length ?? 0,
    },
    {
        name: '補元散 usePillOnGeneral（精力）',
        roster: [gen('g1', { vitality: 10 })],
        arrange: (c) => give(c, def.ITEM_VITALITY_PILL, 3),
        act: (c) => c.session.usePillOnGeneral('g1', 'vitalityPill'),
        cost: (c) => count(c, def.ITEM_VITALITY_PILL),
        effect: (c) => general(c, 'g1').vitality,
    },
    {
        name: '延壽丹 useLongevityPillOnGeneral',
        roster: [gen('g1')],
        arrange: (c) => give(c, def.ITEM_LONGEVITY_PILL, 3),
        act: (c) => c.session.useLongevityPillOnGeneral('g1'),
        cost: (c) => count(c, def.ITEM_LONGEVITY_PILL),
        effect: (c) => general(c, 'g1').maxLifespan,
    },
    {
        name: '外交拜帖錦囊 sendRivalGiftWithLetter',
        arrange: async (c) => { await give(c, def.ITEM_DIPLOMACY_LETTER, 2); c.gold.grantGold(100000); },
        act: (c) => c.session.sendRivalGiftWithLetter((s(c)._rivals.nations[0] as { id: string }).id, { gold: c.gold.gold(), spend: (n) => { c.gold.spendGold(n); } }),
        cost: (c) => `${count(c, def.ITEM_DIPLOMACY_LETTER)}/${c.gold.gold()}` as never,
        effect: (c) => s(c)._rivals,
    },
    {
        name: '許願加速卡 WishAltarController.tapSlot（大廳：有變動才 save）',
        arrange: async (c) => { await arrangeWish(c); await give(c, def.ITEM_WISH_SPEED_CARD, 3); },
        act: (c) => { if (wishAltar(c, NOW).tapSlot(0)) void c.session.save(); },
        cost: (c) => count(c, def.ITEM_WISH_SPEED_CARD),
        effect: (c) => c.session.wishPool.activeWishes,
    },
    {
        name: '許願領取 WishAltarController.claim（大廳：有變動才 save）',
        arrange: arrangeWish,
        act: (c) => { if (wishAltar(c, NOW + 72 * 3600_000).claim()) void c.session.save(); },
        cost: (c) => c.session.wishPool.activeWishes.length,
        effect: (c) => count(c, def.ITEM_VITALITY_PILL),
    },
    {
        name: '背包刷新券 bagHostOf.useItem＋onUsed',
        arrange: (c) => give(c, def.ITEM_REFRESH, 2),
        act: (c) => {
            const host = bagHostOf({ session: () => c.session, refresh: () => undefined, now: () => NOW } as never);
            if (host.useItem(def.ITEM_REFRESH, NOW + (10 - count(c, def.ITEM_REFRESH)) * 1000).ok) host.onUsed!();
        },
        cost: (c) => count(c, def.ITEM_REFRESH),
        effect: (c) => s(c)._femaleSystem,
    },
    {
        name: '市井奇遇 出資重鑄（黃金＋木材） resolveCityEncounter',
        roster: [gen('lead')],
        arrange: async (c) => {
            await give(c, def.ITEM_WOOD, 80);
            c.gold.grantGold(500);
            s(c)._seasonChronicle = { ...s(c)._seasonChronicle, season: c.session.gameTime.totalSeasonsElapsed, encounterId: 'BLACKSMITH', encounterChoice: null };
        },
        act: (c) => c.session.resolveCityEncounter(0, c.gold),
        cost: (c) => `${c.gold.gold()}/${count(c, def.ITEM_WOOD)}` as never,
        effect: (c) => general(c, 'lead').str,
    },
    {
        name: '極限挑戰令 startExtremeTask（免費次數用完）',
        arrange: async (c) => {
            await give(c, ITEM_EXTREME_CHALLENGE_ORDER, 2);
            for (let i = 0; i < 20 && c.session.extremeTaskStatus(NOW).freeLeft > 0; i++) await c.session.startExtremeTask(NOW);
        },
        act: (c) => c.session.startExtremeTask(NOW),
        cost: (c) => count(c, ITEM_EXTREME_CHALLENGE_ORDER),
        effect: (c) => s(c)._extremeTask,
    },
    {
        name: '極限任務領獎 LobbyScene._claimExtremeRewards',
        arrange: (c) => {
            full(c);
            s(c)._extremeTask = { ...s(c)._extremeTask, rewards: [{ kind: 'item', itemId: inv.ITEM_JOB_CHANGE_ORDER, count: 1 }, { kind: 'grain', amount: 10 }, { kind: 'gold', amount: 100 }] };
            s(c)._military = { ...s(c)._military, food: 0 };
        },
        act: (c) => lobby(c, {})._claimExtremeRewards(),
        cost: (c) => s(c)._extremeTask.rewards.length,
        effect: (c) => [count(c, inv.ITEM_JOB_CHANGE_ORDER), c.session.military.food, c.gold.gold()],
    },
    {
        name: '欠薪賑濟 giftPayrollRelief（庫房成品）',
        roster: [gen('debtor', { generalRank: 1 })],
        arrange: async (c) => {
            const res = await full(c).api.cmd('item.grant', { itemId: reliefItem, qty: 2, source: 'REWARD' });
            if (res.ok === false) throw new Error(JSON.stringify(res));
            if (!DEFAULT_LIFE_GOODS.get(RELIEF_GOOD)) throw new Error('no good');
            s(c)._salaryLedger = { arrears: { debtor: 2 }, lastSettledSeason: 0, warned: [] };
        },
        act: async (c) => {
            // 欠薪帳由 salaryLedger 進存檔；若沒進，重開後本列會先在「備料重開後要一樣」擋下
            await c.session.giftPayrollRelief('debtor', RELIEF_GOOD);
        },
        cost: (c) => count(c, reliefItem),
        effect: (c) => [s(c)._tallyLoyalty.debtor?.loyalty ?? null, c.session.payrollGiftLog],
    },
    {
        name: '領地升級（黃金＋糧） territoryUpgradeOf',
        arrange: (c) => { full(c); c.gold.grantGold(1_000_000); s(c)._military = { ...s(c)._military, food: 1_000_000 }; },
        act: (c) => { territoryUpgradeOf(c.session, c.gold.spendGold); },
        cost: (c) => `${c.gold.gold()}/${c.session.military.food}` as never,
        effect: (c) => c.session.pendingTerritoryLevel,
    },
    {
        name: '戰法習得（TP） learnTactic',
        roster: [gen('kid', { int: 90 })],
        arrange: (c) => {
            full(c);
            nurturePorts.get(c.session).state = { sessions: [{ sessionId: 's1', childId: 'kid', status: 'completed', tp: 60, mentors: [{ id: 'm1', inspire: { events: [{ eventId: 'e-TAC_A', tacticId: 'TAC_A' }], friendshipBonusByStar: [0] } }], inspiredKeys: ['m1:e-TAC_A'] }], admission: { season: 0, used: 0 } };
        },
        act: (c) => c.session.learnTactic('kid', 'TAC_A'),
        cost: (c) => nurturePorts.get(c.session).state?.sessions[0].tp,
        effect: (c) => general(c, 'kid').learnedTactics,
    },
    {
        name: '每日補貼 LobbyScene._claimDailySubsidy',
        arrange: (c) => { full(c); s(c)._military = { ...s(c)._military, food: 0, cityTroops: 0 }; },
        act: (c) => lobby(c, {
            _subsidySettled: false, _openingUiReady: true, _isOpeningInProgress: () => false,
            _reserveSubsidy: () => undefined, _flushPendingSubsidy: () => undefined,
        })._claimDailySubsidy(),
        cost: (c) => (c.session.dailySubsidy ? 1 : 0),
        effect: (c) => [c.session.military.food, c.session.military.cityTroops, c.gold.gold()],
    },
    {
        name: '每日靈玉（登入） recordLoginAt',
        arrange: (c) => { full(c); },
        act: async (c) => { full(c); c.session.recordLoginAt(NOW, c.gold.grantGold); await settle(); },
        cost: (c) => s(c)._rewardMeta.grants.filter((g: { key: string }) => g.key.toLowerCase().includes('jade')).length,
        effect: (c) => c.gacha.getCurrencyAmount('gems' as never),
    },
    {
        name: '每日靈玉（出巡） claimOutingDailyJade',
        arrange: (c) => { full(c); },
        act: async (c) => { full(c); await c.session.claimOutingDailyJade(NOW); await settle(); },
        cost: (c) => s(c)._rewardMeta.grants.length,
        effect: (c) => c.gacha.getCurrencyAmount('gems' as never),
    },
    {
        name: '出巡盲盒（黃金） claimOutingBox',
        arrange: (c) => { full(c); },
        act: async (c) => { full(c); await c.session.claimOutingBox('gold', 120, 'm1#season3'); await settle(); },
        cost: (c) => (c.session.hasOutingBoxGrant('m1#season3') ? 1 : 0),
        effect: (c) => c.gold.gold(),
    },
    {
        name: '出巡盲盒（糧草） claimOutingBox',
        arrange: (c) => { full(c); s(c)._military = { ...s(c)._military, food: 0 }; },
        act: async (c) => { full(c); await c.session.claimOutingBox('grain', grainAmount(), 'm2#season3'); await settle(); },
        cost: (c) => (s(c)._rewardMeta.grants.some((g: { key: string }) => g.key === outingBoxGrantKey('m2#season3')) ? 1 : 0),
        effect: (c) => c.session.military.food,
    },
    {
        name: '首年目標領獎 Year1GoalsController.settle',
        arrange: (c) => {
            full(c);
            s(c)._year1Goals = { ...s(c)._year1Goals, completed: [c.session.year1GoalTable.goals[0].id], claimed: [] };
        },
        act: async (c) => { await y1Goals(c).settle(); await settle(); },
        // 擋重領的是發放紀錄（grantKey）；claimed 清單晚一筆無妨，重跑會回放不再給
        cost: (c) => c.session.rewardAuthority().meta().grants.length,
        effect: (c) => [c.session.silverLedger.silverBalance(), count(c, 'item-weather-wind')],
    },
    {
        name: '錦標賽賽季獎 TournamentPanelController.claim（大廳：有變動才 save）',
        arrange: (c) => {
            full(c);
            s(c)._tournament = { ...createTournamentState(NOW), seasonIndex: 2, history: [{ seasonIndex: 1, finalPoints: 0, finalTier: 'BRONZE', snapshotId: 'snap', rewardClaimed: false }] };
        },
        act: (c) => {
            const panel = new TournamentPanelController({
                now: () => NOW,
                claimRewards: (t: number) => c.session.claimTournamentRewards(t, c.gold.grantGold),
            } as never);
            if (panel.claim()) void c.session.save();
        },
        cost: (c) => c.session.pendingTournamentRewards(NOW).length,
        effect: (c) => c.gold.gold(),
    },
    {
        name: '戰令一鍵領取 claimAllSeasonPass',
        arrange: (c) => { full(c); for (let i = 0; i < 10; i++) s(c)._seasonPass = mockSeasonPassLevelUp(s(c)._seasonPass); },
        act: (c) => c.session.claimAllSeasonPass(),
        cost: (c) => c.session.seasonPass.claimedFree.length,
        effect: (c) => c.session.inventory,
    },
    {
        name: '宗祠供奉 claimShrineOffering',
        arrange: (c) => { full(c); s(c)._clanPrestige = 1_000_000; },
        act: (c) => c.session.claimShrineOffering(NOW),
        cost: (c) => (c.session.canClaimShrineOffering(NOW) ? 0 : 1),
        effect: (c) => count(c, def.ITEM_VITALITY_PILL),
    },
    {
        name: '生活心願領取 claimLifeWish',
        arrange: (c) => {
            full(c);
            const wish = lifeWishOf() as unknown as { targetId: string; targetValue: number };
            FriendshipService.getInstance().addPair(WISH_GENERAL, wish.targetId, wish.targetValue, 'test');
            s(c)._military = { ...s(c)._military, food: 0 };
        },
        act: (c) => c.session.claimLifeWish(WISH_GENERAL, { stats: WISH_STATS, friendIds: WISH_FRIENDS }, c.gold.grantGold),
        cost: (c) => (isLifeWishClaimed(c.session.lifeWishClaimed, WISH_GENERAL) ? 1 : 0),
        effect: (c) => [c.session.military.food, c.gold.gold()],
    },
    {
        name: '復仇取回 LobbyScene._claimRevenge',
        arrange: (c) => {
            full(c);
            s(c)._playerLogs = [{ type: 'RESOURCE_LOW', at: 1, resource: '糧草', amount: 1000 }];
            s(c)._military = { ...s(c)._military, food: 0 };
        },
        act: (c) => lobby(c, { _dailyReport: { withoutRevenge: () => null }, _showToast: () => undefined })._claimRevenge(),
        cost: (c) => c.session.playerLogs.filter((l) => l.type === 'RESOURCE_LOW').length,
        effect: (c) => c.session.military.food,
    },
    {
        name: '民間尋訪（冷卻） performDungeonRescue',
        arrange: (c) => { full(c); },
        act: (c) => c.session.performDungeonRescue(NOW),
        cost: (c) => (s(c)._femaleSystem.rescueRefreshedAtMs === null ? 0 : 1),
        effect: (c) => c.session.roster.length,
    },
    {
        name: '軍令狀 spendQuickResolveUse（免費次數用完）',
        arrange: async (c) => {
            await give(c, 'ITEM_QUICK_RESOLVE_WRIT', 3);
            s(c)._clearedStageIds = [QR_STAGE];
            s(c)._quickResolve = { ...s(c)._quickResolve, daily: { day: loginDayOf(NOW), used: 3 } };
        },
        act: (c) => c.session.spendQuickResolveUse({ id: QR_STAGE } as never, NOW),
        cost: (c) => count(c, 'ITEM_QUICK_RESOLVE_WRIT'),
        effect: (c) => c.session.quickResolveUsedToday(NOW),
    },
    {
        name: '名酒宴飲 holdWineBanquet',
        roster: [gen('host'), gen('guest')],
        arrange: async (c) => { await give(c, def.ITEM_WINE_DUKANG, 3); s(c)._leadGeneralId = 'host'; },
        act: (c) => c.session.holdWineBanquet('DUKANG_WINE' as never, 'host', 'guest'),
        cost: (c) => count(c, def.ITEM_WINE_DUKANG),
        effect: (c) => FriendshipService.getInstance().getPair('host', 'guest'),
    },
    {
        name: '玩家上架扣庫房成品 listPlayerGoods',
        arrange: async (c) => {
            const res = await full(c).api.cmd('item.grant', { itemId: reliefItem, qty: 5, source: 'REWARD' });
            if (res.ok === false) throw new Error(JSON.stringify(res));
        },
        act: (c) => c.session.listPlayerGoods(RELIEF_GOOD, 1, DEFAULT_LIFE_GOODS.get(RELIEF_GOOD)!.basePrice),
        cost: (c) => count(c, reliefItem),
        effect: (c) => c.session.createSnapshot().marketListings?.length ?? 0,
    },
    {
        name: '結義（結義點數） bondMercenaryToRoster',
        arrange: async (c) => {
            full(c);
            await c.session.hireTrialMercenary('merc-1', gen('gen-9', { rarityTier: 'rare' }));
            s(c)._mercenaries = { ...s(c)._mercenaries, mercenaries: s(c)._mercenaries.mercenaries.map((m: object) => ({ ...m, status: 'Trial', affection: 60, daysLeft: 0 })) };
            s(c)._bondPoints = 9999;
        },
        act: (c) => c.session.bondMercenaryToRoster('merc-1', gen('gen-9', { rarityTier: 'rare' }), false),
        cost: (c) => s(c)._bondPoints,
        effect: (c) => [c.session.roster.map((g) => g.id), c.session.mercenaries.mercenaries.map((m) => m.status)],
    },
];

function grainAmount(): number {
    const bundle = rewardConfig().bundles.find((b) => b.id.startsWith('BUNDLE_OUTING_BOX_GRAIN'));
    return (bundle!.effects[0] as unknown as { amount: number }).amount;
}

export function createCostCrashItemSuite(): TestSuite {
    const suite = new TestSuite('CostCrashItem 扣款中斷');
    for (const row of ITEM_ROWS) {
        suite.test(row.name, () => withFreshSingletons(async () => {
            const load = GameSession.prototype.load;
            GameSession.prototype.load = function (this: GameSession) { wire(this); return load.call(this); };
            try {
                await crashTest(row);
            } finally {
                GameSession.prototype.load = load;
            }
        }));
    }
    return suite;
}

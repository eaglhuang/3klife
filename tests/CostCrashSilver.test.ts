/** 扣款中斷表：銀兩（花和賺）。一種入口一列，走真正的入口。 */
import { TestSuite } from './TestRunner';
import { costSuite, CostRow, CostCtx, readData } from './CostCrashRig';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { SilverRoutedWallet } from '../assets/scripts/core/api/localserver/SilverWalletPort';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { normalizeItemConfig } from '../assets/scripts/shared/item/ItemConfig';
import { itemCount } from '../assets/scripts/core/systems/PlayerInventory';
import { GroceryShopController } from '../assets/scripts/core/economy/GroceryShopController';
import { parseGroceryShopConfig } from '../assets/scripts/core/economy/GroceryShopModel';
import { parseSeasonalPriceConfig } from '../assets/scripts/core/economy/SeasonalPriceDrift';
import { parseSeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';
import { DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';
import { PLAYER_SELLER_ID } from '../assets/scripts/core/economy/PlayerMarketListing';
import { KaimengPopupController } from '../assets/scripts/ui/core/KaimengFlowController';
import { replyToLetter, LifeLetterReplies } from '../assets/scripts/ui/life/LifeChatModel';
import { runLifeMarketSlot } from '../assets/scripts/ui/life/LifeMarketRunner';
import { claimShopReward } from '../assets/scripts/ui/life/LifeShopGameSettle';
import { claimStreetFirstVisitReward } from '../assets/scripts/ui/life/StreetEntry';
import { claimYearEndRewards, yearEndGrantKey } from '../assets/scripts/core/systems/YearEndCeremonyReward';
import { claimYear1GoalReward, year1GoalGrantKey } from '../assets/scripts/core/systems/Year1GoalsReward';
import { grantPlayerOriginGift } from '../assets/scripts/ui/core/PlayerOriginOpening';
import { LifeStreetEncounter } from '../assets/scripts/ui/life/cocos/LifeStreetEncounter';
import { realBundle } from './mission/missionTestKit';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const bundles = new WeakMap<CostCtx, ReturnType<typeof createLocalApi>>();

/** 同 ServiceLoader 的接法：錢包（銀兩走家族帳本）、物品、獎勵 */
function wire(c: CostCtx): ReturnType<typeof createLocalApi> {
    let b = bundles.get(c);
    if (b) return b;
    const service = (c.session as any)._save as PlayerSaveService;
    b = createLocalApi(service, { now: () => 1_000 });
    // 存檔出口同正式版：ApiSaveGateway → save.* 命令
    c.session.setSaveService(new ApiSaveGateway(b.api, service));
    b.setMarketHost(c.session.marketHost);
    const gachaWallet = {
        balance: (cur: string) => c.gacha.getCurrencyAmount(cur as any),
        spend: (cur: string, n: number) => c.gacha.spendCurrency(cur as any, n),
        credit: (cur: string, n: number) => { c.gacha.grantCurrency(cur as any, n); },
        snapshot: () => ({ gold: c.gacha.getCurrencyAmount('gold'), gems: c.gacha.getCurrencyAmount('gems') }),
    };
    b.setWallet(new SilverRoutedWallet(gachaWallet, c.session.silverLedger));
    b.setItemConfig(normalizeItemConfig(readData('item-config')));
    b.setItemAuthority(c.session.itemAuthority());
    b.setRewardConfig(normalizeRewardConfig(readData('reward-config')));
    b.setRewardAuthority(c.session.rewardAuthority());
    b.setGrainHost({ creditMilitaryFood: (n) => c.session.creditMilitaryFood(n) });
    c.session.setItemApi(b.api);
    bundles.set(c, b);
    return b;
}

const silver = (c: CostCtx): number => c.session.silverLedger.silverBalance();
const inject = (c: CostCtx, fields: Record<string, unknown>): void => { Object.assign(c.session as any, fields); };
const person = (id: string, extra: Record<string, unknown> = {}): GeneralConfig =>
    ({ id, name: id, faction: 'player', hp: 100, vitality: 100, maxVitality: 100, age: 25, gender: '女', ...extra }) as unknown as GeneralConfig;

const family = (c: CostCtx): void => { c.session.configureOccupancyMatrix(readData('occupancy-matrix')); };

/** 模組層的 services() 指到這局（LifeMarketRunner／LifeStreetEncounter 用單例） */
function useServices(c: CostCtx): void {
    const s = services() as any;
    s.initialize();
    Object.defineProperty(s, 'session', { value: c.session, configurable: true, writable: true });
    Object.defineProperty(s, 'localApi', { value: wire(c), configurable: true, writable: true });
    Object.defineProperty(s, 'walletAuthority', { value: { balance: () => 0, spend: () => false, snapshot: () => ({}) }, configurable: true, writable: true });
}

function grocery(c: CostCtx): GroceryShopController {
    const b = wire(c);
    const w = new SilverRoutedWallet(null, c.session.silverLedger);
    return new GroceryShopController({
        holdActionSaves: () => c.session.holdActionSaves(),
        cfg: parseGroceryShopConfig(readData('grocery-shop')),
        seasonCfg: parseSeasonalPriceConfig(readData('seasonal-price-drift.provisional')),
        wallet: { balance: (cur) => (cur === 'silver' ? w.balance(cur) : 0), spend: (cur, a) => w.spend(cur, a), credit: (cur, a) => w.credit(cur, a) },
        season: () => c.session.gameTime.totalSeasonsElapsed,
        getSave: () => c.session.groceryMarket,
        setSave: (save) => c.session.setGroceryMarket(save),
        grantItem: async (itemId, qty) => (await b.api.cmd('item.grant', { itemId, qty, source: 'SHOP' })).ok === true,
        removeWork: (uid) => c.session.lifeWorks.removeWork(uid),
        works: () => c.session.lifeWorks.allWorks().map((x) => ({ uid: x.uid, recipeId: x.recipeId, quality: x.quality, heirloom: x.heirloom })),
    });
}

const GOOD = 'good_smithing';
const GOOD_ITEM = productItemIdOf(GOOD, DEFAULT_PRODUCT_STOCK_CONFIG);

async function kaimeng(c: CostCtx): Promise<void> {
    const b = wire(c);
    const host = { node: { active: false }, binder: null };
    const mentor = (id: string, gender: 'male' | 'female') => ({ id, name: id, gender, friendLv: 3, shimenId: 'shimen-' + id, shimenName: id });
    const popup = new KaimengPopupController<typeof host>({
        mountHost: async () => host,
        apply: () => undefined,
        t: (k) => k,
        child: () => ({ childId: 'kid1', displayName: 'kid', surname: '曹', givenName: '丑', age: 6, year: 1 }) as any,
        candidates: () => [mentor('m1', 'male'), mentor('f1', 'female')],
        roster: () => [{ id: 'm1', gender: 'male', available: true }, { id: 'f1', gender: 'female', available: true }],
        saveSlice: c.session.lineageSlicePort,
        silver: () => silver(c),
        holdActionSaves: () => c.session.holdActionSaves(),
        payFee: async (amount) => (await b.api.cmd('wallet.spend', { currency: 'silver', amount, reason: 'KAIMENG_FEE' })).ok,
        refundFee: async (amount) => (await b.api.cmd('wallet.earn', { currency: 'silver', amount, reason: 'KAIMENG_FEE_REFUND' })).ok,
        persist: async () => { await c.session.save(); },
        toast: () => undefined,
    });
    await popup.mount();
    popup.open();
    popup.cycleMentor('A', 1);
    popup.cycleMentor('B', 1);
    popup.chooseSide('A');
    popup.choosePolicy('steady');
    await popup.confirm();
}

const claimed = (c: CostCtx, key: string): boolean => JSON.stringify((c.session as any)._rewardMeta ?? {}).includes(key);
const YEAR_END = { year: 1, playerRank: 1, surpriseAward: null } as any;
const GOAL = { id: 'g1', reward: { bundleId: '' } } as any;

function goalDef(): any {
    const data = readData('master/year1-goals');
    const g = (data.goals as any[]).find((x) => x.reward?.bundleId && x.reward.silver > 0);
    return g ?? GOAL;
}

function bloodlinePendingRow(name: string, eventId: string, optionId: string, year: number): CostRow {
    return {
        name,
        roster: [person('kid', { age: 8, gender: '男', str: 30, int: 30, lea: 30, pol: 30, cha: 30 })],
        arrange: (c) => { inject(c, { _bloodlinePending: [{ childId: 'kid', eventId, year }] }); },
        act: (c) => { c.session.resolveBloodlineEvent('kid', eventId, optionId); },
        cost: silver,
        effect: (c) => [c.session.bloodlineEventRecords().length, c.session.pendingBloodlineEvents().length, c.session.roster.find((g) => g.id === 'kid')?.int],
    };
}

const spouses = (c: CostCtx): number => c.session.spouseIds().length;

const commerceMission = (c: CostCtx): void => {
    family(c);
    c.session.bindMissionData(realBundle(), { gold: () => c.gold.gold(), spend: (n) => c.gold.spendGold(n), grant: (n) => c.gold.grantGold(n) });
};

export const SILVER_ROWS: CostRow[] = [
    {
        name: '銀兩：媒人說親（禮金→配偶）',
        roster: [person('lord', { gender: '男', age: 30 })],
        arrange: (c) => { inject(c, { _leadGeneralId: 'lord' }); },
        act: (c) => { c.session.spouseHost.enrollMatchmaker(0); },
        cost: silver,
        effect: spouses,
    },
    {
        name: '銀兩：胎教祈福',
        roster: [person('mom', { pregnancySeasonsLeft: 2 })],
        arrange: () => undefined,
        act: (c) => { c.session.blessPrenatal('mom'); },
        cost: silver,
        effect: (c) => (c.session as any)._funState.prenatal.mom?.uses ?? 0,
    },
    bloodlinePendingRow('銀兩：血統事件扣銀選項', 'child_y4_academy_nap', 'A', 4),
    {
        name: '銀兩：開蒙束脩',
        arrange: () => undefined,
        act: (c) => kaimeng(c),
        cost: silver,
        effect: (c) => (c.session.lineageSlicePort.read<any>('lineage' as any) ?? (c.session as any)._lineage)?.kaimeng ?? null,
    },
    {
        name: '銀兩：雜貨鋪買入',
        arrange: () => undefined,
        act: async (c) => { const shop = grocery(c); await shop.buy(shop.buyRows()[0].itemId, 2); },
        cost: silver,
        effect: (c) => [c.session.inventory, c.session.groceryMarket.log.length],
    },
    {
        name: '銀兩：雜貨鋪賣作品',
        arrange: (c) => { c.session.lifeWorks.addPracticeWork({ recipeId: 'r1', name: 'w', score: 90, generalId: 'lord', skillId: 'smithing', lv: 1, familyName: '劉', year: 1, season: 0 }); },
        act: (c) => { grocery(c).sell('w_1'); },
        cost: silver,
        effect: (c) => [c.session.lifeWorks.worksCount, c.session.groceryMarket.log.length],
    },
    {
        name: '銀兩：回信送點錢',
        arrange: (c) => { inject(c, { _economy: { treasury: { gold: 0, grain: 0 }, personalGold: {} } }); },
        act: async (c) => {
            const bubble = { id: `b1`, speakerId: 'gen_a', text: '', otherId: null, season: null } as any;
            // 不帶 ref 的泡泡只記在記憶體：重開後本來就能再送一次，扣款和私房錢要一起動
            await replyToLetter(c.session, bubble, 'gift', new LifeLetterReplies(), new SilverRoutedWallet(null, c.session.silverLedger));
        },
        cost: silver,
        effect: (c) => c.session.economySlice?.personalGold ?? null,
    },
    {
        name: '銀兩：地點偶遇付銀換好感',
        arrange: () => undefined,
        act: async (c) => {
            const api = wire(c).api;
            await c.session.settleLifeEncounter({ sceneId: 'street', generalId: 'gen_a', reply: '', effect: { friendship: 3, silver: -30 } } as any, {
                silverBalance: async () => silver(c),
                payOutSilver: async (amount) => (await api.cmd('wallet.spend', { currency: 'silver', amount, reason: 'life-encounter' })).ok === true,
                payInSilver: async (amount) => { await api.cmd('wallet.earn', { currency: 'silver', amount, reason: 'life-encounter' }); },
            });
        },
        cost: silver,
        effect: () => require('../assets/scripts/core/services/FriendshipService').FriendshipService.getInstance().get('gen_a'),
    },
    {
        name: '銀兩：市集寄售單買進',
        arrange: (c) => {
            inject(c, {
                _economy: { treasury: { gold: 0, grain: 0 }, personalGold: {} },
                _marketListings: [{ id: 'npc:1', sellerId: 'gen_x', itemId: GOOD_ITEM, count: 2, unitPriceGold: 30, buyerId: null, createdSeason: 0, settledAt: null }],
            });
        },
        act: async (c) => { wire(c); await c.session.buyMarketListing('npc:1'); },
        cost: silver,
        effect: (c) => [itemCount(c.session.inventory, GOOD_ITEM), c.session.marketListings.map((l) => l.settledAt)],
    },
    {
        name: '銀兩：市場時段寄售成交入帳',
        roster: [person('gen_a', { gender: '男', personality: { type: 'Brave' } }), person('gen_b', { gender: '男' }), person('gen_c', { gender: '男' }), person('gen_d', { gender: '男' })],
        arrange: (c) => {
            inject(c, {
                _economy: { treasury: { gold: 0, grain: 9999 }, personalGold: { gen_a: 1000, gen_b: 1000, gen_c: 1000, gen_d: 1000 } },
                _marketListings: [1, 2, 3, 4, 5].map((i) => ({ id: `player:0:${i}`, sellerId: PLAYER_SELLER_ID, itemId: GOOD_ITEM, count: 1, unitPriceGold: 5, buyerId: null, createdSeason: 0, settledAt: null })),
            });
        },
        act: (c) => {
            useServices(c);
            const actors = ['gen_a', 'gen_b', 'gen_c', 'gen_d'].map((realId) => ({ realId, sceneId: 'mkt_street' }));
            for (let slotSeq = 1; slotSeq <= 6; slotSeq++) {
                const before = silver(c);
                runLifeMarketSlot({ season: 0, slotSeq, actors });
                if (silver(c) !== before) break;
            }
        },
        cost: silver,
        effect: (c) => c.session.marketListings.filter((l) => l.settledAt !== null).length,
    },
    {
        name: '銀兩：季末 NPC 買走寄售（補跑季末步驟）',
        arrange: async (c) => {
            family(c);
            await c.session.advanceSeason();
            inject(c, {
                _economy: { treasury: { gold: 0, grain: 9999 }, personalGold: {} },
                _marketListings: [{ id: 'player:0:1', sellerId: PLAYER_SELLER_ID, itemId: GOOD_ITEM, count: 1, unitPriceGold: 5, buyerId: null, createdSeason: 0, settledAt: null }],
            });
        },
        act: async (c) => {
            family(c);
            await c.session.settleMissedSeasonEnd(wire(c).api, parseSeasonPayrollConfig(readData('season-payroll.provisional')));
        },
        cost: silver,
        effect: (c) => c.session.marketListings.filter((l) => l.sellerId === PLAYER_SELLER_ID && l.settledAt !== null).length,
    },
    {
        name: '銀兩：換季乳母費＋家族俸祿',
        roster: [person('mom', { nursingMethod: 'wetNurse' }), person('kid', { age: 1, gender: '男', motherId: 'mom' })],
        arrange: () => undefined,
        act: async (c) => { family(c); c.session.setRandomSource(() => 0.99); await c.session.advanceSeason(1000); },
        cost: silver,
        effect: (c) => c.session.gameTime.totalSeasonsElapsed,
    },
    {
        name: '銀兩：任務牆商業任務換季結算入帳',
        roster: [person('g1', { gender: '男', str: 85, int: 90, lea: 85, pol: 90, cha: 90, luk: 90 }), person('g2', { gender: '男', str: 85, int: 90, lea: 85, pol: 90, cha: 90, luk: 90 })],
        arrange: async (c) => {
            commerceMission(c);
            const service = c.session.missionService!;
            const board = service.getBoard();
            if (!board.ok) throw new Error('board');
            const m = board.value.missions.find((x) => x.status === 'OPEN' && x.defId.startsWith('DOM_COMMERCE'));
            if (!m) throw new Error('沒有商業任務');
            const r = await service.dispatch({ requestId: 'rq-1', missionId: m.id, generalIds: 'delegate' });
            if (r.ok === false) throw new Error(r.text);
        },
        act: async (c) => { commerceMission(c); c.session.setRandomSource(() => 0.99); await c.session.advanceSeason(1000); },
        cost: silver,
        effect: (c) => c.session.gameTime.totalSeasonsElapsed,
    },
    {
        name: '銀兩：年終賞賜入帳',
        arrange: () => undefined,
        act: async (c) => { await claimYearEndRewards(wire(c).api, YEAR_END); },
        cost: silver,
        effect: (c) => claimed(c, yearEndGrantKey(1, 'rank')),
    },
    {
        name: '銀兩：首年目標獎勵入帳',
        arrange: () => undefined,
        act: async (c) => { await claimYear1GoalReward(wire(c).api, goalDef()); },
        cost: silver,
        effect: (c) => claimed(c, year1GoalGrantKey(goalDef().id, 'reward')),
    },
    {
        name: '銀兩：大街首訪獎勵入帳',
        arrange: () => undefined,
        act: async (c) => { await claimStreetFirstVisitReward(wire(c).api); },
        cost: silver,
        effect: (c) => claimed(c, 'first_visit') || claimed(c, 'street'),
    },
    {
        name: '銀兩：店面小遊戲獎勵入帳',
        arrange: () => undefined,
        act: async (c) => {
            const bundle = (readData('reward-config').bundles as any[]).find((x) => x.sources?.includes('life_shop_game') && JSON.stringify(x.effects).includes('"silver"'));
            await claimShopReward(wire(c).api, bundle.bundleId ?? bundle.id, 'life_shop:test:1', 'test');
        },
        cost: silver,
        effect: (c) => claimed(c, 'life_shop:test:1'),
    },
    {
        name: '銀兩：街頭小委託謝禮（finish）',
        arrange: (c) => { c.session.setStreetEncounterState({ ...c.session.streetEncounterState, minorActive: ['probe_minor'], minorUsed: 1 }); },
        act: async (c) => {
            // 人不在場上就沒有提示卡可按
            if (!c.session.streetEncounterState.minorActive.includes('probe_minor')) return;
            useServices(c);
            const enc = new LifeStreetEncounter({ parent: { isValid: false }, tr: (_k: string, f: string) => f, t: (k: string) => k, size: () => ({ w: 1, h: 1 }) } as any) as any;
            await enc.finish({ id: 'probe_minor', reward: { silver: 25 }, lines: {}, task: {} });
        },
        cost: silver,
        effect: (c) => c.session.streetEncounterState.minorActive,
    },
    {
        name: '銀兩：開局出身禮物（銀兩＋道具）',
        arrange: () => undefined,
        // 正式流程：onNewGame 發禮物，接著 onStarted 存檔
        act: async (c) => { useServices(c); await grantPlayerOriginGift('merchant', wire(c).api); await c.session.save(); },
        cost: silver,
        effect: (c) => [itemCount(c.session.inventory, 'ITEM_WOOD' as any), itemCount(c.session.inventory, 'ITEM_STONE' as any)],
    },
];

export function createCostCrashSilverSuite(): TestSuite {
    return costSuite('CostCrashSilver 扣款中斷（銀兩）', SILVER_ROWS);
}

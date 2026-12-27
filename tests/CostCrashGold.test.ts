/** 扣款中斷表：黃金／靈玉的入口。大廳的入口直接用 LobbyScene 本體與正式的 ServiceLoader 接線（存檔、API、錢包）。 */
import { TestSuite } from './TestRunner';
import { costSuite, CostRow, CostCtx, readData, tick } from './CostCrashRig';
import { itemCount } from '../assets/scripts/core/systems/PlayerInventory';

const req = (p: string): any => require(`../assets/scripts/${p}`);

/** 把這次開的遊戲接上正式服務與一個新的大廳 */
async function lobby(c: CostCtx): Promise<any> {
    const l = req('core/managers/ServiceLoader').services();
    l.session = c.session;
    l.createSaveStorageAdapter = () => c.adapter;
    l.bindSaveStorage();
    await c.session.load();
    l.resource.loadJson = async (p: string) => JSON.parse(require('fs').readFileSync(`assets/resources/${p}.json`, 'utf8'));
    const { LobbyScene } = req('ui/scenes/LobbyScene');
    const scene: any = new LobbyScene();
    const { GachaWalletPort } = req('core/api/localserver/GachaWalletPort');
    l.bindWalletAuthority(new GachaWalletPort(scene._localGachaService));
    return scene;
}

/** 畫面掛載改成只收按鈕處理器 */
function captureButtons(scene: any): Record<string, () => unknown> {
    const buttons: Record<string, () => unknown> = {};
    const mount = async (_h: string, _s: string, bindings: any[] = []) => {
        for (const b of bindings) buttons[b.buttonId] = b.handler;
        return { node: { active: true, isValid: true, on: () => {}, off: () => {} }, binder: null };
    };
    scene._mountPreviewScreenHost = mount;
    return buttons;
}

const settle = async () => { for (let i = 0; i < 8; i++) await tick(); };
const amount = (c: CostCtx, k: any) => c.gacha.getCurrencyAmount(k);
const gold = (c: CostCtx) => amount(c, 'gold');
const gems = (c: CostCtx) => amount(c, 'gems');
const fund = (c: CostCtx, g = 100000, j = 100000) => { c.gacha.grantCurrency('gold', g); c.gacha.grantCurrency('gems', j); };
const hero = (id: string, extra: Record<string, unknown> = {}): any =>
    ({ id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, maxLifespan: 70, str: 50, int: 50, cha: 50, luk: 10, ...extra });
const set = (c: CostCtx, key: string, value: unknown) => { (c.session as any)[key] = value; };

function gachaRow(name: string, run: string, args: unknown[] = []): CostRow {
    return {
        name,
        arrange: (c) => fund(c),
        act: async (c) => {
            const scene = await lobby(c);
            req('core/managers/ServiceLoader').services().localApi.setRewardHooks({ entropy: () => '00'.repeat(32) });
            const raw = readData('generals');
            scene._generals = Array.isArray(raw) ? raw : raw.generals;
            await scene._loadGachaMainPools();
            const random = Math.random;
            let n = 0;
            Math.random = () => ((n += 0.137) % 1);
            c.session.setRandomSource(Math.random);
            try {
                await scene[run](...args);
                await settle();
            } finally { Math.random = random; }
            if (!scene._gachaRewardPort) console.log('GACHA legacy path', run);
        },
        // 這幾個池也會改扣召喚券：整個錢包都算
        cost: (c) => Object.values(c.gacha.getWalletSnapshot()).reduce((n: number, v: any, i) => n + v * 1000003 ** (i % 3), 0),
        // 抽到重複人時名冊不變，保底抽數一定要跟著看
        effect: (c) => [c.session.roster.map((g) => g.id).sort(), c.session.bondPoints, c.session.gachaPityBook, c.session.rewardAuthority().meta().pity],
    };
}

export const GOLD_ROWS: CostRow[] = [
    gachaRow('黃金召喚（大廳 _runGoldSummon）', '_runGoldSummon'),
    gachaRow('名將池單抽（大廳 _runLocalGacha）', '_runLocalGacha', [1]),
    gachaRow('名將池十連（大廳 _runLocalGacha）', '_runLocalGacha', [10]),
    gachaRow('紅顏池（大廳 _runBeautySummon）', '_runBeautySummon', [1]),
    {
        name: '招賢館招募（RecruitHallController）',
        arrange: (c) => fund(c),
        act: async (c) => {
            const { RecruitHallController } = req('ui/core/RecruitHallController');
            const hall = new RecruitHallController({
                candidates: () => [hero('recruit-a')], ownedIds: () => new Set(c.session.roster.map((g) => g.id)),
                gold: () => c.gold.gold(), spendGold: c.gold.spendGold, recruit: async (g: any) => { await c.session.addGenerals([{ ...g }]); },
            });
            await hall.recruitRow(0);
        },
        cost: gold,
        effect: (c) => c.session.roster.length,
    },
    ...(['gift', 'alliance'] as const).map((kind): CostRow => ({
        name: kind === 'gift' ? '諸侯送禮（RivalDiplomacyController.gift）' : '太守府升級（governorHostOf.upgrade）',
        arrange: (c) => { fund(c); set(c, '_military', { ...c.session.military, food: 1000 }); },
        act: async (c) => {
            const m = req('ui/scenes/lobby/LobbyRivalModel');
            const ctx = {
                session: () => c.session, gold: () => c.gold.gold(), spendGold: c.gold.spendGold, grantGold: c.gold.grantGold,
                random: () => 0, nameOf: () => undefined, lookup: (k: string) => k, refresh: () => {}, bringToFront: () => {}, openDomestic: () => {},
            };
            if (kind === 'alliance') { m.governorHostOf(ctx, () => {}).upgrade(); return; }
            const { RivalDiplomacyController } = req('ui/core/RivalDiplomacyController');
            await new RivalDiplomacyController(m.diplomacyHostOf(ctx, () => {})).gift();
        },
        cost: gold,
        effect: (c) => kind === 'gift' ? c.session.rivals.nations.map((n) => n.relation) : c.session.pendingTerritoryLevel,
    })),
    {
        name: '性格事件撥款（resolveSeasonEvent＋大廳錢包）',
        roster: [hero('zhang-fei')],
        arrange: (c) => { fund(c); set(c, '_seasonPersonality', { season: c.session.gameTime.totalSeasonsElapsed, pending: [{ eventId: 'FEAST_REQUEST', generalId: 'zhang-fei' }], farmMultiplier: 1, disasterImmune: false }); },
        act: async (c) => { const s = await lobby(c); await c.session.resolveSeasonEvent(0, s._seasonPopupsCtx.goldWallet); },
        cost: gold,
        effect: (c) => [c.session.pendingSeasonEvent?.eventId ?? null, c.session.tallyLoyalty['zhang-fei']?.loyalty ?? null],
    },
    {
        name: '市井奇遇付錢（resolveCityEncounter＋大廳錢包）',
        roster: [hero('a')],
        arrange: (c) => { fund(c); set(c, '_seasonChronicle', { season: c.session.gameTime.totalSeasonsElapsed, trend: 't', gossip: [], encounterId: 'HU_MERCHANT', encounterChoice: null, read: false }); },
        act: async (c) => { const s = await lobby(c); set(c, '_streetEncounterOn', () => true); await c.session.resolveCityEncounter(0, s._seasonPopupsCtx.goldWallet); },
        cost: gold,
        // 讀原始欄位：畫面版在奇遇開關關閉時會濾掉
        effect: (c) => [(c.session as any)._seasonChronicle.encounterChoice, c.session.military.food, c.session.inventory],
    },
    ...(['btnPlay', 'btnClaim'] as const).map((button): CostRow => ({
        name: button === 'btnPlay' ? '名將挑戰賽付費場（大廳按鈕 btnPlay）' : '名將挑戰賽領獎（大廳按鈕 btnClaim）',
        roster: [hero('a'), hero('b'), hero('c'), hero('d'), hero('e')],
        arrange: (c) => {
            fund(c);
            const { createTournamentState } = req('core/systems/TournamentLocal');
            const day = 24 * 3600 * 1000;
            const start = Date.now() - (button === 'btnPlay' ? 8 : 60) * day;
            set(c, '_tournament', createTournamentState(start));
            c.session.playTournament(button === 'btnPlay' ? Date.now() : start + 8 * day, () => true);
        },
        act: async (c) => {
            const scene = await lobby(c);
            const buttons = captureButtons(scene);
            scene._refreshTournament = () => {};
            scene._eventModals = { reward: async () => {} };
            await scene._mountTournament();
            await buttons[button]();
            await settle();
        },
        cost: gold,
        effect: (c) => { const t = (c.session as any)._tournament; return button === 'btnPlay' ? [t.points, t.entriesToday] : c.session.pendingTournamentRewards(Date.now()).length; },
    })),
    {
        name: '名門提親聘禮（大廳提親窗）',
        roster: [hero('a', { faction: 'player', ep: 50, role: 'Combat', fatherId: 'founder' })],
        arrange: (c) => {
            const { rollMarriageProposal } = req('core/systems/MarriageProposal');
            set(c, '_clanTier', 2);
            set(c, '_leadGeneralId', 'a');
            set(c, '_marriageProposal', rollMarriageProposal(c.session.roster, 2, 'suitor-1', () => 0));
        },
        act: async (c) => {
            const scene = await lobby(c);
            captureButtons(scene);
            await scene._mountMarriageProposalPopup();
            await scene._marriageProposal._deps.session.respondMarriageProposal(true, scene._marriageProposal._deps.grantGold);
            await settle();
        },
        cost: (c) => (c.session.marriageProposal ? 1 : 0),
        effect: (c) => [gold(c), c.session.roster.length],
    },
    {
        name: '內政任務黃金（chooseDomesticTask）',
        arrange: () => {},
        act: async (c) => { await c.session.chooseDomesticTask('commerce', c.gold.grantGold); },
        cost: (c) => (c.session.domesticLog.lastTask ? 1 : 0),
        effect: gold,
    },
    {
        name: '商城靈玉購物（大廳 _shop 商城列）',
        arrange: (c) => fund(c),
        act: async (c) => {
            const scene = await lobby(c);
            captureButtons(scene);
            (scene._shop.ctx as any).mountPreviewScreenHost = scene._mountPreviewScreenHost;
            scene._shop.refreshShopMain = () => {};
            await scene._shop.mountShopMain();
            await scene._shop.onTapShopOffer(0);
            await new Promise((r) => setTimeout(r, 900)); // 同一下的連點會被擋
            await scene._shop.onTapShopOffer(0);
            await settle();
        },
        cost: gems,
        effect: (c) => c.session.inventory,
    },
    {
        name: '倉庫擴容（warehouseHostOf.expand）',
        arrange: (c) => fund(c),
        act: async (c) => {
            const { warehouseHostOf } = req('ui/scenes/lobby/LobbyStorageModel');
            warehouseHostOf({
                session: () => c.session, gems: () => gems(c), spendGems: (n: number) => c.gacha.spendCurrency('gems', n),
                grantItem: (id: string, q: number, s: any) => c.session.addItem(id, q, s), refresh: () => {}, lookup: (k: string) => k, bringToFront: () => {},
            }).expand();
            await settle();
        },
        cost: gems,
        effect: (c) => c.session.warehouseExpansions,
    },
    {
        name: '許願加速卡用玉買（許願壇插槽）',
        arrange: async (c) => { fund(c); await c.session.startWish(req('core/systems/WishPool').WISH_ITEMS[0].itemId, Date.now()); },
        act: async (c) => {
            const scene = await lobby(c);
            const buttons = captureButtons(scene);
            (scene._wishOffer.ctx as any).mountPreviewScreenHost = scene._mountPreviewScreenHost;
            scene._wishOffer.refreshWishAltar = () => {};
            scene._refreshWalletPreviewState = () => {};
            await scene._wishOffer.mountWishAltar();
            buttons.waSlot0();
            await settle();
        },
        cost: gems,
        // 買到的卡「在背包」或「已用掉」都算拿到
        effect: (c) => itemCount(c.session.inventory, req('core/systems/PlayerInventory').ITEM_WISH_SPEED_CARD) + c.session.wishPool.activeWishes.reduce((n: number, w: any) => n + w.speedCardsUsed, 0),
    },
    {
        name: '轉職令（大廳轉職頁購買）',
        arrange: (c) => fund(c),
        act: async (c) => {
            const scene = await lobby(c);
            const buttons = captureButtons(scene);
            scene._refreshJobChange = () => {};
            await scene._mountJobChange();
            buttons.btnBuyOrder();
            await settle();
        },
        cost: gems,
        effect: (c) => itemCount(c.session.inventory, req('core/systems/PlayerInventory').ITEM_JOB_CHANGE_ORDER),
    },
];

export function createCostCrashGoldSuite(): TestSuite {
    return costSuite('CostCrashGold 黃金／靈玉扣款中斷', GOLD_ROWS);
}

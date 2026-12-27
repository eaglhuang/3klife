/** 扣款中斷表（補）：吃醋、打工雜差、小遊戲、學府商店、重複卡升星、派遣、任務黃金、贖金。一律走真正的入口。 */
import * as fs from 'fs';
import { TestSuite } from './TestRunner';
import { crashTest, withFreshSingletons, CostRow, CostCtx, readData, tick } from './CostCrashRig';

const req = (p: string): any => require(`../assets/scripts/${p}`);
const services = (): any => req('core/managers/ServiceLoader').services();
const settle = async () => { for (let i = 0; i < 12; i++) await tick(); };
const s = (c: CostCtx): any => c.session;
const hero = (id: string, extra: Record<string, unknown> = {}): any =>
    ({ id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, maxLifespan: 70, str: 70, int: 70, lea: 70, pol: 70, cha: 70, luk: 40, vitality: 100, maxVitality: 100, ...extra });
const general = (c: CostCtx, id: string): any => c.session.roster.find((g) => g.id === id) ?? {};

/** 與 CostCrashGold 同款：正式服務（存檔、API、錢包）接上本局，加一個新大廳 */
async function lobby(c: CostCtx): Promise<any> {
    const l = services();
    l.session = c.session;
    l.createSaveStorageAdapter = () => c.adapter;
    l.bindSaveStorage();
    await c.session.load();
    l.resource.loadJson = async (p: string) => JSON.parse(fs.readFileSync(`assets/resources/${p}.json`, 'utf8'));
    const { LobbyScene } = req('ui/scenes/LobbyScene');
    const scene: any = new LobbyScene();
    const { GachaWalletPort } = req('core/api/localserver/GachaWalletPort');
    l.bindWalletAuthority(new GachaWalletPort(scene._localGachaService));
    return scene;
}

/** 畫面掛載改成只收按鈕處理器 */
function captureButtons(scene: any): Record<string, () => unknown> {
    const buttons: Record<string, () => unknown> = {};
    const { Node } = require('cc');
    scene._mountPreviewScreenHost = async (_h: string, _s: string, bindings: any[] = []) => {
        for (const b of bindings) buttons[b.buttonId] = b.handler;
        const node: any = new Node('host');
        node.on = () => {}; node.off = () => {}; node.isValid = true;
        return { node, binder: { getNode: () => null, setTexts: () => {}, setActives: () => {}, setInteractables: () => {}, setEnabled: () => {} } };
    };
    return buttons;
}

/** 生活圈場景：真的 prototype 方法，畫面欄位給最小替身 */
async function street(c: CostCtx, fields: Record<string, unknown> = {}): Promise<any> {
    await lobby(c);
    const { LifeProtoScene } = req('ui/life/cocos/LifeProtoScene');
    const scene: any = Object.create(LifeProtoScene.prototype);
    Object.assign(scene, {
        t: (k: string) => k, states: [], actors: [], workedHere: new Set(), story: null, actorLayer: { active: true },
        refreshWalletHud: () => {}, refreshWorkButton: () => {}, refreshFindButton: () => {},
        tOrZh: (_k: string, zh: string) => zh,
    }, fields);
    return scene;
}
const silver = (c: CostCtx): number => c.session.silverLedger.silverBalance();
const lifeExp = (c: CostCtx): string => JSON.stringify(c.session.createSnapshot().lifeSkills ?? {});

async function academy(c: CostCtx): Promise<any> {
    await lobby(c);
    services().localApi.setQuestConfig(req('shared/quest/QuestConfig').normalizeQuestConfig(readData('quest-config')));
    const { AcademyFlowController } = req('ui/core/AcademyFlowController');
    const { AcademyApiClient } = req('ui/core/AcademyApi');
    const { isAcademyRecordActive } = req('core/services/GameAcademySaveStore');
    const { supportCardAsMentorCard } = req('core/systems/SupportCardMentorBridge');
    const card = supportCardAsMentorCard(readData('academy-support-cards').cards.find((x: any) => x.cardId === 'SUP_SIMA_HUI'), 0);
    let tokens = 3;
    const host = () => ({ node: { active: false } });
    const enroll = host();
    const ctrl = new AcademyFlowController({
        mountEnrollHost: async () => enroll, renderSession: () => {}, onSessionClosed: () => {}, apply: () => {}, bringToFront: () => {},
        lookup: () => (k: string) => k, toast: () => {}, studentPersonality: () => 'Loyal',
        roster: () => c.session.roster, nurtureBlockReasons: () => [], loadMentorCards: async () => [card], lockedMentorIds: () => [],
        tokensLeft: () => tokens, consumeToken: () => { tokens -= 1; return true; }, refundToken: () => { tokens += 1; },
        clanUuid: () => 'clan-test', clanPrestigeTier: () => 0, admissionTurn: () => 0,
        api: new AcademyApiClient(services().api), isActive: () => isAcademyRecordActive(c.session.getAcademyRecord()),
    } as never);
    await ctrl.mount();
    return ctrl;
}
const committed = (c: CostCtx): any => c.session.getAcademyRecord()?.committed ?? {};

function academyRow(name: string, tab: string): CostRow {
    return {
        name,
        roster: [hero('kid', { age: 16, fate: { choice: 'accept' } })],
        arrange: async (c) => {
            const ctrl = await academy(c);
            await ctrl.openEnroll();
            const ok = await ctrl.enroll();
            if (!ok) throw new Error(`enroll failed ${ctrl._notice}`);
            const rec = c.session.getAcademyRecord() as any;
            c.session.setAcademyRecord({ ...rec, committed: { ...rec.committed, knowledgeLedger: { ...(rec.committed.knowledgeLedger ?? {}), balance: 5000, earned: 5000 } } });
        },
        act: async (c) => {
            const ctrl = await academy(c);
            await ctrl.openFromMenu();
            ctrl.openShop();
            if (!ctrl._shop) throw new Error(`shop not open, mode=${ctrl.mode}`);
            ctrl.tapShop(tab);
            ctrl.tapShop('shopRowAct0');
            await settle();
        },
        cost: (c) => committed(c).knowledgeLedger?.balance,
        effect: (c) => [committed(c).learnedTactics, committed(c).facilityLevel ?? 0],
    };
}

const JOB_AT = Date.UTC(2026, 0, 1);
function dispatchRow(name: string, press: (c: CostCtx) => Promise<void>): CostRow {
    return {
        name,
        roster: [hero('a', { role: 'Combat', primaryClass: 'Warrior' })],
        arrange: async (c) => {
            await lobby(c);
            const res = c.session.dispatchJobById('ESCORT', JOB_AT, 'a');
            if (!res.ok) throw new Error(`dispatch ${JSON.stringify(res)}`);
        },
        act: async (c) => { await press(c); await settle(); },
        cost: (c) => (s(c)._dispatch.active.length === 0 ? 1 : 0),
        effect: (c) => c.gold.gold(),
    };
}

const missionWallet = async (c: CostCtx): Promise<any> => {
    const scene = await lobby(c);
    if (!(await scene._bindHallMissions())) throw new Error('mission data');
    return scene;
};

let plays = 0;

export const MORE_ROWS: CostRow[] = [
    // C（一起睡賺銀兩）不列：年度次數只在記憶體（BondingJealousyRuntime），重開可再領，屬「從沒存過」
    {
        name: '吃醋彈窗 厚禮賠罪（大廳 btnOptionB）',
        roster: [hero('wife', { gender: '女' })],
        arrange: (c) => { c.session.silverLedger.creditSilver(100000); },
        act: async (c) => {
            const scene = await lobby(c);
            const buttons = captureButtons(scene);
            scene._showToast = () => {};
            await scene._mountJealousyPopup();
            scene._openJealousyPopup('wife');
            const random = Math.random;
            Math.random = () => 0;
            try { buttons.btnOptionB(); } finally { Math.random = random; }
            await settle();
        },
        cost: (c) => silver(c),
        effect: (c) => c.session.bondAffinityOf('wife'),
    },
    {
        name: '行會雜差工錢（LifeProtoScene.onWorkTap）',
        roster: [hero('a')],
        arrange: (c) => { s(c)._firstYearRework = true; },
        act: async (c) => {
            const scene = await street(c, {
                practiceSceneId: 'mkt_guild', built: true, opts: { visit: true },
                actors: [{ id: 'a', arrived: true, sceneId: 'mkt_guild', figure: {}, view: { root: { isValid: false } } }],
                realIdOfActor: (id: string) => id, rosterPersonalityOf: () => undefined, nameOf: () => 'a', absSeason: () => 0, slotSeq: 0,
                workAwayOf: () => false, finishWork: () => {},
            });
            scene.onWorkTap();
            await settle();
        },
        cost: (c) => JSON.stringify(c.session.lifeWorkQuota) as never,
        effect: (c) => [silver(c), lifeExp(c)],
    },
    {
        name: '烹飪小遊戲獎勵（LifeProtoScene.applyCookingReward）',
        roster: [hero('a')],
        arrange: () => {},
        act: async (c) => { (await street(c)).applyCookingReward(null, 'a', { gold: 40, mood: 0, exp: 10 }); await settle(); },
        // 只有拿、沒有付：兩邊都看銀兩。exp 走 'cooking'（資料表沒有這個技能 id），不會入帳
        cost: (c) => silver(c),
        effect: (c) => silver(c),
    },
    {
        name: '店面小玩法結算（LifeProtoScene.settleShopGame）',
        roster: [hero('a')],
        arrange: () => {},
        act: async (c) => {
            const scene = await street(c);
            const def = req('ui/life/cocos/LifeShopGamePanel').shopGameOf('mkt_smithy');
            services().localApi.setRewardConfig(req('shared/reward/RewardConfig').normalizeRewardConfig(readData('reward-config')));
            // 每一次玩都有新的 playId（面板用開啟時間）
            await scene.settleShopGame('mkt_smithy', def, 'good', 'a', `play-${++plays}`);
            await settle();
        },
        cost: (c) => JSON.stringify(s(c)._practiceQuota) as never,
        effect: (c) => [silver(c), c.session.itemCount('ITEM_SHOP_STEEL_BLADE')],
    },
    academyRow('學府學識點商店 買戰法（AcademyFlowController.tapShop）', 'shopTabTactic'),
    academyRow('學府學識點商店 升學堂（AcademyFlowController.tapShop）', 'shopTabFacility'),
    {
        name: '結業商店買戰法（AcademyGraduationController 買鈕）',
        roster: [hero('kid', { age: 16 })],
        arrange: async (c) => { await c.session.saveGraduateKnowledgeLedger('kid', { balance: 5000, earned: 5000, spent: 0 } as never); },
        act: async (c) => {
            const scene = await lobby(c);
            const buttons = captureButtons(scene);
            await scene._mountAcademyGraduation();
            const ctl = scene._academyGraduation;
            const kid = general(c, 'kid');
            // show() 在結業寫回後呼叫的同一步：開商店
            ctl._startShop('kid', { general: kid, newTactics: [] }, { learnedTactics: [], academyPointsMigrated: true });
            buttons.btnAcademyGradBuy0();
            await settle();
        },
        cost: (c) => general(c, 'kid').academyKnowledgeLedger?.balance,
        effect: (c) => general(c, 'kid').learnedTactics ?? [],
    },
    dispatchRow('派遣領黃金（大廳 _openJournalHub）', async (c) => {
        const scene = await lobby(c);
        scene._journalHubHost = { node: { active: false } };
        scene._journalHub = {};
        scene._bringNodeToFront = () => {};
        scene._openJournalHub();
    }),
    dispatchRow('派遣領黃金（新派遣板 LobbyCoreUx dispatch.settle）', async (c) => {
        await lobby(c);
        const m = req('ui/scenes/lobby/LobbyCoreUxModel');
        const factory = m.dailyDispatchHostOf;
        factory(() => c.session, { toast: () => {}, grantGold: c.gold.grantGold, lookup: (k: string) => k }).settle();
    }),
    {
        name: '任務榜黃金獎勵（換季結算 advanceSeason）',
        roster: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => hero(id, { role: 'Combat', str: 99, int: 99, lea: 99, pol: 99, cha: 99 })),
        arrange: async (c) => {
            await missionWallet(c);
            c.gacha.grantCurrency('gold', 100000);
            c.session.silverLedger.creditSilver(100000);
            s(c)._military = { ...s(c)._military, food: 5000, cityTroops: 2000 };
            const service = c.session.missionService as any;
            let n = 0, k = 0;
            // 牆上抽到哪些任務看種子；把第一張換成發黃金的正式任務定義
            Object.assign(service._snap.missions[0], { defId: 'EXP_NORMAL_01', theme: 'diplomacy', intel: 100 });
            for (const card of service.getBoard().value.missions) {
                const res = await service.dispatch({ requestId: `d${k++}`, missionId: card.id, generalIds: 'delegate' });
                if (res.ok) n++;
            }
            if (!n) throw new Error('no mission dispatched');
        },
        act: async (c) => {
            await missionWallet(c);
            // 換季每按一次就是新的一季；本列只測「結算那一季」
            if (c.session.gameTime.totalSeasonsElapsed > 0) return;
            const random = Math.random;
            Math.random = () => 0.01;
            c.session.setRandomSource(() => 0.01);
            try {
                await c.session.advanceSeason(Date.UTC(2026, 0, 2));
                await settle();
            } finally { Math.random = random; }
        },
        cost: (c) => c.session.gameTime.totalSeasonsElapsed,
        effect: (c) => c.gold.gold(),
    },
    {
        name: '俘虜贖金（監獄面板 PrisonCellController.ransom）',
        arrange: async (c) => {
            await lobby(c);
            const nation = s(c)._rivals.nations[0];
            s(c)._prison = { ...s(c)._prison, prisoners: [{ targetUid: 'p1', targetName: 'P', imprisonedSeason: 0, yieldPerSeason: {}, factionId: nation.id, target: hero('p1') }] };
        },
        act: async (c) => {
            const scene = await lobby(c);
            await scene._getPrisonCellPanel()._controller.ransom('p1');
            await settle();
        },
        cost: (c) => s(c)._prison.prisoners.length,
        effect: (c) => c.gold.gold(),
    },
];

/** 已知會紅、等裁定（要不要新增存檔欄位）：抽卡後重複卡只在記憶體。不進整套。 */
export const PENDING_ROWS: CostRow[] = [
    {
        name: '重複卡自動升星（大廳 _runLocalGacha＋_routeGachaOwnedDuplicates）',
        roster: (() => { const raw = readData('generals'); return (Array.isArray(raw) ? raw : raw.generals).map((g: any) => ({ ...g })); })(),
        arrange: (c) => { c.gacha.grantCurrency('gems', 100000); s(c)._firstYearRework = false; },
        act: async (c) => {
            const scene = await lobby(c);
            services().localApi.setRewardHooks({ entropy: () => '00'.repeat(32) });
            const raw = readData('generals');
            scene._generals = Array.isArray(raw) ? raw : raw.generals;
            await scene._loadGachaMainPools();
            scene._showToast = () => {};
            scene._recruitLineToast = async () => null;
            scene._presentStarUpBatch = async () => {};
            scene._spiritCardForInfusion = async () => null;
            const random = Math.random;
            let n = 0;
            Math.random = () => ((n += 0.137) % 1);
            c.session.setRandomSource(Math.random);
            try {
                await scene._runLocalGacha(1);
                await settle();
                
                // 結果頁出來後大廳接著做的那一步
                await scene._routeGachaOwnedDuplicates(Promise.resolve());
                await settle();
            } finally { Math.random = random; }
        },
        cost: (c) => JSON.stringify(c.gacha.getWalletSnapshot()) as never,
        // 抽到誰不重要：全名冊都持有，一定是重複卡；看星級上限＋累積卡的總和有沒有增加
        effect: (c) => c.session.roster.reduce((n: number, g: any) => n + (g.bloodlineUltimate?.stageCap ?? 1) * 100 + (g.starUpCards ?? 0), 0),
    },
];

export function createCostCrashMoreSuite(): TestSuite {
    const suite = new TestSuite('CostCrashMore 扣款中斷（補）');
    for (const row of MORE_ROWS) {
        suite.test(row.name, () => withFreshSingletons(async () => {
            // 行會雜差只在第一年新流程有；開關只在本列打開
            const flow = req('core/systems/FirstYearFlow');
            flow.setFirstYearPreview(row.name.startsWith('行會雜差'));
            try {
                await crashTest(row);
            } finally {
                flow.setFirstYearPreview(false);
            }
        }));
    }
    return suite;
}

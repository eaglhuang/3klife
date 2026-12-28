/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * FirstYearYouthAcademy.test.ts — 第一年改造的六少年要能從大廳走進學府
 * 走真的大廳方法（掛學府 → 培育入口 → 守衛）＋真的學府控制器、GameSession、LocalApi；
 * 第一年不開放、第二年春天開放（走真換季）。只替換畫面宿主（測試環境沒有節點樹）與 JSON 讀檔。開關關、或舊流程存檔時照舊只收子嗣。
 */
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { configureFirstYearFlow, firstYearFlowConfig } from '../assets/scripts/core/systems/FirstYearFlow';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { buildNurtureHubView } from '../assets/scripts/ui/core/NurtureHubModel';
import { isAcademyClosedThisYear } from '../assets/scripts/ui/core/FirstYearAcademyGate';
import { ADMISSION_TOKEN_ID } from '../assets/scripts/shared/item/ItemConfig';

// 用 require：靜態匯入會把整個大廳畫面拉進 tsconfig.test 的型別檢查
const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
const { GeneralDetailBasicsChild } = require('../assets/scripts/ui/components/general-detail/GeneralDetailBasicsChild');

const readJson = (name: string): any => JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources', `${name}.json`), 'utf8'));

interface Run {
    session: any;
    scene: any;
    toasts: string[];
    /** 按大廳底欄「培育」，等學府讀檔與開頁做完 */
    open(): Promise<void>;
    enrollOpen(): boolean;
}

const settle = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

async function run(flag: boolean, body: (r: Run) => Promise<void>): Promise<void> {
    const real = services() as any;
    real.initialize();
    const session = real.session;
    const toasts: string[] = [];
    const emit = real.event.emit;
    real.resource.loadJson = async (path: string) => readJson(path);
    real.event.emit = (name: string, data: any) => { if (name === 'SHOW_TOAST') toasts.push(data.message); return emit.call(real.event, name, data); };
    configureFirstYearFlow({ firstYearRework: flag });
    let scene: any;
    try {
        // 名冊用正式的那一份：培育資格（nurture）讀的是它
        session.setRosterStore(real.rosterStore);
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        session.setAutoSave(false);
        session.setGeneralTemplates(readJson('data/generals'));
        session.configureFamily(readJson('data/family-config'));
        await session.startNewGameWithStarters(5, readJson('data/generals'));

        const hosts: Record<string, any> = {};
        scene = new LobbyScene();
        Object.assign(scene, {
            _mountPreviewScreenHost: async (name: string) => (hosts[name] = { node: { name, active: false, children: [], getChildByName: () => null, getComponent: () => null }, binder: null }),
            _bringNodeToFront: () => undefined,
            _refreshCityHub: () => undefined,
            _collapseCityHubSubMenu: () => undefined,
            _openNurtureHub: () => undefined,
            _subscribeLocaleForLobby: () => undefined,
            _syncAcademySessionPage: () => undefined,
        });
        await scene._mountAcademyFlow();
        await scene._mountAcademyGraduation();
        // 結業頁的節點不畫；結業本身走真的控制器與 academy.graduate
        Object.assign(scene._academyGraduation._deps, { mobilePage: undefined, onSequence: undefined });
        // 直式入學頁只負責畫節點；資料與按鈕仍由真的控制器給
        Object.assign(scene._academyFlow._deps, { enrollPage: undefined, eventPage: undefined, reviewPage: undefined, resonancePage: undefined, showRivalResult: undefined, festival: undefined, stage: undefined, replacePage: { render: () => undefined, hide: () => undefined } });
        await body({
            session, scene, toasts,
            open: async () => {
                scene._openNurtureEntry();
                await settle();
            },
            enrollOpen: () => hosts.AcademyEnrollHost?.node.active === true,
        });
    } finally {
        scene?._sessionEventUnsubscribers.forEach((off: () => void) => off());
        configureFirstYearFlow(null);
        delete real.resource.loadJson;
        // 單例的局面清掉（學府紀錄、庫存、名冊），同一行程的其他測試才不會接到
        session.startNewGame(1);
        real.rosterStore.replaceAll([]);
        delete real.event.emit;
    }
}

/** 武將詳情「年齡」那一行：真的元件，只換掉節點寫入 */
function ageLine(general: any): string {
    const panel = Object.create(GeneralDetailBasicsChild.prototype);
    const lines = new Map<unknown, string>();
    Object.assign(panel, {
        _lAge: 'age', t: (key: string) => key,
        _set: (label: unknown, text: string) => lines.set(label, text),
        _setOptional: () => undefined, _applyMeter: () => undefined, _applyMentorLines: () => undefined,
    });
    panel.onDataUpdate(general);
    return lines.get('age') ?? '';
}

/** 走真的換季（入學令由季結發放）到第二年春天；冬末沒人守城就照遊戲規則認輸 */
async function toSecondSpring(session: any): Promise<void> {
    for (let i = 0; i < 4; i++) {
        // 新流程秋天黃巾、冬天夜襲打贏才能往下走
        const gate = session.seasonGateStageId();
        if (gate) await session.recordBattle(['zhao-yun'], 'player-win', { stageId: gate });
        if (i === 3) session.forfeitUndefendedYearEnd();
        await session.advanceSeason();
        await settle();
    }
    assert.equals('2-1', `${session.gameTime.currentYear}-${session.gameTime.currentSeason}`);
}

/** 大廳小人圖照倉庫裡實際有的檔案判定（測試假引擎查不到資源） */
async function withHallArt(body: () => Promise<void>): Promise<void> {
    const res = require('cc').resources;
    const real = res.getInfoWithPath;
    res.getInfoWithPath = (path: string) => (existsSync(join(__dirname, '..', 'assets/resources', `${path.replace(/\/texture$/, '')}.png`)) ? {} : null);
    try { await body(); } finally {
        res.getInfoWithPath = real;
        FriendshipService.getInstance().loadSnapshot();
    }
}

const visitCard = (scene: any): any => scene._guideQueue.getAll().find((x: any) => x.id === 'first-year-youth-visit');

function setAge(session: any, id: string, age: number): void {
    const roster = session.roster;
    roster.find((g: any) => g.id === id).age = age;
    session._roster.replaceAll(roster);
}

export function createFirstYearYouthAcademySuite(): TestSuite {
    const suite = new TestSuite('FirstYearYouthAcademy');

    suite.test('第一年：入口在、寫明年春天開放，開不了入學頁', () => run(true, async (r) => {
        assert.isTrue(r.session.itemCount(ADMISSION_TOKEN_ID) >= 0);
        await services().api.cmd('item.grant', { itemId: ADMISSION_TOKEN_ID, qty: 1, source: 'REFUND' });
        let hub = 0;
        r.scene._openNurtureHub = () => { hub++; };
        await r.open();
        assert.equals(1, hub, '有入學令也先進培育院，不直接跳學府');
        const view = buildNurtureHubView({ unveilCount: 0, academyTurn: null, shrineReady: false, lockTitle: () => '', academyNextYear: isAcademyClosedThisYear(r.session) }, 0);
        const gate = view.sections.find((x) => x.id === 'academy')!.gate;
        assert.equals('明年春天開放', gate?.kind === 'locked' ? (gate.condition as { zhTW?: string }).zhTW : '');
        r.scene._openAcademyFlow();
        await settle();
        assert.isFalse(r.enrollOpen());
        assert.isTrue(r.toasts.some((t) => t.includes('明年春天開放') || t.includes('academy_next_year')), r.toasts.join('|'));
        assert.equals(0, r.scene._guideQueue.getAll().filter((x: any) => x.id === 'academy-empty-guide').length, '只出一次提示，不另外排卡');
        assert.equals(0, r.scene._academyFlow.enrollChildren().length, '第一年六少年不列入名單');
    }));

    suite.test('第二年春天：手上有入學令，交情最深的少年主動來找、排在名單第一', () => run(true, async (r) => {
        // 用 loadSnapshot 給定值：add() 受每季上限（20），蓋不過趙雲第一年兩場劇情戰累積的交情
        FriendshipService.getInstance().loadSnapshot({ 'lu-su': 60 });
        try {
            await toSecondSpring(r.session);
            assert.equals(3, r.session.itemCount(ADMISSION_TOKEN_ID), '走真換季的入學令（每季 1、上限 3）');
            const card = r.scene._guideQueue.getAll().find((x: any) => x.id === 'first-year-youth-visit');
            assert.isTrue(!!card, '應有少年來訪卡');
            card.onAccept();
            await settle();
            assert.isTrue(r.enrollOpen(), r.toasts.join('|'));
            assert.equals('lu-su', r.scene._academyFlow._enrollModel().child.id);
        } finally {
            FriendshipService.getInstance().loadSnapshot();
        }
    }));

    suite.test('主動來訪：「！」掛在來訪者本人頭上；他上不了場時卡仍點得到', () => run(true, (r) => withHallArt(async () => {
        r.scene.isValid = true;
        FriendshipService.getInstance().loadSnapshot({ 'cai-yan': 60 });
        await toSecondSpring(r.session);
        for (let i = 0; i < 5; i++) {
            r.scene._hallWalkerState = null;
            r.scene._guideQueue.setAnchorGeneralId('zhao-yun');
            const cast = r.scene._buildHallCast(null);
            assert.isTrue(cast.generals.some((g: any) => g.id === 'cai-yan'), cast.generals.map((g: any) => g.id).join());
            assert.equals('cai-yan', [...cast.markStyleById.keys()].join());
        }
        assert.isTrue(r.scene._onHallActorTap('cai-yan').text.includes('主動來找你'));

        // 魯肅沒有大廳小人圖：不能上場，卡由在場的人轉告
        FriendshipService.getInstance().loadSnapshot({ 'lu-su': 60 });
        r.scene._offerFirstYearYouthVisit();
        r.scene._hallWalkerState = null;
        const cast = r.scene._buildHallCast(null);
        assert.isFalse(cast.generals.some((g: any) => g.id === 'lu-su'));
        const [relay] = [...cast.markStyleById.keys()] as string[];
        assert.isTrue(!!relay, '要有人掛標記');
        assert.isTrue(!!r.scene._onHallActorTap(relay).volunteer);
    })));

    suite.test('主動來訪：沒按掉的卡過季就撤，別的導引項目不動', () => run(true, async (r) => {
        await toSecondSpring(r.session);
        assert.isTrue(!!visitCard(r.scene));
        r.scene._guideQueue.enqueue({ id: 'other-guide', priority: 'matchmaker', markStyle: 'promotion', guideSpeech: 'x', acceptLabel: 'a', declineLabel: 'b', actionId: 'other' });
        await r.session.advanceSeason();
        await settle();
        assert.equals(2, r.session.gameTime.currentSeason);
        assert.isFalse(!!visitCard(r.scene), '夏天不該還掛著春天的卡');
        assert.equals('other-guide', r.scene._guideQueue.getAll().map((x: any) => x.id).join());
    }));

    suite.test('主動來訪：季中從別的入口入學，卡就撤掉', () => run(true, async (r) => {
        r.scene.isValid = true;
        await toSecondSpring(r.session);
        await r.open();
        assert.isTrue(await r.scene._academyFlow.enroll(), r.toasts.join('|'));
        assert.equals(null, r.scene._liveYouthVisitorId());
        assert.isFalse(!!visitCard(r.scene));
    }));

    suite.test('主動來訪：15 歲少年掛標記點得到導引卡；卡收掉後照舊只講孩童短句', () => run(true, (r) => withHallArt(async () => {
        r.scene.isValid = true;
        FriendshipService.getInstance().loadSnapshot({ 'cai-yan': 60 });
        await toSecondSpring(r.session);
        setAge(r.session, 'cai-yan', 15);
        setAge(r.session, 'zhao-yun', 15);
        r.scene._buildHallCast(null);
        const other = r.scene._onHallActorTap('zhao-yun');
        assert.isFalse(!!other.volunteer, '沒掛標記的 15 歲少年不接卡');
        const tapped = r.scene._onHallActorTap('cai-yan');
        assert.isTrue(tapped.text.includes('主動來找你'), tapped.text);
        tapped.volunteer.onDecline();
        const after = r.scene._onHallActorTap('cai-yan');
        assert.isFalse(!!after.volunteer);
        assert.isFalse(after.text.includes('主動來找你'), after.text);
    })));

    suite.test('改造存檔：大廳培育 → 入學頁，六位少年都選得到，入學扣一張入學令', () => run(true, async (r) => {
        await toSecondSpring(r.session);
        const before = r.session.itemCount(ADMISSION_TOKEN_ID);
        await r.open();
        assert.isTrue(r.enrollOpen(), `入學頁沒開：${r.toasts.join('|')}`);
        const flow = r.scene._academyFlow;
        const seen = new Set<string>();
        for (let i = 0; i < 6; i++) {
            const model = flow._enrollModel();
            assert.equals(6, model.childCount);
            assert.isTrue(model.canEnroll, `${model.child.id}：${model.notice}`);
            seen.add(model.child.id);
            await flow.selectChild(1);
        }
        assert.equals([...firstYearFlowConfig().youthIds].sort().join(), [...seen].sort().join());
        const picked = flow._enrollModel().child.id;
        assert.isTrue(await flow.enroll(), r.toasts.join('|'));
        assert.equals(before - 1, r.session.itemCount(ADMISSION_TOKEN_ID));
        assert.isTrue(r.session.isAcademyActive);
        assert.equals(picked, r.session.getAcademyRecord().committed.childId);
    }));

    suite.test('改造存檔：學府真的結業後轉成年版，不再顯示少年名將', () => run(true, async (r) => {
        await toSecondSpring(r.session);
        await r.open();
        const flow = r.scene._academyFlow;
        const id = flow._enrollModel().child.id;
        const youth = { ...r.session.roster.find((g: any) => g.id === id) };
        const adult = r.session.adultTemplateOf(id);
        assert.isTrue(ageLine(youth).includes('youth_tag_ready'));
        assert.isTrue(await flow.enroll(), r.toasts.join('|'));
        await flow.qaFastForward(36);
        await settle();
        const grad = r.session.roster.find((g: any) => g.id === id);
        assert.isTrue(!!grad.graduationRating, `沒結業：${r.toasts.join('|')}`);
        assert.isFalse(!!grad.youth, '少年標記要拿掉');
        assert.equals(adult.age ?? youth.youth.enrollAge, grad.age);
        assert.isTrue(grad.str >= adult.str && grad.int >= adult.int, '數值回到成年版以上');
        assert.isTrue(grad.ep >= adult.ep);
        assert.isFalse(ageLine(grad).includes('youth_tag'), ageLine(grad));
        assert.isTrue(r.session.isReworkSave(), '轉正後仍認得出是改造存檔');
    }));

    suite.test('改造存檔沒有入學令：照樣進得了入學頁，但按入學會擋下', () => run(true, async (r) => {
        await toSecondSpring(r.session);
        const left = r.session.itemCount(ADMISSION_TOKEN_ID);
        if (left > 0) await services().api.cmd('item.consume', { itemId: ADMISSION_TOKEN_ID, qty: left, sink: 'ENROLL' });
        r.scene._openAcademyFlow();
        await settle();
        assert.isTrue(r.enrollOpen());
        assert.isFalse(await r.scene._academyFlow.enroll());
        assert.isFalse(r.session.isAcademyActive);
    }));

    suite.test('開關關：同一份六少年存檔仍只收子嗣，被守衛擋下', () => run(true, async (r) => {
        configureFirstYearFlow({ firstYearRework: false });
        r.scene._openAcademyFlow();
        await settle();
        assert.isFalse(r.enrollOpen());
        assert.equals('academy-empty-guide', r.scene._guideQueue.peek()?.id);
    }));

    suite.test('只放行名單上的六少年：同齡的其他武將不因開關放行', () => run(true, async (r) => {
        await toSecondSpring(r.session);
        const snapshot = r.session.createSnapshot();
        const outsider = { ...snapshot.roster[0], id: 'outsider-15', age: 15 };
        await r.session.applySnapshot({ ...snapshot, roster: [...snapshot.roster.map((g: any) => ({ ...g, age: 14 })), outsider] });
        assert.isTrue(r.session.isReworkSave());
        r.scene._openAcademyFlow();
        await settle();
        assert.isFalse(r.enrollOpen(), '名單外的 15 歲武將不算入學候選');
    }));

    return suite;
}

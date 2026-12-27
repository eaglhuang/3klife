/**
 * 1227-c：開場信「啟動宿命轉蛋」按了沒反應。用真的 LobbyScene 接線與整頁信（UiPopup／UiButton），
 * 照 Cocos 規則（最上面收點擊的節點吃掉觸控）點點看；另驗存檔永不回應時開場按鈕仍往下。
 */
import { BlockInputEvents, Button, Label, Node, UITransform } from 'cc';
import { readFileSync } from 'fs';
import { join } from 'path';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { ServiceLoader, services } from '../assets/scripts/core/managers/ServiceLoader';
import { UxPage } from '../assets/scripts/ui/coreux/UxPage';
import { giftForPlayerOrigin } from '../assets/scripts/core/systems/PlayerOriginPick';
import { isDestinyStar } from '../assets/scripts/core/systems/DestinyPool';
import { openOriginRegionPick } from '../assets/scripts/ui/coreux/OriginRegionOpening';
import { DestinyOpeningController, SAVE_TIMING, saveOrMoveOn } from '../assets/scripts/ui/core/DestinyOpeningController';
import { LobbyOpeningPanels, type LobbyOpeningPanelPorts } from '../assets/scripts/ui/core/LobbyOpeningPanels';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';
import { fixture } from './LobbyOpeningPanels.test';

type Loose = Record<string, any>;

/** 共用替身沒有層序：補 setSiblingIndex／destroyAllChildren */
async function withTree(run: () => Promise<void>): Promise<void> {
    await withNodes(async () => {
        const proto = (Node as unknown as { prototype: Loose }).prototype;
        const old = { set: proto.setSiblingIndex, get: proto.getSiblingIndex, all: proto.destroyAllChildren };
        proto.setSiblingIndex = function (this: Loose, index: number) {
            const list = this.parent?.children as Loose[] | undefined;
            if (!list) return;
            list.splice(list.indexOf(this), 1);
            list.splice(index, 0, this);
        };
        proto.getSiblingIndex = function (this: Loose) { return this.parent?.children.indexOf(this) ?? 0; };
        proto.destroyAllChildren = function (this: Loose) { for (const c of [...this.children]) c.destroy(); };
        try { await run(); } finally {
            proto.setSiblingIndex = old.set; proto.getSiblingIndex = old.get; proto.destroyAllChildren = old.all;
        }
    });
}

function make(parent: Node, name: string): Node {
    const node = new Node(name);
    node.addComponent(UITransform).setContentSize(1080, 2338);
    node.parent = parent;
    return node;
}
/** 照 Cocos 規則找最上面收得到點擊的節點：後面的兄弟、子節點優先；擋點擊或有觸控監聽才算 */
function topReceiver(node: Node): Node | null {
    for (const child of [...node.children].reverse()) {
        if (!child.active) continue;
        const hit = topReceiver(child);
        if (hit) return hit;
        const listens = (child as unknown as { _events: Map<string, unknown[]> })._events;
        if (child.getComponent(BlockInputEvents) || listens.get(Node.EventType.TOUCH_END)?.length) return child;
    }
    return null;
}
const names = (node: Node): string[] => node.children.reduce<string[]>((all, c) => all.concat(c.name, names(c)), []);
const flush = async (): Promise<void> => { for (let i = 0; i < 20; i++) await new Promise<void>(r => setImmediate(r)); };
const sleep = (ms: number): Promise<void> => new Promise<void>(r => setTimeout(r, ms));
const never = (): Promise<never> => new Promise<never>(() => undefined);

/** 縮短等待與重試，跑完還原 */
async function quick(run: () => Promise<void>): Promise<void> {
    const old = { ...SAVE_TIMING };
    Object.assign(SAVE_TIMING, { waitMs: 15, rollWaitMs: 15, retryMs: [5, 5] });
    try { await run(); } finally { Object.assign(SAVE_TIMING, old); }
}

function makeSession(save: () => Promise<void> = async () => undefined): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService({ save, load: async () => null, lastLoadRecoveredFromBackup: () => false });
    return session;
}

async function withServices(session: GameSession, run: () => Promise<void>): Promise<void> {
    const original = ServiceLoader.getInstance;
    const fake = {
        session,
        i18n: { t: (k: string) => k, tr: (_k: string, zh: string) => zh, setLocale: async () => undefined, locale: 'zh-TW', onLocaleChanged: () => () => undefined, getFont: () => null },
        event: { emit: () => undefined, on: () => undefined, off: () => undefined },
    };
    ServiceLoader.getInstance = (() => fake) as never;
    try { await run(); } finally { ServiceLoader.getInstance = original; }
}

/**
 * 真的 LobbyScene 接線：_mountOpeningPanels、_getOpeningPanels 的接口、_enterOpeningPhase、_keepOpeningOnTop。
 * 只換掉讀版型（_mountPreviewScreenHost，照樣掛一個擋點擊的宿主）與和信無關的掛載。
 */
async function withLobby(isNewPlayer: boolean, run: (r: { scene: Node; lobby: Loose; hosts: string[] }) => Promise<void>): Promise<void> {
    const session = makeSession();
    session.setPlayerOriginId('jingzhou');
    await withTree(() => withServices(session, async () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const scene = new Node('Canvas');
        scene.addComponent(UITransform).setContentSize(1080, 2338);
        const hosts: string[] = [];
        const lobby = Object.create(LobbyScene.prototype) as Loose;
        Object.defineProperty(lobby, 'node', { value: scene });
        Object.assign(lobby, {
            _openingPanels: null, _introHost: null, _showcaseHost: null, _youthPickHost: null, _lordInteractionHost: null,
            _openingFlow: null, _isNewPlayer: isNewPlayer, _openingUiReady: !isNewPlayer, _originPick: null, _generals: [],
            _mountDestinyOpening: async () => undefined, _mountOpeningIntro: async () => undefined,
            _refreshPopupAvailability: () => undefined, scheduleOnce: () => undefined, _focusTutorialTarget: () => undefined,
            _mountPreviewScreenHost: async (name: string) => {
                hosts.push(name);
                const node = make(scene, name);
                node.addComponent(BlockInputEvents);
                node.active = false;
                return { node, binder: null };
            },
        });
        await lobby._mountOpeningPanels();
        try { await run({ scene, lobby, hosts }); } finally { scene.destroy(); }
    }));
}

async function press(scene: Node): Promise<void> {
    const button = topReceiver(scene);
    button?.emit(Node.EventType.TOUCH_START);
    button?.emit(Node.EventType.TOUCH_END);
    await flush();
}

export function createLetterStuck1227cSuite(): TestSuite {
    const suite = new TestSuite('LetterStuck1227c（開場信按鈕卡死）');
    const TOP = 'BtnCloseOpeningLetter';

    suite.test('全新存檔：信出現後最上層收點擊的就是信頁按鈕，沒有信件宿主；轉向後仍是；按下往下一步且不重出', () => withLobby(true, async ({ scene, lobby, hosts }) => {
        let showcase = 0;
        lobby._showInitialShowcase = async () => { showcase++; };
        lobby._enterOpeningPhase('showcase');
        assert.equals(TOP, topReceiver(scene)?.name);
        assert.isFalse(hosts.includes('OpeningLetterHost') || names(scene).includes('OpeningLetterHost'));
        // 之後才掛好的大廳面板，再照大廳的重排
        make(scene, 'LobbyHallHost').addComponent(BlockInputEvents);
        lobby._keepOpeningOnTop();
        assert.equals(TOP, topReceiver(scene)?.name);
        // 直橫轉向：彈窗跟著尺寸重排，開場宿主重建後大廳再重排一次
        scene.getComponent(UITransform)!.setContentSize(2338, 1080);
        scene.emit(Node.EventType.SIZE_CHANGED);
        const rotating = { rebuildWhileHidden: false, rebuildWhileVisible: false, onOrientationRebuilt: null as null | (() => void) };
        lobby._rebuildOpeningHost(rotating, () => lobby._openingPanels.refreshOpeningLetter());
        rotating.onOrientationRebuilt!();
        assert.equals(TOP, topReceiver(scene)?.name);
        await press(scene);
        assert.equals(1, showcase);
        lobby._openingPanels.refreshOpeningLetter();
        assert.isFalse(names(scene).includes(TOP), '已讀不重出');
    }));

    suite.test('舊玩家未讀且引導沒看完：引導底板不可蓋住信，信讀完引導才出', () => withLobby(false, async ({ scene, lobby }) => {
        lobby._openingPanels.refreshOpeningLetter();
        assert.equals(TOP, topReceiver(scene)?.name);
        // 大廳每 0.3 秒會重整一次引導（_tickRotateGate），單獨重整也不可蓋住信
        lobby._openingPanels.refreshOnboarding();
        assert.equals(TOP, topReceiver(scene)?.name);
        lobby._keepOpeningOnTop();
        assert.equals(TOP, topReceiver(scene)?.name);
        await press(scene);
        assert.equals('OnboardingTutorialHost', topReceiver(scene)?.name);
    }));

    suite.test('宿命確定：存檔永不回應（含開局中的自動存檔）照樣往下', () => quick(async () => {
        let calls = 0;
        const session = makeSession(() => { calls++; return never(); });
        const f = fixture(true, true, session);
        await f.panels.mountDestiny();
        f.panels.openDestiny();
        await flush();
        f.click('DestinyOpeningHost', 'btnDestinyConfirm');
        await sleep(120); await flush();
        assert.isTrue(f.events.includes('destiny-locked'));
        assert.isFalse(f.hosts.get('DestinyOpeningHost')!.node.active);
        assert.isTrue(calls > 1, '背景有重試');
    }));

    suite.test('宿命確定：存檔期限內失敗照舊留在宿命池，再按確定成功', () => quick(async () => {
        let calls = 0;
        // 第 1 次是開局中的自動存檔，第 2 次是確定後的存檔
        const session = makeSession(() => ++calls <= 2 ? Promise.reject(new Error('quota')) : Promise.resolve());
        const f = fixture(true, true, session);
        await f.panels.mountDestiny();
        f.panels.openDestiny();
        await flush();
        f.click('DestinyOpeningHost', 'btnDestinyConfirm'); await flush();
        assert.isFalse(f.events.includes('destiny-locked'));
        f.click('DestinyOpeningHost', 'btnDestinyConfirm'); await flush();
        assert.isTrue(f.events.includes('destiny-locked'));
    }));

    suite.test('選出身：存檔永不回應照樣往下', () => quick(async () => {
        const session = makeSession(never);
        await withTree(() => withServices(session, async () => {
            const widget = (require('cc') as { Widget: { prototype: Loose } }).Widget.prototype;
            widget.updateAlignment = () => undefined;
            // 只驗按鈕流程，不畫畫面
            const render = UxPage.prototype.render;
            UxPage.prototype.render = () => undefined;
            const scene = new Node('Canvas');
            let done = 0;
            const page = openOriginRegionPick(scene, () => { done++; }, () => undefined);
            page.act('next'); page.act('next');
            await sleep(80);
            assert.equals(1, done);
            assert.isTrue(!!session.playerOriginId);
            scene.destroy();
            UxPage.prototype.render = render;
        }));
    }));

    suite.test('重試：第一次失敗第二次成功，存的是當下進度，成功後不再存、不報錯', () => quick(async () => {
        const saved: string[] = [];
        let progress = 'old';
        let gaveUp = 0;
        await saveOrMoveOn(async () => {
            saved.push(progress);
            if (saved.length === 1) { progress = 'new'; throw new Error('quota'); }
        }, () => { gaveUp++; }, true);
        await sleep(60);
        assert.equals('old,new', saved.join());
        assert.equals(0, gaveUp);
    }));

    suite.test('重試：第一次永不回應就往下、第二次成功；一直失敗才通知', () => quick(async () => {
        let calls = 0;
        let gaveUp = 0;
        await saveOrMoveOn(() => ++calls === 1 ? never() : Promise.resolve(), () => { gaveUp++; });
        await sleep(60);
        assert.equals(2, calls);
        assert.equals(0, gaveUp);
        calls = 0;
        await saveOrMoveOn(() => { calls++; return Promise.reject(new Error('quota')); }, () => { gaveUp++; }, true);
        await sleep(60);
        assert.equals(3, calls);
        assert.equals(1, gaveUp);
    }));

    suite.test('選出身：存檔一直失敗，給玩家看得到的提示', () => quick(async () => {
        const session = makeSession(() => Promise.reject(new Error('quota')));
        await withTree(() => withServices(session, async () => {
            (require('cc') as { Widget: { prototype: Loose } }).Widget.prototype.updateAlignment = () => undefined;
            const render = UxPage.prototype.render;
            UxPage.prototype.render = () => undefined;
            const toasts: string[] = [];
            const scene = new Node('Canvas');
            const page = openOriginRegionPick(scene, () => undefined, message => { toasts.push(message); });
            page.act('next'); page.act('next');
            await sleep(80);
            scene.destroy();
            UxPage.prototype.render = render;
            assert.equals('存檔沒有成功，之後自動存檔時會再試一次', toasts.join());
        }));
    }));

    suite.test('開局禮物超過上限才入帳：入帳後再存一次，最終存檔含禮物且只發一次', () => quick(async () => {
        const loader = services();
        loader.initialize();
        let stored: { silver: number } = { silver: -1 };
        let grants = 0;
        const session = makeSession();
        session.setSaveService({
            save: async () => { stored = { silver: grants }; }, load: async () => null, lastLoadRecoveredFromBackup: () => false,
        });
        session.setPlayerOriginId('gentry');
        const api = loader.api;
        const cmd = api.cmd;
        api.cmd = (async () => { await sleep(40); grants++; return { ok: true }; }) as never;
        try {
            const f = fixture(true, true, session);
            await f.panels.mountDestiny();
            f.panels.openDestiny();
            await flush();
            f.click('DestinyOpeningHost', 'btnDestinyConfirm');
            await sleep(30); await flush();
            assert.isTrue(f.events.includes('destiny-locked'), '不等禮物');
            await sleep(250); await flush();
            const expected = giftForPlayerOrigin('gentry')!;
            const calls = (expected.silver > 0 ? 1 : 0) + expected.items.length + (expected.grain > 0 ? 1 : 0);
            assert.equals(calls, grants, '每項禮物只發一次');
            assert.equals(calls, stored.silver, '最後一次存檔在禮物全部入帳之後');
        } finally { api.cmd = cmd; }
    }));

    suite.test('抽宿命池太久：不改本機抽、出重試提示，按了續等同一筆（不重送命令）', () => quick(async () => {
        const session = makeSession();
        const read = (file: string): any => JSON.parse(readFileSync(join(__dirname, '../assets/resources/data', file), 'utf8'));
        const generals = read('generals.json');
        let calls = 0;
        let deliver: (ids: string[] | null) => void = () => undefined;
        const prompts: Array<() => void> = [];
        const c = new DestinyOpeningController({
            config: () => read('gacha-config.json').find((p: { poolId: string }) => p.poolId === 'destiny-pool'),
            generals: () => generals, session, random: () => 0.3, seed: () => 1,
            rollRound: () => { calls++; return new Promise<string[] | null>(r => { deliver = r; }); },
            askRollRetry: () => new Promise<void>(r => { prompts.push(r); }),
            onStarted: () => undefined,
        });
        let done = false;
        void c.rollAsync().then(ok => { done = ok; });
        await sleep(60);
        assert.equals(1, prompts.length);
        assert.equals(0, c.getView().rolledIds.length, '沒有改本機抽');
        prompts[0]();
        await sleep(60);
        assert.equals(2, prompts.length, '再逾時再提示');
        const filler = generals.filter((g: { id: string; gender?: string }) => g.gender !== '女' && !isDestinyStar(g.id)).slice(-9).map((g: { id: string }) => g.id);
        const ids = ['sun-ce', ...filler];
        deliver(ids);
        prompts[1]();
        await sleep(30);
        assert.isTrue(done);
        assert.equals(1, calls);
        assert.equals([...ids].sort().join(), [...c.getView().rolledIds].sort().join());
    }));

    suite.test('抽宿命池永不回應：重試過一次後提示要能重新整理；舊畫面按重轉／確定有回應', () => quick(async () => {
        const session = makeSession();
        const f = fixture(true, true, session);
        const flags: boolean[] = [];
        const toasts: string[] = [];
        const prompts: Array<() => void> = [];
        let calls = 0;
        const filler = JSON.parse(readFileSync(join(__dirname, '../assets/resources/data/generals.json'), 'utf8'))
            .filter((g: { id: string; gender?: string }) => g.gender !== '女' && !isDestinyStar(g.id)).slice(0, 9).map((g: { id: string }) => g.id);
        f.ports.rollDestinyRound = () => ++calls === 1 ? Promise.resolve(['sun-ce', ...filler]) : never();
        f.ports.askDestinyRollRetry = retried => { flags.push(retried); return new Promise<void>(r => { prompts.push(r); }); };
        f.ports.showToast = message => { toasts.push(message); };
        await f.panels.mountDestiny();
        f.panels.openDestiny();
        await flush();
        const rolled = f.hosts.get('DestinyOpeningHost')!.texts.rolled;
        f.click('DestinyOpeningHost', 'btnDestinyReroll');
        await sleep(60);
        prompts[0]();
        await sleep(60);
        assert.equals('false,true', flags.join());
        prompts[1]();
        await flush();
        f.click('DestinyOpeningHost', 'btnDestinyReroll');
        f.click('DestinyOpeningHost', 'btnDestinyConfirm');
        await flush();
        assert.equals(2, toasts.length);
        assert.isTrue(toasts.every(t => t.startsWith('載入中') || t === 'ui.loading'), toasts.join());
        assert.equals(2, calls, '不重送命令');
        assert.equals(rolled, f.hosts.get('DestinyOpeningHost')!.texts.rolled, '沒有改本機抽');
        assert.isFalse(f.events.includes('destiny-locked'));
    }));

    suite.test('大廳接線：抽池重試視窗第一次只有再等等，之後多一顆重新整理且真的重載', () => withLobby(true, async ({ scene, lobby }) => {
        const ask = lobby._openingPanels._ports.askDestinyRollRetry as (retried: boolean) => Promise<void>;
        const modal = (): Node => scene.children.filter(c => c.name.includes('destiny-roll-retry')).pop()!;
        const buttons = (): Node[] => modal().children[0].children.filter(c => c.name.startsWith('Button'));
        const button = Button as unknown as Loose;
        const oldButton = { Transition: button.Transition, EventType: button.EventType };
        Object.assign(button, { Transition: { NONE: 0 }, EventType: { CLICK: 'click' } });
        // Label 的 string 依序是標題、內文、各鈕
        const texts = (node: Node): string[] => node.children.reduce<string[]>((all, c) => {
            const text = (c.getComponent(Label) as unknown as { string?: string } | null)?.string;
            return all.concat(text ? [text] : [], texts(c));
        }, []);
        let resumed = 0;
        void ask(false).then(() => { resumed++; });
        assert.equals(1, buttons().length);
        assert.equals('連線較慢|連線有點慢，正在等結果…|再等等', texts(modal()).join('|'));
        make(scene, 'DestinyPoolHost');
        lobby._keepOpeningOnTop();
        assert.equals(modal(), scene.children[scene.children.length - 1], '視窗蓋在開場畫面上');
        buttons()[0].emit(Button.EventType.CLICK);
        await flush();
        assert.equals(1, resumed);
        const old = (globalThis as Loose).location;
        let reloads = 0;
        (globalThis as Loose).location = { reload: () => { reloads++; } };
        try {
            void ask(true).then(() => { resumed++; });
            assert.equals(2, buttons().length);
            assert.equals('連線較慢|連線有點慢，正在等結果…|重新整理|再等等', texts(modal()).join('|'));
            buttons()[0].emit(Button.EventType.CLICK);
            await flush();
            assert.equals(1, reloads);
            assert.equals(1, resumed, '重載後不再往下跑');
        } finally { (globalThis as Loose).location = old; Object.assign(button, oldButton); }
    }));

    suite.test('存檔卡住把 API 佇列堵住：開局禮物不等', () => quick(async () => {
        const session = makeSession();
        const generals = JSON.parse(readFileSync(join(__dirname, '../assets/resources/data/generals.json'), 'utf8'));
        const pools = JSON.parse(readFileSync(join(__dirname, '../assets/resources/data/gacha-config.json'), 'utf8'));
        let started = 0;
        const c = new DestinyOpeningController({
            config: () => pools.find((p: { poolId: string }) => p.poolId === 'destiny-pool'),
            generals: () => generals, session, random: () => 0.3, seed: () => 1,
            onNewGame: never, onStarted: () => { started++; },
        });
        assert.isTrue(await c.rollAsync());
        void c.confirm();
        await sleep(60);
        assert.equals(1, started);
    }));

    suite.test('已讀存檔永遠不回應或失敗：照樣往下；連按兩下只走一次', () => withTree(async () => {
        for (const save of [never, () => Promise.reject(new Error('quota'))]) {
            const panels = new LobbyOpeningPanels({
                session: () => ({ openingLetter: { seen: false }, markOpeningLetterSeen: save }),
                isNewPlayer: () => true, warn: () => undefined,
                openingLetterPage: () => ({ front: () => undefined, destroy: () => undefined }),
            } as unknown as LobbyOpeningPanelPorts);
            await panels.mountOpeningLetter();
            let next = 0;
            panels.openLetterThen(() => { next++; });
            await panels.closeOpeningLetter();
            await panels.closeOpeningLetter();
            assert.equals(1, next);
        }
    }));

    suite.test('教學框（同字按鈕）：存檔卡住時按下卡片立刻收掉', () => withTree(async () => {
        const host = { node: make(new Node('Canvas'), 'OnboardingTutorialHost'), binder: null };
        const panels = new LobbyOpeningPanels({} as LobbyOpeningPanelPorts);
        Object.assign(panels, { _onboarding: { next: () => new Promise(() => undefined), shouldShow: () => true }, _onboardingHost: host });
        void panels.nextTutorial();
        assert.isFalse(host.node.active);
    }));

    return suite;
}

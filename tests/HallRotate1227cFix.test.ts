// hall-one-only-1227c 查核找到的兩個問題：確認窗開著轉向黑畫面、教學中轉向弄丟紅顏／子嗣通知
import { Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { confirmModalNodeName } from '../assets/scripts/ui/components/ConfirmModalLogic';
import { OrientationController } from '../assets/scripts/ui/core/OrientationCore';
import { OrientationSceneReloader } from '../assets/scripts/ui/core/OrientationSceneReload';
import { ROTATION_COVER_NAME } from '../assets/scripts/ui/kit/UiRotationCover';

type O = 'portrait' | 'landscape';
type Fake = any;

/** 測試替身缺的節點方法只在本組測試期間補上，結束還原 */
function patchCc(): () => void {
    const undo: Array<() => void> = [];
    const patch = (target: Fake, key: string, value: unknown): void => {
        const had = Object.getOwnPropertyDescriptor(target, key);
        Object.defineProperty(target, key, { configurable: true, writable: true, value });
        undo.push(() => { if (had) Object.defineProperty(target, key, had); else delete target[key]; });
    };
    const node = Node.prototype as Fake;
    patch(node, 'addChild', function (this: Fake, c: Fake) { c.parent = this; c.isValid = true; this.children.push(c); });
    patch(node, 'removeFromParent', function (this: Fake) { if (this.parent) this.parent.children = this.parent.children.filter((c: Fake) => c !== this); this.parent = null; });
    patch(node, 'destroy', function (this: Fake) { this.removeFromParent(); this.isValid = false; });
    patch(node, 'setPosition', function () { /* 版面不驗 */ });
    const ui = UITransform.prototype as Fake;
    patch(ui, 'setAnchorPoint', function () { /* 版面不驗 */ });
    patch(ui, 'setContentSize', function () { /* 版面不驗 */ });
    const kit = require('../assets/scripts/ui/life/cocos/LifeUiKit');
    patch(kit, 'makeBox', (p: Fake) => { const n = new Node('Fill') as Fake; p.addChild(n); return n; });
    patch(kit, 'placeBox', () => undefined);
    return () => undo.reverse().forEach((f) => f());
}

/** 真的方向控制器、場景重載器與大廳閘門；引擎（時鐘、畫布、換場）是替身 */
function createHall(start: O, sceneFields: (scene: Fake) => void = () => undefined, beforeReload?: () => Promise<boolean>, onSaveGiveUp?: () => void) {
    const manager = require('../assets/scripts/ui/core/OrientationManager');
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    let now = 0, seq = 0, reloads = 0;
    let timers: Array<{ id: number; at: number; fn: () => void; owner?: Fake }> = [];
    const later = (fn: () => void, ms: number, owner?: Fake): number => { timers.push({ id: ++seq, at: now + ms, fn, owner }); return seq; };
    let device: O = start;
    let gate: ((to?: O) => boolean) | null = null;
    let scene: Fake = null;
    let canvas: Fake = null;

    const add = (name: string): Fake => {
        const node = new Node(name) as Fake;
        canvas.addChild(node);
        node.activeInHierarchy = true;
        return node;
    };
    const controller = new OrientationController({
        getFrame: () => (device === 'portrait' ? { width: 390, height: 844 } : { width: 844, height: 390 }),
        getSafeInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
        applyDesign: () => undefined, holdDesign: () => undefined, loadPref: () => null, savePref: () => undefined, driverLock: () => undefined,
        getDeviceOrientation: () => device, isTextInputFocused: () => false,
        canApply: (to) => !gate || gate(to),
    });
    const build = (first: boolean): void => {
        if (scene) scene._dead = true;
        canvas = new Node('Canvas') as Fake;
        canvas.isValid = true;
        canvas.scene = { getComponentInChildren: () => ({ node: canvas }) };
        add('LobbyHallHost');
        const me: Fake = Object.create(LobbyScene.prototype);
        scene = me;
        Object.assign(me, {
            node: canvas, _ready: true, _hallMountsDone: true, _advancingSeason: false, _seasonPopupQueue: null, _seasonFlowPending: false,
            _autoPopups: null, _rewardScreen: null, _eventModals: { isIdle: () => true }, _openingFlow: null, _openingUnavailable: false,
            _openingPanels: null, _rotationCover: null, _builtOrientation: controller.orientation, _epiphanyCard: null,
            _hostRebuildsOnRotate: (n: string) => n === 'OnboardingTutorialHost',
            scheduleOnce: (fn: () => void, sec = 0) => { later(fn, sec * 1000, me); },
        });
        sceneFields(me);
        reloader.markBuilt(controller.orientation);
        const original = manager.setOrientationReloadGate;
        manager.setOrientationReloadGate = (g: (to?: O) => boolean) => { gate = g; };
        try { me._installReloadGate(); } finally { manager.setOrientationReloadGate = original; }
        if (!first) reloads++;
    };
    const reloader = new OrientationSceneReloader({
        currentScene: () => 'LobbyScene', notify: () => undefined, beforeReload, onSaveGiveUp,
        canReloadNow: () => !gate || gate(),
        reload: () => { later(() => build(false), 100); },
        setTimer: (fn, ms) => later(fn, ms),
        clearTimer: (h) => { timers = timers.filter((t) => t.id !== h); },
    });
    reloader.attach(controller);
    build(true);

    return {
        add,
        scene: () => scene,
        canvas: () => canvas,
        reloads: () => reloads,
        device: () => device,
        covered: () => canvas.children.some((c: Fake) => c.name === ROTATION_COVER_NAME && c.active),
        rotate: () => { device = device === 'portrait' ? 'landscape' : 'portrait'; controller.refresh(); },
        /** 走時間：到期計時器、大廳的 0.3 秒補重載、管理器的延後重試 */
        advance: async (ms: number): Promise<void> => {
            for (const end = now + ms; now < end;) {
                now += 100;
                for (;;) {
                    timers.sort((a, b) => a.at - b.at || a.id - b.id);
                    if (!timers[0] || timers[0].at > now) break;
                    const t = timers.shift()!;
                    if (!t.owner?._dead) t.fn();
                    await Promise.resolve();
                }
                reloader.flushPending();
                if (controller.hasDeferred) controller.refresh();
                await Promise.resolve();
            }
        },
    };
}

export function createHallRotate1227cFixSuite(): TestSuite {
    const suite = new TestSuite('HallRotate1227cFix（轉向：確認窗不黑畫面、通知不遺失）');

    const modals: Array<[string, string]> = [['確認窗', 'lobby.merc-bond-wine'], ['新版重整提示窗', 'build-update'], ['舊分頁強制重整窗', 'save.stale-tab']];
    for (const [label, key] of modals) {
        suite.test(`${label}開著直橫轉向：不留黑畫面，關窗後補轉`, async () => {
            const restore = patchCc();
            try {
                for (const start of ['portrait', 'landscape'] as O[]) {
                    const hall = createHall(start);
                    const modal = hall.add(confirmModalNodeName(key));
                    hall.rotate();
                    await hall.advance(1000);
                    assert.isFalse(hall.covered(), `${start} 起轉向 1 秒後，${label}仍被轉向遮罩蓋住`);
                    modal.destroy();
                    await hall.advance(2000);
                    assert.equals(1, hall.reloads(), `${start} 起關窗後要補重載一次`);
                    assert.equals(hall.device(), hall.scene()._builtOrientation, '補轉後大廳方向跟裝置一致');
                    assert.isFalse(hall.covered(), '補轉後沒有遮罩');
                }
            } finally { restore(); }
        });
    }

    for (const turns of [1, 5]) {
        suite.test(`存檔恆失敗、轉 ${turns} 次：9 秒後沒有遮罩、存檔重試有上限、玩家看得到提示`, async () => {
            const restore = patchCc();
            try {
                let saves = 0, notices = 0;
                const hall = createHall('portrait', () => undefined, async () => { saves++; return false; }, () => { notices++; });
                for (let i = 0; i < turns; i++) { hall.rotate(); await hall.advance(i < turns - 1 ? 2000 : 0); }
                await hall.advance(9000);
                assert.isFalse(hall.covered(), '9 秒後仍蓋著');
                const stable = saves;
                await hall.advance(20000);
                assert.isFalse(hall.covered());
                assert.equals(stable, saves, '放棄後不再為轉向存檔');
                assert.isTrue(saves <= 3 * turns, `存了 ${saves} 次`);
                assert.equals(0, hall.reloads());
                assert.isTrue(notices >= 1, '沒有提示');
            } finally { restore(); }
        });
    }

    suite.test('遮罩上限從第一次蓋上起算：掀開再蓋不重新計時', async () => {
        const restore = patchCc();
        try {
            // 存檔一直不回來：重載停在存檔，只剩硬上限能掀開
            const hall = createHall('portrait', () => undefined, () => new Promise<boolean>(() => undefined));
            hall.rotate();
            assert.isTrue(hall.covered());
            await hall.advance(6000);
            hall.scene()._dropRotationCover();
            hall.scene()._coverForRotation(hall.device());
            await hall.advance(2500);
            assert.isFalse(hall.covered(), '重蓋不得延長上限');
            hall.scene()._coverForRotation(hall.device());
            assert.isFalse(hall.covered(), '超過上限不再為同一次轉向蓋');
        } finally { restore(); }
    });

    suite.test('新手教學中轉向，看完教學後紅顏與子嗣通知都發得出來', async () => {
        const restore = patchCc();
        const loader = services() as Fake;
        const originalSession = Object.getOwnPropertyDescriptor(loader, 'session')!;
        const session = new GameSession() as Fake;
        Object.defineProperty(session, 'roster', { configurable: true, get: () => [{ id: 'child-1227', name: '子嗣甲', youth: true }] });
        session._openingLetter = { ...session._openingLetter, seen: true };
        Object.defineProperty(loader, 'session', { configurable: true, writable: true, value: session });
        const toasts: string[] = [];
        const i18nT = loader.i18n.t;
        loader.i18n.t = (key: string, ...args: string[]) => [key, ...args].join(' ');
        const off = loader.event.on('SHOW_TOAST', (p: { message: string }) => { toasts.push(p.message); });
        try {
            let newGame = true;
            const hall = createHall('portrait', (scene) => {
                Object.assign(scene, {
                    _isNewPlayer: newGame, _openingUiReady: true, _sortieHint: null,
                    _generals: [{ id: 'beauty-1227', name: '紅顏甲' }],
                    _loadDataJson: async () => [{ poolId: 'destiny-pool' }],
                    _mountPreviewScreenHost: async (name: string) => {
                        const node = hall.add(name);
                        node.getComponent = () => null;
                        return { node, binder: null };
                    },
                    _rebuildOpeningHost: () => undefined, _bringNodeToFront: () => undefined,
                    _refreshPopupAvailability: () => undefined, _refreshSeasonHud: () => undefined,
                });
            });

            // 新局剛開好：兩則通知在等教學看完（走宿命轉蛋真正的開局回呼）
            const before = hall.scene()._getOpeningPanels();
            await before.mountDestiny();
            before._destiny._beautyId = 'beauty-1227';
            await before._destiny._deps.onStarted('core');
            newGame = false;
            hall.scene()._isNewPlayer = false;
            await before.mountOnboarding();
            assert.equals(0, toasts.length, '前提：教學沒看完，通知還沒發');
            assert.isTrue(before.onboardingHost.node.active, '前提：教學框開著');

            hall.rotate();
            await hall.advance(2000);

            // 不管有沒有重載：在眼前這個大廳把教學看完
            const panels = hall.scene()._getOpeningPanels();
            if (panels !== before) {
                await panels.mountDestiny();
                await panels.mountOnboarding();
            }
            await panels.nextTutorial();
            await hall.advance(2000);

            assert.equals(1, toasts.filter((m) => m.indexOf('紅顏甲') >= 0).length, `紅顏通知要發一次，實際收到：${JSON.stringify(toasts)}`);
            assert.equals(1, toasts.filter((m) => m.indexOf('子嗣甲') >= 0).length, `子嗣通知要發一次，實際收到：${JSON.stringify(toasts)}`);
            assert.equals(hall.device(), hall.scene()._builtOrientation, '最後大廳方向跟裝置一致');
        } finally {
            off?.();
            loader.i18n.t = i18nT;
            Object.defineProperty(loader, 'session', originalSession);
            restore();
        }
    });

    return suite;
}

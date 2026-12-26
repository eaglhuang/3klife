// 存檔一直失敗時轉向：遮罩不可一直重蓋，否則整面黑、沒有任何按得到的鈕
import { Node, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { OrientationController } from '../assets/scripts/ui/core/OrientationCore';
import * as reloading from '../assets/scripts/ui/core/OrientationSceneReload';
import { ROTATION_COVER_NAME } from '../assets/scripts/ui/kit/UiRotationCover';

const { OrientationSceneReloader } = reloading;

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
function createHall(start: O, save: () => Promise<boolean>) {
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
        const me: Fake = new LobbyScene();
        scene = me;
        Object.assign(me, {
            node: canvas, _ready: true, _hallMountsDone: true, _advancingSeason: false, _seasonPopupQueue: null, _seasonFlowPending: false,
            _autoPopups: null, _rewardScreen: null, _eventModals: { isIdle: () => true }, _openingFlow: null, _openingUnavailable: false,
            _openingPanels: null, _rotationCover: null, _builtOrientation: controller.orientation, _epiphanyCard: null,
            _hostRebuildsOnRotate: () => false, _rotateGate: { show: () => undefined, hide: () => undefined, isShown: () => false },
            scheduleOnce: (fn: () => void, sec = 0) => { later(fn, sec * 1000, me); },
        });
        reloader.markBuilt(controller.orientation);
        const original = manager.setOrientationReloadGate;
        manager.setOrientationReloadGate = (g: (to?: O) => boolean) => { gate = g; };
        try { me._installReloadGate(); } finally { manager.setOrientationReloadGate = original; }
        if (!first) reloads++;
    };
    const reloader = new OrientationSceneReloader({
        currentScene: () => 'LobbyScene', notify: () => undefined,
        canReloadNow: () => !gate || gate(),
        reload: () => { later(() => build(false), 100); },
        beforeReload: save,
        setTimer: (fn, ms) => later(fn, ms),
        clearTimer: (h) => { timers = timers.filter((t) => t.id !== h); },
    });
    reloader.attach(controller);
    reloading.setActiveSceneReloader(reloader);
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
                // 大廳每 0.3 秒的巡檢：補重載走這條
                if (now % 300 === 0) scene._tickRotateGate();
                if (controller.hasDeferred) controller.refresh();
                for (let k = 0; k < 6; k++) await Promise.resolve();
            }
        },
    };
}

export function createHallRotate1227cSaveFailSuite(): TestSuite {
    const suite = new TestSuite('HallRotate1227cSaveFail（存檔恆失敗轉向不黑畫面）');

    suite.test('存檔恆失敗，大廳轉一次，9 秒後沒有轉向遮罩、按鈕按得到', async () => {
        const restore = patchCc();
        try {
            for (const start of ['portrait', 'landscape'] as O[]) {
                const hall = createHall(start, () => Promise.resolve(false));
                hall.rotate();
                await hall.advance(9000);
                // 之後 3 秒逐拍看：遮罩一出現就會吃掉點擊
                for (let t = 0; t < 3000; t += 100) {
                    assert.isFalse(hall.covered(), `${start} 起轉向 ${(9000 + t) / 1000} 秒後，轉向遮罩仍蓋住大廳按鈕`);
                    await hall.advance(100);
                }
            }
        } finally {
            reloading.setActiveSceneReloader(null);
            restore();
        }
    });

    return suite;
}

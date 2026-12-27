// 培育院整頁的接線（1228 三線合併驗收）：轉向、底欄第三格、返回鍵、回培育院的輪詢
import { Color, Component, Label, Node, UITransform } from 'cc';
import { redrawsOnResize } from '../assets/scripts/ui/core/SelfRedrawingScreens';
import { assert, TestSuite } from './TestRunner';
import { withNodes } from './UiKit.test';

// 用 require：靜態匯入會把整個大廳畫面拉進 tsconfig.test 的型別檢查
const { mountNurtureHub } = require('../assets/scripts/ui/components/NurtureHubPage');
type NurtureHubState = any;

const state: NurtureHubState = { unveilCount: 0, academyTurn: null, shrineReady: false, lockTitle: () => '', gold: 1, gems: 1, food: 1, missionCount: 2, menuDot: false };

function find(root: Node, name: string): Node | null {
    if (root.name === name) return root;
    for (const c of root.children) {
        const hit = find(c, name);
        if (hit) return hit;
    }
    return null;
}
function labels(root: Node): string[] {
    const own = root.getComponent(Label)?.string;
    return [...(own ? [own] : []), ...root.children.flatMap(labels)];
}
function mount(width: number, height: number): ReturnType<typeof mountNurtureHub> {
    const host = new Node('Canvas');
    host.addComponent(UITransform).setContentSize(width, height);
    // 替身的 Component 沒有轉呼叫節點的方法（櫻花層畫 Graphics 要用）
    Object.assign(Component.prototype, {
        getComponent(this: { node: Node }, c: never) { return this.node.getComponent(c); },
        addComponent(this: { node: Node }, c: never) { return this.node.addComponent(c); },
    });
    Object.assign(Color, { fromHEX: (out: unknown) => out });
    return mountNurtureHub(host, { read: () => state, enter: () => undefined, dock: () => undefined, menu: () => undefined, back: () => undefined });
}

export function createNurtureHubSeam1228Suite(): TestSuite {
    const suite = new TestSuite('NurtureHubSeam1228');

    suite.test('培育院開著轉手機：版面要跟著轉（自己重排），關掉前不重載', () => withNodes(() => {
        const manager = require('../assets/scripts/ui/core/OrientationManager');
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const hub = mount(1080, 2338);
        assert.isTrue(redrawsOnResize(hub.node), '整頁要登記成會自己重排');
        let gate: (to?: 'portrait' | 'landscape') => boolean = () => true;
        const original = manager.setOrientationReloadGate;
        manager.setOrientationReloadGate = (g: typeof gate) => { gate = g; };
        const scene = Object.create(LobbyScene.prototype);
        Object.assign(scene, {
            _ready: true, _hallMountsDone: true, _advancingSeason: false, _seasonPopupQueue: null, _seasonFlowPending: false, _autoPopups: null,
            _rewardScreen: null, _eventModals: { isIdle: () => true }, _isOpeningInProgress: () => false,
            _activeCanvasHostNames: () => ['LobbyHallHost', 'NurtureHubPage'],
            _overlayChildren: () => [{ name: 'NurtureHubPage', activeInHierarchy: true }].map((f) => Object.assign(hub.node, { activeInHierarchy: f.activeInHierarchy })),
            _hostRebuildsOnRotate: () => false,
        });
        try { scene._installReloadGate(); } finally { manager.setOrientationReloadGate = original; }
        assert.isTrue(gate('landscape'), '版面要轉');
        assert.isFalse(gate(), '重載會把培育院丟掉');
        hub.destroy();
    }));

    suite.test('底欄第三格直橫都叫「任務」（按了都開任務榜）', () => withNodes(() => {
        for (const [w, h] of [[1080, 2338], [2338, 1080]]) {
            const hub = mount(w, h);
            const button = find(hub.node, 'UiButton:hub.nurture.dock.domestic');
            assert.isTrue(!!button, `${w}x${h} 找不到第三格`);
            const texts = labels(button as Node).join('|');
            assert.contains(texts, '任務', `${w}x${h}`);
            assert.contains(texts, '2', `${w}x${h} 件數紅點`);
            hub.destroy();
        }
    }));

    suite.test('返回鍵（ESC）：培育院開著時先關培育院', () => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const scene = Object.create(LobbyScene.prototype);
        let closed = 0;
        Object.assign(scene, {
            _cancelWineBond: null, _secondaryOverlayHosts: () => [], _missionScreensRef: null, _records: {}, _codex: {},
            _nurtureHub: { node: { isValid: true, activeInHierarchy: true, uuid: 'hub', parent: { parent: null }, getSiblingIndex: () => 3 } },
            _closeNurtureHub: () => { closed++; },
        });
        assert.isTrue(scene._closeTopLobbyOverlay());
        assert.equals(1, closed);
    });

    suite.test('重新打開培育院（首年目標「前往」、底欄）要收掉上一輪的回院輪詢，免得之後又自己跳出來', () => {
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const scene = Object.create(LobbyScene.prototype);
        const stopped: unknown[] = [];
        const pending = (): void => undefined;
        Object.assign(scene, {
            _nurtureReturn: pending, unschedule: (f: unknown) => { stopped.push(f); },
            _lobbyHallHost: null, node: {}, _closeNurtureHub: () => { throw new Error('stop-here'); },
        });
        try { scene._openNurtureHub(); } catch (e) { assert.contains(String(e), 'stop-here'); }
        assert.equals(1, stopped.length);
        assert.isTrue(scene._nurtureReturn === null);
    });

    return suite;
}

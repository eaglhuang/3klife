// @spec-source → 急件 20261227-0720 第 1 點：大廳只能有一份，舊的幕府大廳三塊板整個刪掉
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { Node, Sprite, SpriteFrame, UIOpacity } from 'cc';
import { OrientationSceneReloader } from '../assets/scripts/ui/core/OrientationSceneReload';
import { LobbyHallThemeNodeView } from '../assets/scripts/ui/core/LobbyHallThemeNodeView';

const SPEC = path.resolve(__dirname, '../assets/resources/ui-spec');
const LAYOUTS = ['lobby-hall-screen.json', 'lobby-hall-screen.layout.json', 'lobby-hall-screen.layout.portrait.json'];

export function createHallOneOnly1227cSuite(): TestSuite {
    const suite = new TestSuite('HallOneOnly1227c（大廳只有一份）');

    suite.test('三份版面沒有幕府大廳、任務牆與祭壇；用到的皮膚槽都還在', () => {
        const skin = JSON.parse(fs.readFileSync(path.join(SPEC, 'skins/lobby-hall-screen.skin.json'), 'utf8')).slots;
        for (const file of LAYOUTS) {
            const text = fs.readFileSync(path.join(SPEC, 'layouts', file), 'utf8');
            for (const gone of ['幕府大廳', 'wall-left', 'wall-right', 'lobby-hall-screen.altar']) assert.isTrue(text.indexOf(gone) < 0, `${file} 還有 ${gone}`);
            for (const m of text.matchAll(/"skinSlot": "(auto\.lobby-hall-screen[^"]*)"/g)) assert.isTrue(m[1] in skin, `${file} 缺皮膚槽 ${m[1]}`);
            assert.contains(text, 'ui.hall.btn.missions', `${file} 底欄第三格是任務`);
        }
    });

    suite.test('教學框開著直橫來回五次：每次都重載整個大廳，方向跟畫布一致', () => {
        const manager = require('../assets/scripts/ui/core/OrientationManager');
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        let gate: (to?: 'portrait' | 'landscape') => boolean = () => false;
        const original = manager.setOrientationReloadGate;
        manager.setOrientationReloadGate = (g: typeof gate) => { gate = g; };
        const scene = Object.create(LobbyScene.prototype);
        Object.assign(scene, {
            _ready: true, _hallMountsDone: true, _advancingSeason: false, _seasonPopupQueue: null, _seasonFlowPending: false, _autoPopups: null,
            _rewardScreen: null, _eventModals: { isIdle: () => true }, _isOpeningInProgress: () => false,
            _activeCanvasHostNames: () => ['LobbyHallHost', 'OnboardingTutorialHost', 'RotationCover'], _overlayChildren: () => [],
            _hostRebuildsOnRotate: (n: string) => n === 'OnboardingTutorialHost',
            _coverForRotation: () => undefined, _dropRotationCover: () => undefined,
        });
        try { scene._installReloadGate(); } finally { manager.setOrientationReloadGate = original; }

        const built: string[] = [];
        let timer: (() => void) | null = null;
        let changed: (i: { orientation: 'portrait' | 'landscape' }) => void = () => undefined;
        let canvas: 'portrait' | 'landscape' = 'portrait';
        const reloader = new OrientationSceneReloader({
            currentScene: () => 'LobbyScene', reload: () => built.push(canvas), notify: () => undefined,
            setTimer: (fn) => { timer = fn; return 1; }, clearTimer: () => { timer = null; }, canReloadNow: () => gate(),
        });
        reloader.attach({ orientation: canvas, on: (_e, cb) => { changed = cb; return () => undefined; } });
        for (let i = 0; i < 5; i++) {
            const to: 'portrait' | 'landscape' = canvas === 'portrait' ? 'landscape' : 'portrait';
            assert.isTrue(gate(to), '設計尺寸要跟著轉');
            canvas = to;
            changed({ orientation: to });
            (timer as (() => void) | null)?.();
        }
        assert.equals('landscape,portrait,landscape,portrait,landscape', built.join());
        assert.isFalse(reloader.hasPending);
    });

    suite.test('開著確認窗轉手機：尺寸照換但不蓋遮罩；關掉後才蓋、才重載', () => {
        const manager = require('../assets/scripts/ui/core/OrientationManager');
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        const { confirmModalNodeName } = require('../assets/scripts/ui/components/ConfirmModalLogic');
        let gate: (to?: 'portrait' | 'landscape') => boolean = () => false;
        const original = manager.setOrientationReloadGate;
        manager.setOrientationReloadGate = (g: typeof gate) => { gate = g; };
        const covers: string[] = [];
        let open = [confirmModalNodeName('x')];
        const scene = Object.create(LobbyScene.prototype);
        Object.assign(scene, {
            _ready: true, _hallMountsDone: true, _advancingSeason: false, _seasonPopupQueue: null, _seasonFlowPending: false, _autoPopups: null,
            _rewardScreen: null, _eventModals: { isIdle: () => true }, _isOpeningInProgress: () => false, _builtOrientation: 'landscape',
            _activeCanvasHostNames: () => ['LobbyHallHost', ...open], _overlayChildren: () => [], _hostRebuildsOnRotate: () => false,
            _coverForRotation: (to: string) => covers.push(to), _dropRotationCover: () => covers.push('drop'),
        });
        try { scene._installReloadGate(); } finally { manager.setOrientationReloadGate = original; }
        assert.isTrue(gate('portrait'), '確認窗自己會重排，尺寸照換');
        assert.isFalse(gate(), '開著確認窗不重載');
        assert.equals('drop', covers.join(), '不重載就不蓋');
        open = [];
        assert.isTrue(gate(), '關掉後可以補重載');
        covers.length = 0;
        gate('portrait');
        assert.equals('portrait', covers.join());
    });

    suite.test('教學中壓著的紅顏／子嗣通知，換一份大廳後照樣發一次', () => {
        const { LobbyOpeningPanels } = require('../assets/scripts/ui/core/LobbyOpeningPanels');
        const { heldOpeningNotices, clearHeldOpeningNotices } = require('../assets/scripts/ui/core/HeldOpeningNotices');
        heldOpeningNotices.beauty = '貂蟬';
        heldOpeningNotices.starterYouth = '阿斗';
        const got: string[] = [];
        const ports = (ready: boolean) => ({ canNotifyBeauty: () => ready, notifyBeauty: (n: string) => got.push(n), notifyStarterYouth: (n: string) => got.push(n) });
        new LobbyOpeningPanels(ports(false)).flushPendingBeauty();
        assert.equals('', got.join());
        const next = new LobbyOpeningPanels(ports(true));
        next.flushPendingBeauty();
        next.flushPendingBeauty();
        assert.equals('貂蟬,阿斗', got.join());
        heldOpeningNotices.beauty = '舊局';
        clearHeldOpeningNotices();
        next.flushPendingBeauty();
        assert.equals('貂蟬,阿斗', got.join(), '清掉後不帶到下一局');
    });

    suite.test('短橫屏進行中任務條讓開左側圖示鈕；直拿不動', () => {
        const { clearOfSideIcons } = require('../assets/scripts/ui/kit/UiRunningBar');
        const bar = { x: 20, y: 302, w: 1900, h: 122 };
        const wide = clearOfSideIcons(bar, 2337, 1080);
        assert.isTrue(wide.x >= 160 && wide.x + wide.w === bar.x + bar.w);
        assert.equals(20, clearOfSideIcons(bar, 1080, 2337).x);
    });

    suite.test('底圖：主題圖載好前藏著，載好（或載失敗）才亮', () => {
        const root = new Node('root');
        const bg = new Node('bg');
        (bg as unknown as { _ucufId: string })._ucufId = 'lobby-hall-screen.hall-bg';
        (bg as unknown as { isValid: boolean }).isValid = true;
        root.children.push(bg);
        const done: Array<(f: SpriteFrame | null) => void> = [];
        const view = new LobbyHallThemeNodeView(root, (_p, cb) => { done.push(cb); });
        view.setSprite('lobby-hall-screen.hall-bg', 'a');
        assert.equals(0, bg.getComponent(UIOpacity)!.opacity);
        done[0](new SpriteFrame());
        assert.equals(255, bg.getComponent(UIOpacity)!.opacity);
        assert.isTrue(!!bg.getComponent(Sprite));
        view.setSprite('lobby-hall-screen.hall-bg', 'b');
        assert.equals(255, bg.getComponent(UIOpacity)!.opacity, '換季換圖不熄燈');
    });

    return suite;
}

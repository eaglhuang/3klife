// 大廳轉向閘門（12/26 實拍：進大廳後背景面板還沒掛完就轉手機，停在舊版面）
import { readFileSync } from 'fs';
import { streetEntryPlacement } from '../assets/scripts/core/systems/HallLandscapeChrome';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { decideHallRotation, mayApplyHallOrientation, type HallRotationState } from '../assets/scripts/ui/core/ScreenOrientationTier';

const IDLE: HallRotationState = {
    hallShown: true, openingInProgress: false, flowBusy: false,
    activeHostNames: ['Camera', 'Background', 'LobbyHallHost', 'ToastContainer'],
};

export function createHallRotateGate1226Suite(): TestSuite {
    const suite = new TestSuite('HallRotateGate1226');
    suite.test('大廳本頁已開、沒事在跑：直接換版面（不等背景面板掛完）', () => {
        assert.equals('switch', decideHallRotation(IDLE));
    });
    suite.test('大廳本頁還沒開：按住', () => {
        assert.equals('hold', decideHallRotation({ ...IDLE, hallShown: false }));
    });
    suite.test('換季流程或彈窗佇列還有東西：按住，重載不可吃掉排隊中的視窗', () => {
        assert.equals('hold', decideHallRotation({ ...IDLE, flowBusy: true }));
    });
    suite.test('開著其他畫面或開場中：交給原本的規則', () => {
        assert.equals('rules', decideHallRotation({ ...IDLE, activeHostNames: ['LobbyHallHost', 'RewardScreen'], flowBusy: true }));
        assert.equals('rules', decideHallRotation({ ...IDLE, openingInProgress: true }));
    });
    suite.test('事件窗開著：版面跟著轉（窗會自己重排，按住舊版面卡片會超出畫面），關窗前不重載', () => {
        const names = ['LobbyHallHost', 'SeasonEventHost'];
        const rebuilds = (n: string): boolean => n === 'SeasonEventHost';
        assert.isTrue(mayApplyHallOrientation(true, names, 'landscape', undefined, rebuilds));
        assert.equals('rules', decideHallRotation({ ...IDLE, flowBusy: true, activeHostNames: names }));
        const scene = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.contains(scene, "if (name === 'SeasonEventHost') return true;");
    });
    suite.test('逛逛鈕：就地轉回直拿要還原直拿位置與大小（原本停在橫拿的縮放，蓋住推進一季）', () => {
        assert.equals('landscape', streetEntryPlacement(false, true));
        assert.equals('landscape', streetEntryPlacement(false, false));
        assert.equals('portrait', streetEntryPlacement(true, true));
        assert.equals('keep', streetEntryPlacement(true, false));
        const entry = readFileSync(join(__dirname, '../assets/scripts/ui/life/cocos/LifeStreetEntry.ts'), 'utf8');
        assert.contains(entry, 'streetEntryPlacement(isPortrait(), this.builtPortrait)');
    });
    suite.test('場景接線：閘門先問 decideHallRotation，佇列與換季狀態算忙碌', () => {
        const scene = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.contains(scene, "if (move !== 'rules') return move === 'switch';");
        assert.contains(scene, 'flowBusy: this._isHallFlowBusy(),');
        assert.contains(scene, 'return !this._eventModals.isIdle() || this._advancingSeason || this._seasonPopupQueue !== null');
        assert.contains(scene, 'hallShown: this._ready,');
    });
    suite.test('跨年查詢中、兩步彈窗之間轉手機：不重載；走完後補轉放行', () => {
        const manager = require('../assets/scripts/ui/core/OrientationManager');
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        let gate: (to?: 'portrait' | 'landscape') => boolean = () => true;
        const original = manager.setOrientationReloadGate;
        manager.setOrientationReloadGate = (g: typeof gate) => { gate = g; };
        const scene = Object.create(LobbyScene.prototype);
        Object.assign(scene, {
            _ready: true, _advancingSeason: false, _seasonPopupQueue: null, _seasonFlowPending: false, _autoPopups: null,
            _rewardScreen: null, _eventModals: { isIdle: () => true }, _isOpeningInProgress: () => false,
            _activeCanvasHostNames: () => ['LobbyHallHost'], _overlayChildren: () => [], _hostRebuildsOnRotate: () => false,
        });
        try { scene._installReloadGate(); } finally { manager.setOrientationReloadGate = original; }
        scene._seasonFlowPending = true;
        assert.isFalse(gate(), '成長小事查詢中不可重載');
        scene._seasonFlowPending = false;
        scene._autoPopups = {};
        assert.isFalse(gate('portrait'), '換季彈窗兩步之間不可重載');
        assert.isFalse(gate());
        scene._autoPopups = null;
        assert.isTrue(gate(), '走完後按住的那次轉向要放行');
    });
    suite.test('確認窗開著轉手機：版面跟著轉、關窗前不重載；底下有不會重排的頁面仍按住', () => {
        const manager = require('../assets/scripts/ui/core/OrientationManager');
        const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
        let gate: (to?: 'portrait' | 'landscape') => boolean = () => true;
        const original = manager.setOrientationReloadGate;
        manager.setOrientationReloadGate = (g: typeof gate) => { gate = g; };
        const scene = Object.create(LobbyScene.prototype);
        let names = ['LobbyHallHost', 'ConfirmModal:lobby.merc-bond-wine'];
        Object.assign(scene, {
            _ready: true, _hallMountsDone: true, _advancingSeason: false, _seasonPopupQueue: null, _seasonFlowPending: false, _autoPopups: null,
            _rewardScreen: null, _eventModals: { isIdle: () => true }, _isOpeningInProgress: () => false,
            _activeCanvasHostNames: () => [...names], _overlayChildren: () => [], _hostRebuildsOnRotate: () => false,
        });
        try { scene._installReloadGate(); } finally { manager.setOrientationReloadGate = original; }
        assert.isTrue(gate('landscape'), '大廳上只有確認窗：版面要轉');
        assert.isFalse(gate(), '重載會丟掉確認窗的回呼');
        names = ['LobbyHallHost', 'PrisonerPopupHost', 'ConfirmModal:x'];
        assert.isFalse(gate('landscape'), '底下的頁面不會重排');
    });
    return suite;
}

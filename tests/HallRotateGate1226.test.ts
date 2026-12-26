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
        assert.contains(scene, 'flowBusy: !this._eventModals.isIdle() || this._advancingSeason || this._seasonPopupQueue !== null,');
        assert.contains(scene, 'hallShown: this._ready,');
    });
    return suite;
}

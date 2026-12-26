// Reward card (daily supply and other reward screens) open on the lobby: an orientation change must wait for it to close.
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { isHallIdle, mayApplyHallOrientation } from '../assets/scripts/ui/core/ScreenOrientationTier';

export function createRewardScreenOrientationGateSuite(): TestSuite {
    const suite = new TestSuite('RewardScreenOrientationGate');
    suite.test('領獎畫面開著（掛在大廳節點，不在 Canvas 下）時，方向改變不套用、不重載', () => {
        // The lobby passes 'RewardScreen' in when the card is open; hall-idle names alone must not count it as idle
        assert.isFalse(isHallIdle(['LobbyHallHost', 'RewardScreen']));
        assert.isFalse(mayApplyHallOrientation(true, ['LobbyHallHost', 'RewardScreen'], 'landscape'));
        assert.isFalse(mayApplyHallOrientation(true, ['LobbyHallHost', 'RewardScreen'], 'portrait'));
    });
    suite.test('沒有領獎畫面時，大廳常駐節點仍可直接套用方向', () => {
        assert.isTrue(isHallIdle(['LobbyHallHost', 'Background']));
        assert.isTrue(mayApplyHallOrientation(true, ['LobbyHallHost', 'Background'], 'landscape'));
    });
    suite.test('場景接線：方向閘門讀取領獎畫面是否開著，並在它開著時把名稱放進閒置判斷', () => {
        const scene = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.contains(scene, "if (this._rewardScreen?.isOpen) names.push('RewardScreen');");
        assert.contains(scene, 'return to ? mayApplyHallOrientation(this._hallMountsDone, names, to,');
    });
    suite.test('場景接線：每日補給不在讀檔時結算，改在大廳就緒且開場結束後結算一次（新局會洗掉讀檔時的結算）', () => {
        const scene = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.notContains(scene, 'this._claimDailySubsidy();\n        this._showDailyNews();');
        assert.contains(scene, 'if (this._subsidySettled || !this._openingUiReady || this._isOpeningInProgress()) return;');
        assert.contains(scene, 'private _refreshPopupAvailability(): void {\n        this._claimDailySubsidy();');
    });
    return suite;
}

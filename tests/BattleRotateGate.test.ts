// @spec-source → 總 PM 派工 12/17：直屏進戰場前先提示轉橫
import { assert, TestSuite } from './TestRunner';
import { battleNeedsRotate, ROTATE_TEXT } from '../assets/scripts/ui/core/BattleRotateGate';

export function createBattleRotateGateSuite(): TestSuite {
    const suite = new TestSuite('BattleRotateGate');

    suite.test('直拿手機（390×844、1080×1920）要先轉橫；接近正方形的直向也算', () => {
        assert.isTrue(battleNeedsRotate({ width: 390, height: 844 }));
        assert.isTrue(battleNeedsRotate({ width: 1080, height: 1920 }));
        assert.isTrue(battleNeedsRotate({ width: 800, height: 801 }));
    });

    suite.test('橫拿、桌機視窗、正方形、尺寸不明都不擋', () => {
        assert.isFalse(battleNeedsRotate({ width: 844, height: 390 }));
        assert.isFalse(battleNeedsRotate({ width: 1920, height: 1080 }));
        assert.isFalse(battleNeedsRotate({ width: 800, height: 800 }));
        assert.isFalse(battleNeedsRotate({ width: 0, height: 0 }));
        assert.isFalse(battleNeedsRotate(null));
        assert.isFalse(battleNeedsRotate(undefined));
    });

    suite.test('提示文字：標題一句話、有說明與取消鈕', () => {
        assert.equals('請把手機轉成橫的', ROTATE_TEXT.title);
        assert.isTrue(ROTATE_TEXT.cancel.length > 0 && ROTATE_TEXT.body.length > 0);
        assert.equals('照樣進去', ROTATE_TEXT.proceed);
    });

    return suite;
}

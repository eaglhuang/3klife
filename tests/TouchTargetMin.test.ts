/**
 * TouchTargetMin — 觸控下限 44px 純邏輯測試（PROG-2-10474，虎符卡 812x375 觸控面積修正）
 */
import { TestSuite, assert } from './TestRunner';
import {
    TOUCH_TARGET_MIN_PX,
    designToScreenScale,
    enforceTouchMinDesign,
} from '../assets/scripts/ui/core/TouchTargetMin';

export function createTouchTargetMinSuite(): TestSuite {
    const suite = new TestSuite('TouchTargetMin (觸控下限 44px，虎符卡)');

    suite.test('下限常數為 44 CSS px', () => {
        assert.equals(44, TOUCH_TARGET_MIN_PX);
    });

    suite.test('812x375 以高為準（FIXED_HEIGHT）：倍率約 0.347，虎符卡高 111 會被撐到約 127 設計px', () => {
        const scale = designToScreenScale(812, 375, 1920, 1080, false);
        assert.equals(0.35, Number(scale.toFixed(2)));
        const h = enforceTouchMinDesign(111, scale);
        // 撐開後畫面高度 >= 44 CSS px
        assert.equals(true, h * scale >= TOUCH_TARGET_MIN_PX - 1e-9);
        assert.equals(true, Math.abs(h - 44 / scale) < 1e-9);
        // 寬度 224 也遠大於下限，不會被縮
        const w = enforceTouchMinDesign(224, scale);
        assert.equals(224, w);
    });

    suite.test('812x375 修正後卡寬 224 的畫面寬大於 44 CSS px（卡面不擠）', () => {
        const scale = designToScreenScale(812, 375, 1920, 1080, false);
        assert.equals(true, enforceTouchMinDesign(224, scale) * scale >= 44);
    });

    suite.test('1691x943 與 1920x1080 的卡片已大於下限，不放大（保留原排版）', () => {
        const s1 = designToScreenScale(1691, 943, 1920, 1080, false);
        assert.equals(111, enforceTouchMinDesign(111, s1));
        const s2 = designToScreenScale(1920, 1080, 1920, 1080, false);
        assert.equals(111, enforceTouchMinDesign(111, s2));
    });

    suite.test('倍率無效（視窗為 0）時原值回傳，不做下限', () => {
        assert.equals(0, designToScreenScale(0, 375, 1920, 1080, false));
        assert.equals(111, enforceTouchMinDesign(111, 0));
    });

    suite.test('FIXED_WIDTH 時以寬為準計算倍率', () => {
        const scale = designToScreenScale(400, 900, 1920, 1080, true);
        assert.equals(0.21, Number(scale.toFixed(2)));
        assert.equals(true, enforceTouchMinDesign(40, scale) * scale >= 44 - 1e-9);
    });

    return suite;
}

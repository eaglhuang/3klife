/**
 * FloatAnchorStack.test.ts — PROG-2-11066：同錨點傷害字 Y 錯開（n×24，3 格循環）與 SP 飄字樣式表。
 * 純數值測試；實際畫面是否錯開、SP 字是否壓到名牌需實跑截圖確認。
 */
import { assert, TestSuite } from './TestRunner';
import {
    FLOAT_ANCHOR_STACK_CYCLE,
    FLOAT_ANCHOR_STACK_STEP_PX,
    FLOAT_TEXT_STYLES,
    floatAnchorStackOffsetY,
} from '../assets/scripts/core/systems/FloatTextStyle';

export function createFloatAnchorStackSuite(): TestSuite {
    const suite = new TestSuite('FloatAnchorStack (同錨點 Y 錯開／SP 飄字樣式)');

    suite.test('同錨點第 0 格不偏移，第 1、2 格依 24px 往下', () => {
        assert.equals(0, floatAnchorStackOffsetY(0));
        assert.equals(-24, floatAnchorStackOffsetY(1));
        assert.equals(-48, floatAnchorStackOffsetY(2));
        assert.equals(FLOAT_ANCHOR_STACK_STEP_PX, 24);
    });

    suite.test('超過 3 格後循環回第 1 格，偏移不無限增長', () => {
        assert.equals(FLOAT_ANCHOR_STACK_CYCLE, 3);
        assert.equals(floatAnchorStackOffsetY(0), floatAnchorStackOffsetY(3));
        assert.equals(floatAnchorStackOffsetY(1), floatAnchorStackOffsetY(4));
        assert.equals(floatAnchorStackOffsetY(2), floatAnchorStackOffsetY(5));
        assert.equals(floatAnchorStackOffsetY(2), floatAnchorStackOffsetY(299 * 3 + 2));
    });

    suite.test('負數與小數索引安全：不會產生正值或 NaN', () => {
        for (const i of [-1, -2, -7, 0.5, 2.9]) {
            const y = floatAnchorStackOffsetY(i);
            assert.isTrue(Number.isFinite(y), `index ${i} 應為有限數`);
            assert.isTrue(y <= 0, `index ${i} 不應往上偏移`);
            assert.isTrue(y >= -2 * FLOAT_ANCHOR_STACK_STEP_PX, `index ${i} 偏移不超過兩格`);
        }
        assert.equals(-48, floatAnchorStackOffsetY(-1));
    });

    suite.test('sp_gain 樣式：字級、描邊與其他飄字一致（非寫死 24）', () => {
        const sp = FLOAT_TEXT_STYLES.sp_gain;
        assert.equals(30, sp.fontSize);
        assert.isTrue(sp.fontSize !== 24, 'SP 字不再寫死 24');
        assert.isTrue(sp.outlineWidth > 0, 'SP 字有描邊');
        assert.isTrue(sp.isBold, 'SP 字粗體');
        assert.equals(255, sp.color.r);
        assert.equals(230, sp.color.g);
        assert.equals(80, sp.color.b);
    });

    return suite;
}

/**
 * FloatReadableScale.test.ts — 手機橫式（812x375）戰鬥跳字依實際像素放大（PROG-2-10740）。
 * 1920x1080 倍率必須為 1；小螢幕放大後一般傷害實際字高 >= 14 px、爆擊 >= 18 px。
 */
import { TestSuite, assert } from './TestRunner';
import { readableScaleFor } from '../assets/scripts/ui/core/BattleReadableScale';
import { FLOAT_READABLE_TARGET, FLOAT_TEXT_STYLES } from '../assets/scripts/core/systems/FloatTextStyle';

export function createFloatReadableScaleSuite(): TestSuite {
const suite = new TestSuite('FloatReadableScale (PROG-2-10740)');

suite.test('1920x1080 (realPerDesign=1) 倍率為 1，畫面不變', () => {
    assert.equals(readableScaleFor(1, FLOAT_READABLE_TARGET), 1);
});

suite.test('812x375 (realPerDesign≈0.347) 倍率大於 1 且不超過 2', () => {
    const k = readableScaleFor(375 / 1080, FLOAT_READABLE_TARGET);
    assert.isTrue(k > 1 && k <= 2, `k=${k}`);
});

suite.test('812x375 下一般傷害實際字高 >= 14 px、爆擊 >= 18 px', () => {
    const rpd = 375 / 1080;
    const k = readableScaleFor(rpd, FLOAT_READABLE_TARGET);
    assert.isTrue(FLOAT_TEXT_STYLES.dmg_player.fontSize * rpd * k >= 14);
    assert.isTrue(FLOAT_TEXT_STYLES.dmg_crit.fontSize * rpd * k >= 18);
});

return suite;
}

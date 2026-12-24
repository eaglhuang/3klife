/**
 * GachaTenPortraitModel.test.ts — subtitle, plain (silver) batches and the two confirm cards.
 */
import { gachaTenSubtitle, isPlainBatch, leaveConfirm, rerollConfirm } from '../assets/scripts/core/systems/GachaTenPortraitModel';
import { TestSuite, assert } from './TestRunner';

export function createGachaTenPortraitModelSuite(): TestSuite {
    const suite = new TestSuite('GachaTenPortraitModel');

    suite.test('an R or N batch is silver and never says "top"', () => {
        for (const label of ['R', 'N', '']) assert.isTrue(isPlainBatch(label));
        for (const label of ['SR', 'SSR', 'UR']) assert.isFalse(isPlainBatch(label));
        assert.equals('十連全收結果', gachaTenSubtitle(undefined, 10, 'R'));
        assert.equals('十連全收結果・最高 SSR', gachaTenSubtitle((key) => key, 10, 'SSR'));
        assert.equals('召喚結果', gachaTenSubtitle(undefined, 1, 'N'));
    });

    suite.test('confirm cards name what is lost; the paid leave card has no reroll warning', () => {
        const reroll = rerollConfirm(undefined, 10, 'SSR', '趙雲');
        assert.equals('包含 SSR 趙雲，換掉後無法找回', reroll.warning);
        assert.equals('不重轉', reroll.no.button);
        assert.equals('重轉', reroll.yes.button);
        assert.equals('', leaveConfirm(undefined, 10, false).warning);
        assert.isTrue(leaveConfirm(undefined, 10, true).warning.length > 0);
    });

    return suite;
}

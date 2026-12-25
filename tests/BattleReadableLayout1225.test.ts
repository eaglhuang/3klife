/** BattleReadableLayout1225.test.ts — 手機詳細戰報字級、敗北「戰況」框高度 */
import { assert, TestSuite } from './TestRunner';
import { needDeployHintTop, phoneLogFit, phoneToastTop, PHONE_LOG_FONT_PX, PHONE_NOTICE_LINE } from '../assets/scripts/core/systems/BattlePhoneLayout';
import { raiseFont } from '../assets/scripts/shared/ReadableFontSize';
import { resultDetailGrowth, stackResultRow } from '../assets/scripts/ui/components/ResultFitSize';

export function createBattleReadableLayout1225Suite(): TestSuite {
    const suite = new TestSuite('BattleReadableLayout1225 (戰報字級與戰況框)');

    suite.test('戰報內文至少 14 手機 px，面板填滿區域且不超寬', () => {
        for (const [u, width, height] of [[2.77, 351, 380], [2.93, 400, 230], [2.88, 330, 360]]) {
            const fit = phoneLogFit(u, width, height, 280, 24);
            assert.isTrue(24 * fit.scale / u >= 14 && 24 * fit.scale / u <= PHONE_LOG_FONT_PX + 0.01);
            assert.isTrue(280 * fit.scale / u <= width + 0.01);
            assert.isTrue(fit.panelHeight * fit.scale / u <= height + 0.01 && fit.panelHeight * fit.scale / u > height - 2);
        }
    });

    suite.test('戰況放不下時長高到放得下，最多到畫面高度', () => {
        assert.equals(200, resultDetailGrowth(460, 260, 700, 4000));
        assert.equals(114, resultDetailGrowth(460, 260, 944, 1080));
        assert.equals(0, resultDetailGrowth(200, 260, 700, 4000));
        assert.isTrue(stackResultRow(280, 70));
        assert.isFalse(stackResultRow(140, 70));
    });

    suite.test('開場目標提示排在教學卡與「尚未部署」行下面', () => {
        const toast = { y: 100, h: 30 };
        assert.equals(100, phoneToastTop(toast, null));
        assert.isTrue(phoneToastTop(toast, 204) >= needDeployHintTop(toast, 204) + PHONE_NOTICE_LINE + 8);
    });

    suite.test('暫時尺寸放大的字，尺寸穩定後重套會縮回來', () => {
        const label = { fontSize: 32, lineHeight: 40 };
        const big = raiseFont(label, undefined, 52);
        assert.equals(52, label.fontSize);
        const mid = raiseFont(label, big, 39);
        assert.equals(39, label.fontSize);
        const back = raiseFont(label, mid, 20);
        assert.equals(32, label.fontSize);
        assert.equals(40, label.lineHeight);
        assert.equals(32, back.size);
    });

    return suite;
}

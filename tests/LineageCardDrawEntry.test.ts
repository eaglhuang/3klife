import { TestSuite, assert } from './TestRunner';
import {
    lineageCardDrawEntry,
    lineageCardDrawPlan,
    LINEAGE_CARD_DRAW_LABEL_KEY,
    LINEAGE_CARD_UNDECIDED_NOTICE_KEY,
} from '../assets/scripts/ui/components/lineage/LineageCardDrawEntry';

const translate = (key: string): string => `[${key}]`;

export function createLineageCardDrawEntrySuite(): TestSuite {
    const suite = new TestSuite('LineageCardDrawEntry (傳承頁抽傳承卡入口)');

    suite.test('沒有開啟函式時入口隱藏', () => {
        assert.isFalse(lineageCardDrawEntry(undefined, translate).visible);
    });

    suite.test('有開啟函式時入口顯示，文字走 i18n 鍵', () => {
        const entry = lineageCardDrawEntry(() => undefined, translate);
        assert.isTrue(entry.visible);
        assert.equals(`[${LINEAGE_CARD_DRAW_LABEL_KEY}]`, entry.label);
    });

    suite.test('旗標關掉時入口隱藏，即使有開啟函式', () => {
        assert.isFalse(lineageCardDrawEntry(() => undefined, translate, false).visible);
    });

    suite.test('按下：開共用轉蛋、顯示池未定提示、不扣費', () => {
        const plan = lineageCardDrawPlan(true);
        assert.isTrue(plan.openSharedGacha);
        assert.equals(LINEAGE_CARD_UNDECIDED_NOTICE_KEY, plan.noticeKey);
        assert.equals(0, plan.spendAmount);
    });

    suite.test('旗標關掉：什麼都不做', () => {
        const plan = lineageCardDrawPlan(false);
        assert.isFalse(plan.openSharedGacha);
        assert.isTrue(plan.noticeKey === null);
        assert.equals(0, plan.spendAmount);
    });

    return suite;
}

import { TestSuite, assert } from './TestRunner';
import { lineageCardDrawEntry, LINEAGE_CARD_DRAW_LABEL_KEY } from '../assets/scripts/ui/components/lineage/LineageCardDrawEntry';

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

    return suite;
}

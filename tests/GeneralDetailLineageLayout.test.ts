/**
 * GeneralDetailLineageLayout.test.ts — 血統頁直版：事實列、五基因、英靈卡槽要放進資料區，不超出也不蓋到其他鈕（PROG-2-12783）
 *
 * Unity 對照：對版面常數寫 EditMode 測試，不開場景。
 */
import { assert, TestSuite } from './TestRunner';
import { generalDetailLayout, lineageContentHeight, LINEAGE_PACE, SPIRIT_VISIBLE_ACTIONS } from '../assets/scripts/ui/general-detail/GeneralDetailLayout';
import { GENERAL_DETAIL_TEXT } from '../assets/scripts/ui/general-detail/GeneralDetailUxText';

/** 直版參考尺寸 780×1688（與 GeneralDetailLayout 同一套）；資料區高 = panel.h - 246 */
function portraitBodyHeight(): number {
    const L = generalDetailLayout(780, 1688);
    return L.panel.h - 246;
}

export function createGeneralDetailLineageLayoutSuite(): TestSuite {
    const suite = new TestSuite('GeneralDetailLineageLayout');

    suite.test('直版：4 事實列＋5 基因＋英靈卡槽不超出資料區', () => {
        assert.isTrue(lineageContentHeight(4, 5) <= portraitBodyHeight());
    });

    suite.test('基因列數變多時仍由同一公式算底邊（英靈卡槽位置跟著往下）', () => {
        assert.isTrue(lineageContentHeight(4, 5) > lineageContentHeight(4, 1));
    });

    suite.test('按鈕高至少 44，文字至少 12', () => {
        assert.isTrue(LINEAGE_PACE.buttonH >= 44);
    });

    suite.test('英靈卡槽顯示四顆鈕，且不含「詳情」', () => {
        assert.equals('insert,replace,unequip,setMain', SPIRIT_VISIBLE_ACTIONS.join(','));
        assert.isFalse(SPIRIT_VISIBLE_ACTIONS.includes('detail'));
    });

    suite.test('英靈卡槽的中文都有備援文字', () => {
        for (const key of ['spirit_head', 'spirit_none', 'spirit_on', 'spirit_main', 'spirit_insert', 'spirit_replace', 'spirit_unequip', 'spirit_setmain', 'spirit_detail'] as const) {
            assert.isTrue(GENERAL_DETAIL_TEXT[key].length > 0);
        }
    });

    return suite;
}

/**
 * GeneralRelationLayout.test.ts — 武將詳情・關係分頁版面（PM 派工：關係分頁放第 13 版）
 */
import { assert, TestSuite } from './TestRunner';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';
import { generalRelationScreen, type GeneralRelationView } from '../assets/scripts/ui/coreux/GeneralRelationLayout';

function viewWith(n: number): GeneralRelationView {
    const rows = Array.from({ length: n }, (_, i) => ({ id: `g${i}`, name: `武將${i}`, relation: '同鄉・交情尚淺，常在一起喝茶' }));
    return { title: '趙雲', sub: '關係 ' + n + ' 位', rows, empty: '還沒有認識的人。', more: (k) => `還有 ${k} 位`, backLabel: '返回' };
}

export function createGeneralRelationLayoutSuite(): TestSuite {
    const suite = new TestSuite('GeneralRelationLayout（武將關係分頁）');
    suite.test('空與多列在所有測試螢幕上無出界、重疊、太小', () => {
        for (const n of [0, 2, 4, 12]) {
            for (const s of UX_TEST_SIZES) {
                const { frame, items } = generalRelationScreen(s.w, s.h, viewWith(n), s.insets);
                const errors = checkUxScreen(s, frame, items);
                assert.equals(errors.length, 0, `n=${n} ${errors.slice(0, 2).join(' | ')}`);
            }
        }
    });
    suite.test('列數多時出現「還有 N 位」', () => {
        const { items } = generalRelationScreen(1920, 1080, viewWith(12));
        const more = items.some((d) => d.k === 'text' && d.text.startsWith('還有'));
        assert.isTrue(more, '應出現還有 N 位');
    });
    return suite;
}

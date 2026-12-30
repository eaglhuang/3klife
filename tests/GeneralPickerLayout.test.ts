/**
 * GeneralPickerLayout.test.ts — 下方選人列：橫直排版不重疊、只開看得到的格子（PROG-2-12384）
 *
 * Unity 對照：RecyclingListView 可見範圍與 RectTransform 重疊檢查。
 */
import { assert, TestSuite } from './TestRunner';
import {
    PickerRect, pickerButtonRects, pickerContentWidth, pickerLayout, pickerPoolSize, pickerRevealOffset, pickerVisibleRange,
} from '../assets/scripts/ui/core/GeneralPickerLayout';

const SCREENS: [string, number, number][] = [
    ['橫 1920×886', 1920, 886], ['橫 16:9', 1920, 1080], ['橫 4:3', 1440, 1080], ['橫 21:9', 2520, 1080],
    ['直 390×844', 390, 844], ['直 360×640', 360, 640], ['直平板', 768, 1024],
];

const overlap = (a: PickerRect, b: PickerRect): boolean =>
    a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;

export function createGeneralPickerLayoutSuite(): TestSuite {
    const suite = new TestSuite('GeneralPickerLayout（下方選人列 PROG-2-12384）');

    suite.test('各種螢幕：不出界、不重疊、上面留得出空白', () => {
        for (const [name, w, h] of SCREENS) {
            const L = pickerLayout(w, h);
            assert.isTrue(L.h * L.scale < h, `${name} 選人列比畫面高`);
            const rects = [L.title, L.now, L.compare, L.avatar, L.bubble, L.buttons, L.list];
            rects.forEach((a, i) => {
                assert.isTrue(a.w > 0 && a.x >= 0 && a.x + a.w <= L.w + 0.01 && a.y + a.h <= L.h, `${name} 第 ${i} 塊出界`);
                rects.slice(i + 1).forEach((b, j) => assert.isTrue(!overlap(a, b), `${name} 第 ${i} 塊與第 ${i + 1 + j} 塊重疊`));
            });
            assert.isTrue(L.bubble.w >= 400, `${name} 對話框太窄`);
        }
    });

    suite.test('按鈕：一顆與兩顆時第一顆位置相同，三顆不超出', () => {
        const area = { x: 10, y: 20, w: 300, h: 210 };
        const one = pickerButtonRects(area, 14, 1);
        const two = pickerButtonRects(area, 14, 2);
        const three = pickerButtonRects(area, 14, 3);
        assert.equals(JSON.stringify(one[0]), JSON.stringify(two[0]));
        assert.isTrue(Math.abs(three[2].y + three[2].h - 230) < 0.01);
    });

    suite.test('捲到哪裡都只用固定格數，畫面內的人都有格子', () => {
        for (const [name, w, h] of SCREENS) {
            const L = pickerLayout(w, h);
            const count = 274;
            const pool = pickerPoolSize(L, count);
            assert.isTrue(pool <= 17, `${name} 用了 ${pool} 格`);
            const max = pickerContentWidth(L, count) - L.list.w;
            for (let offset = 0; offset <= max; offset += 37) {
                const { first, last } = pickerVisibleRange(L, count, offset);
                assert.isTrue(last - first + 1 <= pool, `${name} ${offset} 超過格數`);
                for (let i = 0; i < count; i++) {
                    const x = L.listPad + i * L.cell.pitch - offset;
                    const seen = x + L.cell.w > 0 && x < L.list.w;
                    if (seen) assert.isTrue(i >= first && i <= last, `${name} 第 ${i} 位看得到卻沒格子`);
                }
            }
        }
    });

    suite.test('沒有人、只有一位也不會壞', () => {
        const L = pickerLayout(1920, 886);
        assert.equals(0, pickerPoolSize(L, 0));
        assert.equals(-1, pickerVisibleRange(L, 0, 0).last);
        assert.equals(L.list.w, pickerContentWidth(L, 1));
        assert.equals(0, pickerRevealOffset(L, 1, 0, 0));
    });

    suite.test('選到看不見的人會捲過去，看得見就不動', () => {
        const L = pickerLayout(1920, 886);
        assert.equals(0, pickerRevealOffset(L, 40, 0, 3));
        const right = pickerRevealOffset(L, 40, 0, 30);
        assert.isTrue(L.listPad + 30 * L.cell.pitch + L.cell.w - right <= L.list.w);
        assert.equals(5 * L.cell.pitch, pickerRevealOffset(L, 40, right, 5));
    });

    return suite;
}

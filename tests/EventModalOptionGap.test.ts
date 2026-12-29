/**
 * EventModalOptionGap.test.ts — 選項卡裡「花費」與「說明」要靠攏：兩者之間只留一小段距離，說明不能落到按鈕底部。
 * 純版面測試（EventModalLayout 無 cc 依賴）。橫屏 1280×720 走 WIDE，直屏走 TALL。
 */
import { assert, TestSuite } from './TestRunner';

const { eventModalLayout, OPTION_BENEFIT_VALIGN } = require('../assets/scripts/ui/core/EventModalLayout');

const MAX_GAP = 8;

function gapOf(hostW: number, hostH: number): { gap: number; benefitBottom: number; buttonBottom: number } {
    const layout = eventModalLayout(hostW, hostH, 1);
    const btn = layout.buttons[0];
    const costBottom = layout.cost.y - layout.cost.h / 2;
    const benefitTop = layout.benefit.y + layout.benefit.h / 2;
    return {
        gap: costBottom - benefitTop,
        benefitBottom: layout.benefit.y - layout.benefit.h / 2,
        buttonBottom: -btn.h / 2,
    };
}

export function createEventModalOptionGapSuite(): TestSuite {
    const suite = new TestSuite('EventModalOptionGap');

    suite.test('橫屏 1280×720（WIDE）：花費框與說明框之間距離 0 到 8', () => {
        const g = gapOf(1280, 720);
        assert.equals(true, g.gap >= 0 && g.gap <= MAX_GAP, `gap=${g.gap}`);
    });

    suite.test('直屏 390×844（TALL）：花費框與說明框之間距離 0 到 8', () => {
        const g = gapOf(390, 844);
        assert.equals(true, g.gap >= 0 && g.gap <= MAX_GAP, `gap=${g.gap}`);
    });

    suite.test('說明文字貼齊花費下方（頂端對齊），不在高框中間漂浮', () => {
        assert.equals('top', OPTION_BENEFIT_VALIGN);
    });

    suite.test('說明收在按鈕之內（不落到按鈕底部外）', () => {
        for (const [w, h] of [[1280, 720], [390, 844]] as const) {
            const g = gapOf(w, h);
            assert.equals(true, g.benefitBottom >= g.buttonBottom, `${w}x${h} benefitBottom=${g.benefitBottom}`);
        }
    });

    return suite;
}

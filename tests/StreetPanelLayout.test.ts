/**
 * StreetPanelLayout.test.ts — 需求面板、人際選單版面計算：直式窄機／一般手機直式／橫式
 * 斷言：都在畫面內、不被底欄切掉、元素不重疊、字級 ≥ 12 CSS px、觸控鈕 ≥ 44 CSS px。
 */
import { TestSuite, assert } from './TestRunner';
import {
    MIN_FONT_CSS, MIN_TOUCH_CSS, computeNeedPanelLayout, computePairMenuLayout, placePanelBelowOrAbove,
} from '../assets/scripts/ui/life/StreetPanelLayout';
import type { LayoutRect } from '../assets/scripts/ui/life/StreetPanelLayout';

interface Size { name: string; w: number; h: number; cssShort: number }

/** 設計單位尺寸與其 CSS 短邊：窄機 360x640（1 單位＝1 CSS px）、一般手機直式 1080x1920（短邊 390 CSS）、橫式 1920x1080 */
const SIZES: Size[] = [
    { name: '直式窄機 360x640', w: 360, h: 640, cssShort: 360 },
    { name: '一般手機直式 1080x1920', w: 1080, h: 1920, cssShort: 390 },
    { name: '橫式 1920x1080', w: 1920, h: 1080, cssShort: 390 },
];

function overlap(a: LayoutRect, b: LayoutRect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
function inside(r: LayoutRect, w: number, h: number): boolean {
    return r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h;
}

export function createStreetPanelLayoutSuite(): TestSuite {
    const suite = new TestSuite('StreetPanelLayout (需求面板＋人際選單版面)');

    for (const s of SIZES) {
        suite.test(`需求面板 ${s.name}：在畫面內、格內元素不重疊、字級夠大`, () => {
            const reserve = Math.round(s.h * 0.2);
            const L = computeNeedPanelLayout(s.w, s.h, { cssShort: s.cssShort, bottomReserve: reserve });
            assert.isTrue(L.panelW <= s.w, 'panelW 不超出畫面寬');
            assert.isTrue(L.panelH <= s.h - reserve, 'panelH 放得進底欄上方');
            assert.equals(4, L.cells.length);
            const cssPerUnit = s.cssShort / Math.min(s.w, s.h);
            assert.isTrue(L.fontSize * cssPerUnit >= MIN_FONT_CSS, `字級 ${L.fontSize * cssPerUnit} CSS px >= 12`);
            for (const c of L.cells) {
                for (const r of [c.cell, c.icon, c.bar, c.value, c.mark]) assert.isTrue(inside(r, L.panelW, L.panelH), '元素在面板內');
                assert.isTrue(c.bar.w > 0 && c.value.w > 0, '長條與數字有寬度');
                assert.isFalse(overlap(c.icon, c.bar), '圖示與長條不重疊');
                assert.isFalse(overlap(c.bar, c.value), '長條與數字不重疊');
                assert.isFalse(overlap(c.value, c.mark), '數字與低值記號不重疊');
                assert.isFalse(overlap(c.bar, c.mark), '長條與低值記號不重疊');
                for (const r of [c.icon, c.bar, c.value, c.mark]) assert.isTrue(inside(r, c.cell.x + c.cell.w, c.cell.y + c.cell.h) && r.x >= c.cell.x, '元素在格內');
            }
            for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.isFalse(overlap(L.cells[i].cell, L.cells[j].cell), '格與格不重疊');
        });

        suite.test(`需求面板放置 ${s.name}：不超出畫面、不壓底欄、不壓彈窗`, () => {
            const reserve = Math.round(s.h * 0.2);
            const L = computeNeedPanelLayout(s.w, s.h, { cssShort: s.cssShort, bottomReserve: reserve });
            const popupHalf = 160;
            const y = placePanelBelowOrAbove(0, popupHalf, L.panelH, s.h, reserve, 4);
            assert.isTrue(y - L.panelH / 2 >= -s.h / 2 + reserve - 0.001, '不壓底欄');
            assert.isTrue(y + L.panelH / 2 <= s.h / 2 + 0.001, '不超出畫面頂');
            const top = y + L.panelH / 2;
            const bottom = y - L.panelH / 2;
            assert.isTrue(bottom >= popupHalf || top <= -popupHalf, '不壓住彈窗（彈窗半高 160）');
        });

        suite.test(`人際選單 ${s.name}：2 個與 4 個選項都在範圍內、不重疊、觸控鈕 ≥ 44 CSS px`, () => {
            const reserve = Math.round(s.h * 0.2);
            for (const n of [2, 4]) {
                const L = computePairMenuLayout(s.w, s.h, n, { cssShort: s.cssShort, bottomReserve: reserve });
                const cssPerUnit = s.cssShort / Math.min(s.w, s.h);
                assert.isTrue(L.panelW <= s.w, 'panelW 不超出畫面寬');
                assert.isTrue(L.centerY - L.panelH / 2 >= -s.h / 2 + reserve - 0.001, '不壓底欄');
                assert.isTrue(L.centerY + L.panelH / 2 <= s.h / 2 + 0.001, '不超出畫面頂');
                assert.isTrue(L.fontSize * cssPerUnit >= MIN_FONT_CSS, '字級 >= 12 CSS px');
                const rects = [L.relation, L.title, L.close, ...L.buttons];
                assert.equals(n, L.buttons.length);
                for (const r of rects) assert.isTrue(inside(r, L.panelW, L.panelH), '元素在面板內');
                for (const r of [L.close, ...L.buttons]) {
                    assert.isTrue(r.w * cssPerUnit >= MIN_TOUCH_CSS - 0.001 && r.h * cssPerUnit >= MIN_TOUCH_CSS - 0.001, `觸控鈕 ${r.w * cssPerUnit} CSS px >= 44`);
                }
                for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) assert.isFalse(overlap(rects[i], rects[j]), `元素 ${i}/${j} 不重疊`);
            }
        });
    }

    suite.test('窄機需求面板 2 欄；長條夠寬才放名稱', () => {
        const L = computeNeedPanelLayout(360, 640, { cssShort: 360 });
        assert.equals(2, L.cols);
        assert.equals(L.cells[0].bar.w >= L.fontSize * 4.5, L.showName);
    });

    suite.test('放不下彈窗下方時翻到上方', () => {
        const y = placePanelBelowOrAbove(0, 160, 100, 640, 128, 4);
        assert.isTrue(y > 0, '翻到上方');
    });

    return suite;
}

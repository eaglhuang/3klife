/**
 * StreetPanelLayout.test.ts — 需求面板、人際選單版面計算
 * 尺寸：直式窄機 360x640、一般手機直式 1080x1920、橫式 1920x1080、橫式小機 812x375。
 * 斷言：都在畫面內、不蓋到底欄、不蓋到彈窗、字級 ≥ 12 CSS px、觸控鈕 ≥ 44 CSS px、元素不重疊。
 */
import { TestSuite, assert } from './TestRunner';
import {
    MIN_FONT_CSS, MIN_TOUCH_CSS, computeNeedPanelLayout, computePairMenuLayout, placeNeedPanel,
} from '../assets/scripts/ui/life/StreetPanelLayout';
import type { LayoutRect, PopupBox } from '../assets/scripts/ui/life/StreetPanelLayout';

interface Size { name: string; w: number; h: number; cssShort: number }

/** cssShort＝該尺寸對應的手機 CSS 短邊（用來換算字級與觸控鈕） */
const SIZES: Size[] = [
    { name: '直式窄機 360x640', w: 360, h: 640, cssShort: 360 },
    { name: '一般手機直式 1080x1920', w: 1080, h: 1920, cssShort: 390 },
    { name: '橫式 1920x1080', w: 1920, h: 1080, cssShort: 390 },
    { name: '橫式小機 812x375', w: 812, h: 375, cssShort: 375 },
];

/** 彈窗：560x320，中心在畫面中心 */
const POPUP: PopupBox = { cx: 0, cy: 0, hw: 280, hh: 160 };
const POPUP_W = 560;

function overlap(a: LayoutRect, b: LayoutRect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
function inside(r: LayoutRect, w: number, h: number): boolean {
    return r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h;
}
/** 以畫面中心為原點的面板中心座標 → 左下角原點的矩形（畫面座標） */
function toScreenRect(cx: number, cy: number, w: number, h: number, viewW: number, viewH: number): LayoutRect {
    return { x: cx - w / 2 + viewW / 2, y: cy - h / 2 + viewH / 2, w, h };
}
function popupRect(viewW: number, viewH: number): LayoutRect {
    return toScreenRect(POPUP.cx, POPUP.cy, POPUP_W, POPUP.hh * 2, viewW, viewH);
}

export function createStreetPanelLayoutSuite(): TestSuite {
    const suite = new TestSuite('StreetPanelLayout (需求面板＋人際選單版面)');

    for (const s of SIZES) {
        const reserve = Math.round(s.h * 0.2);
        const cssPerUnit = s.cssShort / Math.min(s.w, s.h);

        suite.test(`需求面板 ${s.name}：版面元素在面板內、不重疊、字級夠大`, () => {
            const L = computeNeedPanelLayout(s.w, s.h, { cssShort: s.cssShort, bottomReserve: reserve, maxW: POPUP_W });
            assert.isTrue(L.panelW <= POPUP_W, '面板寬不超過彈窗寬');
            assert.equals(4, L.cells.length);
            assert.isTrue(L.fontSize * cssPerUnit >= MIN_FONT_CSS, `字級 ${L.fontSize * cssPerUnit} CSS px >= 12`);
            for (const c of L.cells) {
                for (const r of [c.cell, c.icon, c.bar, c.value, c.mark]) assert.isTrue(inside(r, L.panelW, L.panelH), '元素在面板內');
                assert.isFalse(overlap(c.icon, c.bar), '圖示與長條不重疊');
                assert.isFalse(overlap(c.bar, c.value), '長條與數字不重疊');
                assert.isFalse(overlap(c.value, c.mark), '數字與低值記號不重疊');
                assert.isFalse(overlap(c.bar, c.mark), '長條與低值記號不重疊');
            }
            for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.isFalse(overlap(L.cells[i].cell, L.cells[j].cell), '格與格不重疊');
        });

        suite.test(`需求面板放置 ${s.name}：不蓋彈窗、不出畫面、不蓋底欄（或放不下就隱藏）`, () => {
            const P = placeNeedPanel(s.w, s.h, POPUP, { bottomReserve: reserve, gap: 4, maxW: POPUP_W, cssShort: s.cssShort });
            if (P === null) return; // 放不下：隱藏面板，不硬塞
            const r = toScreenRect(P.x, P.y, P.layout.panelW, P.layout.panelH, s.w, s.h);
            assert.isTrue(inside(r, s.w, s.h), '在畫面內');
            assert.isTrue(r.y >= reserve - 0.001, '不蓋底欄（底緣 ≥ 底欄高）');
            assert.isFalse(overlap(r, popupRect(s.w, s.h)), '不蓋到彈窗');
        });

        suite.test(`人際選單 ${s.name}：2 個與 4 個選項都在範圍內、不重疊、觸控鈕 ≥ 44 CSS px`, () => {
            for (const n of [2, 4]) {
                const L = computePairMenuLayout(s.w, s.h, n, { cssShort: s.cssShort, bottomReserve: reserve });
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

    suite.test('1080x1920：需求面板放彈窗下方、與彈窗同寬（560）', () => {
        const P = placeNeedPanel(1080, 1920, POPUP, { bottomReserve: 384, gap: 12, maxW: POPUP_W, cssShort: 390 });
        assert.isTrue(P !== null, '放得下');
        if (!P) return;
        assert.equals('below', P.side);
        assert.equals(POPUP_W, P.layout.panelW);
    });

    suite.test('360x640：彈窗下方放不下 → 翻到上方', () => {
        const P = placeNeedPanel(360, 640, POPUP, { bottomReserve: 128, gap: 4, maxW: POPUP_W, cssShort: 360 });
        assert.isTrue(P !== null, '放得下');
        if (!P) return;
        assert.equals('above', P.side);
        assert.isTrue(P.y > 0, '在彈窗上方');
    });

    suite.test('1920x1080：上下放不下 → 放到彈窗左側（或右側）', () => {
        const P = placeNeedPanel(1920, 1080, POPUP, { bottomReserve: 216, gap: 12, maxW: POPUP_W, cssShort: 390 });
        assert.isTrue(P !== null, '放得下');
        if (!P) return;
        assert.isTrue(P.side === 'left' || P.side === 'right', `側邊（實際 ${P.side}）`);
    });

    suite.test('812x375：上下左右都放不下 → 隱藏面板（回傳 null），不硬塞蓋住彈窗', () => {
        const P = placeNeedPanel(812, 375, POPUP, { bottomReserve: 75, gap: 5, maxW: POPUP_W, cssShort: 375 });
        assert.isTrue(P === null, '沒有不蓋彈窗的位置');
    });

    suite.test('彈窗很矮（只擋住中間）時仍優先下方', () => {
        const P = placeNeedPanel(1080, 1920, { cx: 0, cy: 0, hw: 280, hh: 40 }, { bottomReserve: 384, gap: 12, maxW: POPUP_W, cssShort: 390 });
        assert.isTrue(P !== null && P.side === 'below', '下方');
    });

    return suite;
}

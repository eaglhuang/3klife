/**
 * LifeFindPageLayout1223.test.ts — 找人整頁版面（純函式）：390x844 直式等尺寸下，
 * 側欄、卡片、按鈕不超出畫面、不互相重疊；地圖不被卡片蓋住；按鈕字高 ≥ 按鈕高三成。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { BUTTON_FONT_MIN_RATIO, buttonFontSize } from '../assets/scripts/ui/life/LifeButtonFont';
import {
    findCardButtonRect, findCardRect, findMapRect, findSideButtonH, findSideRect, findViewRect, type FindRect,
} from '../assets/scripts/ui/life/LifeFindPageLayout';
import { streetTopBarH } from '../assets/scripts/ui/life/LifePortraitLayout';
import { rectsOverlap } from '../assets/scripts/ui/life/LifeFindButtonLayout';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const SIZES: Array<{ name: string; w: number; h: number }> = [
    { name: '直式 390x844', w: 390, h: 844 },
    { name: '直式 1080x1920', w: 1080, h: 1920 },
    { name: '橫式 1920x1080', w: 1920, h: 1080 },
    { name: '橫式 844x390', w: 844, h: 390 },
];

function inside(r: FindRect, w: number, h: number): boolean {
    return r.x >= -w / 2 - 1e-9 && r.y >= -h / 2 - 1e-9 && r.x + r.w <= w / 2 + 1e-9 && r.y + r.h <= h / 2 + 1e-9;
}

function insideRect(inner: FindRect, outer: FindRect): boolean {
    return inner.x >= outer.x - 1e-9 && inner.y >= outer.y - 1e-9
        && inner.x + inner.w <= outer.x + outer.w + 1e-9 && inner.y + inner.h <= outer.y + outer.h + 1e-9;
}

/** 依畫面尺寸算出整頁的主要矩形（與 LifeFindPage.renderMap 同順序） */
function pageRects(w: number, h: number): { top: number; gap: number; side: FindRect; view: FindRect; card: FindRect; map: FindRect; btn: FindRect; sideBtnH: number } {
    const top = h / 2 - streetTopBarH(w, h);
    const gap = Math.min(w, h) * 0.02;
    const side = findSideRect(w, h, top);
    const view = findViewRect(w, h, top, side);
    const card = findCardRect(view, w, h, gap);
    const map = findMapRect(view, card, gap, h > w);
    const btn = findCardButtonRect(card, gap);
    return { top, gap, side, view, card, map, btn, sideBtnH: findSideButtonH(w, h, side) };
}

export function createLifeFindPageLayout1223Suite(): TestSuite {
    const suite = new TestSuite('LifeFindPageLayout1223 (找人頁直式版面)');

    suite.test('390x844 直式：側欄在底部一條（高 20%）、地圖範圍在頂列下方，兩者都在畫面內且不重疊', () => {
        const r = pageRects(390, 844);
        assert.isTrue(inside(r.side, 390, 844), '側欄超出畫面');
        assert.isTrue(inside(r.view, 390, 844), '範圍超出畫面');
        assert.isFalse(rectsOverlap(r.side, r.view), '側欄與範圍重疊');
        assert.isTrue(Math.abs(r.view.y + r.view.h - r.top) < 1e-9, '範圍上緣沒貼齊頂列下緣');
    });

    suite.test('直式：卡片在畫面內、在範圍內，不與側欄重疊', () => {
        SIZES.filter((s) => s.h > s.w).forEach((s) => {
            const r = pageRects(s.w, s.h);
            assert.isTrue(inside(r.card, s.w, s.h), `${s.name} 卡片超出畫面`);
            assert.isTrue(insideRect(r.card, r.view), `${s.name} 卡片超出範圍`);
            assert.isFalse(rectsOverlap(r.card, r.side), `${s.name} 卡片與側欄重疊`);
        });
    });

    suite.test('直式：地圖範圍不被卡片蓋住（卡片在地圖下方，留一格 gap）', () => {
        SIZES.filter((s) => s.h > s.w).forEach((s) => {
            const r = pageRects(s.w, s.h);
            assert.isFalse(rectsOverlap(r.map, r.card), `${s.name} 地圖與卡片重疊`);
            assert.isTrue(r.map.h > r.view.h * 0.5, `${s.name} 地圖範圍太小`);
            assert.isTrue(insideRect(r.map, r.view), `${s.name} 地圖超出範圍`);
        });
    });

    suite.test('橫式：地圖範圍與舊版相同（不扣卡片）', () => {
        const r = pageRects(1920, 1080);
        assert.equals(r.view.y, r.map.y);
        assert.equals(r.view.h, r.map.h);
        assert.equals(r.view.w, r.map.w);
    });

    suite.test('卡片上的「去過去／去茶館」鈕：在卡片內、不超出畫面，字高 ≥ 按鈕高三成', () => {
        SIZES.forEach((s) => {
            const r = pageRects(s.w, s.h);
            assert.isTrue(insideRect(r.btn, r.card), `${s.name} 卡片鈕超出卡片`);
            assert.isTrue(inside(r.btn, s.w, s.h), `${s.name} 卡片鈕超出畫面`);
            const fs = buttonFontSize(r.btn.h, Math.min(s.w, s.h) * 0.031);
            assert.isTrue(fs >= r.btn.h * BUTTON_FONT_MIN_RATIO, `${s.name} 卡片鈕字 ${fs} 不到三成（高 ${r.btn.h}）`);
        });
    });

    suite.test('390x844 直式：側欄「看全部的人」鈕在側欄內，字高 ≥ 按鈕高三成', () => {
        const r = pageRects(390, 844);
        const allBtn: FindRect = { x: r.side.x + r.gap, y: r.side.y + r.gap, w: r.side.w - r.gap * 2, h: r.sideBtnH };
        assert.isTrue(insideRect(allBtn, r.side), '看全部鈕超出側欄');
        const fs = buttonFontSize(allBtn.h, Math.min(390, 844) * 0.031);
        assert.isTrue(fs >= allBtn.h * BUTTON_FONT_MIN_RATIO, `看全部鈕字 ${fs} 不到三成（高 ${allBtn.h}）`);
    });

    suite.test('回歸：舊版 Math.round 會讓 390x844 的卡片鈕字（19）低於三成（高 64.1，需 19.2）；新規則取 20', () => {
        const r = pageRects(390, 844);
        assert.isTrue(r.btn.h * BUTTON_FONT_MIN_RATIO > 19, '卡片鈕高沒有超過 19 / 0.3 的門檻');
        assert.equals(20, buttonFontSize(r.btn.h, Math.min(390, 844) * 0.031));
    });

    suite.test('接線守衛：LifePageBase.button 改用 buttonFontSize；LifeFindPage 用新版面函式', () => {
        const base = read('assets/scripts/ui/life/cocos/LifePageBase.ts');
        assert.contains(base, "buttonFontSize(h, this.minFont())");
        assert.notContains(base, 'Math.round(Math.max(h * 0.3');
        const page = read('assets/scripts/ui/life/cocos/LifeFindPage.ts');
        assert.contains(page, 'findMapRect(view, cardR, gap, portrait)');
        assert.contains(page, 'findCardButtonRect(cardR, gap)');
        assert.contains(page, 'findSideRect(w, h, top)');
        assert.notContains(page, 'cw * 0.3');
    });

    return suite;
}

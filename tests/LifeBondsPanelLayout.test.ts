/**
 * LifeBondsPanelLayout.test.ts — 知己／結親小面板版面（PROG-2-12623）：不超出、不重疊、鈕高 ≥44 CSS、字 ≥12 CSS
 */
import { computeBondsPanelLayout, bondsLayoutMeetsMinimums, type BondsRect, type BondsPanelLayout } from '../assets/scripts/ui/life/LifeBondsPanelLayout';
import { TestSuite, assert } from './TestRunner';

const SIZES: ReadonlyArray<readonly [number, number]> = [
    [1080, 1920],
    [360, 640],
    [1920, 1080],
    [812, 375],
];

/** r 以面板左下為原點，須完全落在 0..panelW／0..panelH 之內 */
function inside(r: BondsRect, L: BondsPanelLayout): boolean {
    const eps = 0.01;
    return r.x >= -eps && r.y >= -eps && r.x + r.w <= L.panelW + eps && r.y + r.h <= L.panelH + eps;
}

function overlap(a: BondsRect, b: BondsRect): boolean {
    return a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
}

function allRects(L: BondsPanelLayout): BondsRect[] {
    return [L.title, L.pair, L.hint, ...L.buttons, L.close];
}

export function createLifeBondsPanelLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeBondsPanelLayout 知己結親面板版面');

    suite.test('四種螢幕：面板不超出畫面、元件不超出面板、元件彼此不重疊', () => {
        for (const [w, h] of SIZES) {
            for (const n of [1, 2]) {
                const L = computeBondsPanelLayout(w, h, n);
                assert.equals(true, L.fitsView, `${w}x${h} n=${n} fitsView`);
                assert.equals(true, L.panelW <= w && L.panelH <= h, `${w}x${h} 面板不超出`);
                const rects = allRects(L);
                rects.forEach((r, i) => assert.equals(true, inside(r, L), `${w}x${h} 元件${i}在面板內`));
                for (let i = 0; i < rects.length; i++) {
                    for (let j = i + 1; j < rects.length; j++) {
                        assert.equals(false, overlap(rects[i], rects[j]), `${w}x${h} n=${n} 元件${i}與${j}不重疊`);
                    }
                }
            }
        }
    });

    suite.test('四種螢幕：觸控鈕高 ≥ 44 CSS px，字 ≥ 12 CSS px（標題 ≥ 16）', () => {
        for (const [w, h] of SIZES) {
            const L = computeBondsPanelLayout(w, h, 2);
            assert.equals(true, L.buttons.every((b) => b.h / L.u >= 44 - 0.01), `${w}x${h} 按鈕 ≥44`);
            assert.equals(true, L.close.h / L.u >= 44 - 0.01, `${w}x${h} 關閉鈕 ≥44`);
            assert.equals(true, L.pairFont / L.u >= 12 && L.hintFont / L.u >= 12, `${w}x${h} 內文字 ≥12`);
            assert.equals(true, L.btnFont / L.u >= 12 && L.closeFont / L.u >= 12, `${w}x${h} 鈕字 ≥12`);
            assert.equals(true, L.titleFont / L.u >= 16, `${w}x${h} 標題 ≥16`);
            assert.equals(true, bondsLayoutMeetsMinimums(L), `${w}x${h} 最低規格`);
        }
    });

    suite.test('留白縮放：高度充足時留白全開；極矮畫面仍放得下，字與鈕高照樣達標', () => {
        const roomy = computeBondsPanelLayout(812, 375, 2);
        assert.equals(1, roomy.spacing, '橫式手機留白全開');
        const short = computeBondsPanelLayout(1920, 200, 2);
        assert.equals(true, short.fitsView, '極矮畫面仍放得下');
        assert.equals(true, bondsLayoutMeetsMinimums(short), '極矮畫面字與鈕高仍達標');
    });

    suite.test('直橫轉換：同一組尺寸互換後版面跟著換，兩向都放得下', () => {
        const portrait = computeBondsPanelLayout(1080, 1920, 1);
        const landscape = computeBondsPanelLayout(1920, 1080, 1);
        assert.equals(true, landscape.panelW > portrait.panelW, '橫式面板較寬');
        assert.equals(true, landscape.fitsView && portrait.fitsView, '兩向都放得下');
    });

    return suite;
}

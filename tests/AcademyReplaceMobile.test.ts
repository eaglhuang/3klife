/** 換法／換特質全螢幕視窗：照實際設計尺寸與縮放政策換算，可點 ≥44、字 ≥16 CSS px */
import { assert, TestSuite } from './TestRunner';
import { ResolutionPolicy } from 'cc';
import { pickResolutionPolicy } from '../assets/scripts/ui/core/AdaptiveResolution';
import { LANDSCAPE_DESIGN, PORTRAIT_DESIGN } from '../assets/scripts/ui/core/OrientationCore';
import { academyTacticReplaceView, ACADEMY_TACTIC_REPLACE_MAX_ROWS } from '../assets/scripts/ui/core/AcademyTacticReplaceView';
import { academyReplaceScreen } from '../assets/scripts/ui/coreux/AcademyReplaceLayout';
import type { UxButton, UxText } from '../assets/scripts/ui/coreux/UxDraw';

/** 手機 CSS 尺寸：直拿兩款與橫拿兩款 */
const PHONES: ReadonlyArray<readonly [number, number]> = [[375, 812], [412, 892], [812, 375], [892, 412]];

/** 畫布狀態：normal＝設計尺寸跟著手機方向；held＝轉向被按住，停在另一個方向的設計尺寸、整張留黑邊（SHOW_ALL） */
function canvas(cssW: number, cssH: number, held: boolean): { width: number; height: number; cssPerDesign: number } {
    const portrait = cssH > cssW;
    const design = portrait !== held ? PORTRAIT_DESIGN : LANDSCAPE_DESIGN;
    if (held) return { width: design.width, height: design.height, cssPerDesign: Math.min(cssW / design.width, cssH / design.height) };
    const fixedWidth = pickResolutionPolicy(cssW, cssH, design.width, design.height) === ResolutionPolicy.FIXED_WIDTH;
    const s = fixedWidth ? cssW / design.width : cssH / design.height;
    return { width: cssW / s, height: cssH / s, cssPerDesign: s };
}

function viewOf(rows: number, kind: 'tactic' | 'trait'): ReturnType<typeof academyTacticReplaceView> {
    const current = Array.from({ length: rows }, (_, i) => ({ id: `id${i}`, nameKey: `招式名稱${i}` }));
    return academyTacticReplaceView({ candidate: { id: 'new', nameKey: '江東弄潮' }, current }, (k) => k, kind);
}

export function createAcademyReplaceMobileSuite(): TestSuite {
    const suite = new TestSuite('AcademyReplaceMobile (換法視窗手機實際尺寸)');
    for (const [cssW, cssH] of PHONES) {
        for (const held of [false, true]) {
            suite.test(`${cssW}x${cssH}${held ? ' 畫布停住' : ''}：鈕 ≥44、字 ≥16、不出界不重疊、每一列都翻得到`, () => {
                const c = canvas(cssW, cssH, held);
                const screenW = c.width * c.cssPerDesign;
                const screenH = c.height * c.cssPerDesign;
                for (const kind of ['tactic', 'trait'] as const) for (const rows of [2, 3, ACADEMY_TACTIC_REPLACE_MAX_ROWS]) {
                    const view = viewOf(rows, kind);
                    const seen = new Set<string>();
                    let pages = 1;
                    for (let page = 0; page < pages; page++) {
                        const s = academyReplaceScreen(c.width, c.height, c.cssPerDesign, view, page);
                        pages = s.pages;
                        const k = s.frame.scale * c.cssPerDesign;
                        const at = `${kind} ${rows}列 第${page + 1}頁`;
                        const buttons = s.items.filter((i): i is UxButton => i.k === 'button');
                        for (const b of buttons) {
                            assert.isTrue(b.w * k >= 44 && b.h * k >= 44, `${at} ${b.name} ${b.w * k}x${b.h * k}`);
                            assert.isTrue(!b.label || (b.size ?? 0) * k >= 16 - 1e-6, `${at} ${b.name} 字 ${(b.size ?? 0) * k}`);
                            assert.isTrue(b.x >= 0 && b.y >= 0 && (b.x + b.w) * k <= screenW + 0.5 && (b.y + b.h) * k <= screenH + 0.5, `${at} ${b.name} 出界`);
                            seen.add(b.action);
                        }
                        for (const t of s.items.filter((i): i is UxText => i.k === 'text')) {
                            assert.isTrue(t.size * k >= 16 - 1e-6, `${at} 字級 ${t.text} ${t.size * k}`);
                            assert.isTrue(t.y >= 0 && (t.y + t.h) * k <= screenH + 0.5, `${at} 字出界 ${t.text}`);
                        }
                        buttons.forEach((a, i) => buttons.slice(i + 1).forEach((b) => {
                            const hit = a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
                            assert.isFalse(hit, `${at} 重疊 ${a.name}/${b.name}`);
                        }));
                        assert.isTrue(seen.has('giveUp'));
                    }
                    for (let i = 0; i < rows; i++) assert.isTrue(seen.has(`item${i}`), `${kind} ${rows}列 第${i}列翻不到`);
                }
            });
        }
    }
    suite.test('一般手機狀態下，戰法 3 列與特質 2 列一頁放得下', () => {
        for (const [cssW, cssH] of PHONES) {
            const c = canvas(cssW, cssH, false);
            assert.equals(1, academyReplaceScreen(c.width, c.height, c.cssPerDesign, viewOf(3, 'tactic'), 0).pages, `${cssW}x${cssH}`);
            assert.equals(1, academyReplaceScreen(c.width, c.height, c.cssPerDesign, viewOf(2, 'trait'), 0).pages, `${cssW}x${cssH}`);
        }
    });
    return suite;
}

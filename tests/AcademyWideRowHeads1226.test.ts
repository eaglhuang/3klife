/** 橫拿課程列：教官頭像用人物 id 走共用讀取器（缺圖寫名字），第二行字夠大夠清楚。 */
import { assert, TestSuite } from './TestRunner';
import { academySessionPageView, type AcademySessionExtra, type AcademySessionInput } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import { academyWideSessionScreen } from '../assets/scripts/ui/coreux/AcademyWideSessionLayout';
import { GeneralArtView } from '../assets/scripts/ui/components/GeneralArtView';
import { UxPainter } from '../assets/scripts/ui/coreux/UxPainter';
import type { AcademyStatKey } from '../assets/scripts/ui/coreux/AcademyMobileTypes';
import { UX_BUTTON, UX_TEXT } from '../assets/scripts/ui/coreux/UxStyle';
import type { UxButton, UxHead, UxItem, UxText } from '../assets/scripts/ui/coreux/UxDraw';
import { Graphics, Mask, Node } from 'cc';

const STATS: AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];

const THIRD = [{ id: 'MENTOR_ANCESTOR_sima-hui', name: 'MENTOR_ANCESTOR_sima-hui', bond: 0 }, { id: 'MENTOR_ANCESTOR_no-one', name: 'MENTOR_ANCESTOR_no-one', bond: 0 }];

/** WCAG 相對亮度對比 */
function contrast(a: string, b: string): number {
    const lum = (hex: string): number => {
        const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

/** mixed：第 1、2、4、5 列金底（蓄勢）、第 3 列深色選中 */
function screen(w: number, h: number, mixed = false) {
    const ex: AcademySessionExtra = {
        energyLine: '', hintLine: '', notice: '', guide: '點一下課程看預估',
        courses: STATS.map((stat, n) => ({
            action: `course:${stat}`, label: stat, detail: '', sub: '', rainbow: mixed && n !== 2, selected: mixed && n === 2, enabled: true, stat, value: 121,
            gain: '+19', fail: '失敗率 0%', bonus: '教官加成 +22%',
            mentors: mixed && n === 2 ? THIRD : [{ id: 'SUP_HUA_TUO', name: '華佗', bond: 60 }, { id: 'SUP_SIMA_HUI', name: '司馬徽', bond: 20 }],
        })),
        panel: null, shop: null, shopEntry: { label: '商店', enabled: true, visible: true },
        mobile: {
            studentId: 'zhao-yun', studentName: '趙雲', turnNo: 1, turnsLeft: 17, energy: 78, energyMax: 100, knowledge: 22, statCap: 500,
            stats: STATS.map((stat) => ({ stat, name: stat, value: 121, grade: 'C' })),
            courses: STATS.map((stat) => ({ stat, name: stat, gain: 19, failPct: 0, bonusPct: 22, burst: false, mentors: [] })),
            mentors: [],
        },
    };
    const input: AcademySessionInput = { seasonNo: 2, currentWeek: 1, mentorName: '水鏡', dialogue: '練什麼？', canTrain: false, canRest: true, extra: ex };
    return academyWideSessionScreen(w, h, academySessionPageView(input, () => undefined), ex, ex.mobile!,
        { left: 0, right: 0, top: 0, bottom: 0 }, { lookup: () => undefined, menuOpen: false, hidePanel: false, helpOpen: false, helpTitle: '', helpBody: '', helpClose: '', art: {
            sceneOf: () => 's', courseIconOf: () => 'i', studentHeroOf: () => [], studentShadowOf: () => 'x', studentHeadOf: () => [],
        } as never });
}

export function createSuite(): TestSuite {
    const suite = new TestSuite('AcademyWideRowHeads1226', 1);

    suite.test('教官卡 id 換成人物 id 走共用讀取器；沒有對應人物的寫名字', () => {
        for (const [w, h] of [[812, 375], [718, 354]]) {
            const items: UxItem[] = screen(w, h).items;
            const heads = items.filter((i): i is UxHead => i.k === 'head');
            assert.equals(5, heads.length, `${w} 頭像數`);
            assert.isTrue(heads.every((x) => x.id === 'hua-tuo' && x.shared === true), heads.map((x) => x.id).join(','));
            assert.equals(5, items.filter((i) => i.k === 'text' && i.text === '司馬').length, `${w} 寫名字`);
        }
    });

    suite.test('課程列第二行 ≥12 css px、加粗、亮色', () => {
        for (const [w, h] of [[812, 375], [718, 354]]) {
            const s = screen(w, h);
            const minor = s.items.filter((i): i is UxText => i.k === 'text' && i.text.indexOf('教官加成') >= 0);
            assert.equals(5, minor.length, `${w}`);
            for (const t of minor) assert.isTrue(Math.min(t.size, t.h / 1.25) * s.frame.scale >= 12 && !!t.bold && !!t.tint, `${w} ${t.size} ${t.h} ${s.frame.scale}`);
        }
    });

    suite.test('先祖教官去前綴用人物 id；對不到就寫名字，不露內部代號', () => {
        const items: UxItem[] = screen(812, 375, true).items;
        assert.equals(1, items.filter((i) => i.k === 'head' && i.id === 'sima-hui' && i.shared === true).length, '司馬徽頭像');
        assert.isFalse(items.some((i) => (i.k === 'head' && i.id.indexOf('MENTOR') >= 0) || (i.k === 'text' && /MENTOR|ME$|no-one/.test(i.text))), '不可露代號');
        assert.equals(1, items.filter((i) => i.k === 'text' && i.text === '教官').length, '查不到寫通用稱呼');
    });

    suite.test('課程列每段字對底色對比 ≥4.5（深色、金底、選中）', () => {
        for (const mixed of [false, true]) {
            const items: UxItem[] = screen(812, 375, mixed).items;
            const rows = items.filter((i): i is UxButton => i.k === 'button' && /^SessionCourse/.test(i.name));
            let checked = 0;
            for (const row of rows) {
                const fill = UX_BUTTON[row.style].fill.slice(0, 7);
                for (const t of items) {
                    if (t.k !== 'text' || t.y + t.h / 2 < row.y || t.y + t.h / 2 > row.y + row.h || t.x < row.x || t.x > row.x + row.w * 0.6) continue;
                    const ratio = contrast(t.tint ?? UX_TEXT[t.color], fill);
                    assert.isTrue(ratio >= 4.5, `${row.name} ${row.style} 「${t.text}」${ratio.toFixed(2)}`);
                    checked++;
                }
            }
            assert.equals(15, checked, '每列數值、成長、第二行');
        }
    });

    suite.test('UxPainter：shared 頭像交給 GeneralArtView，換掉時歸還', () => {
        const calls: string[] = [];
        const { show, clear } = GeneralArtView.prototype;
        GeneralArtView.prototype.show = async function (id: string, kind: string) { calls.push(`show:${id}:${kind}`); };
        GeneralArtView.prototype.clear = function () { calls.push('clear'); };
        const proto = Object.getPrototypeOf(new Node('p')) as Record<string, unknown>;
        const stubs = ['addChild', 'setScale', 'setPosition', 'setSiblingIndex'];
        const kept = stubs.map((k) => Object.getOwnPropertyDescriptor(proto, k));
        proto.addChild = function (child: { parent: unknown }) { child.parent = this; };
        for (const k of stubs.slice(1)) proto[k] = () => undefined;
        (Mask as unknown as { Type?: object }).Type ??= { GRAPHICS_RECT: 0 };
        try {
            const painter = new UxPainter(new Node('p'), () => undefined);
            (painter as unknown as { _drawDisc: () => void })._drawDisc = () => undefined;
            (painter as unknown as { _drawRing: () => void })._drawRing = () => undefined;
            const g = Graphics.prototype as unknown as Record<string, unknown>;
            for (const k of ['clear', 'circle', 'fill', 'stroke', 'arc', 'rect', 'roundRect', 'moveTo', 'lineTo', 'close']) g[k] ??= () => undefined;
            const s = screen(812, 375);
            painter.render(s.frame, s.items.filter((i) => i.k === 'head'));
            assert.equals(5, calls.filter((c) => c === 'show:hua-tuo:avatar').length, calls.join(' '));
            painter.render(s.frame, []);
            assert.isTrue(calls.filter((c) => c === 'clear').length >= 5, '要歸還');
        } finally {
            stubs.forEach((k, i) => { const old = kept[i]; if (old) Object.defineProperty(proto, k, old); else delete proto[k]; });
            GeneralArtView.prototype.show = show;
            GeneralArtView.prototype.clear = clear;
        }
    });

    return suite;
}

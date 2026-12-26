/** 課程卡教官頭像：用人物 id 走共用讀取器（先祖去前綴、缺圖寫名字不露代號），卡上字夠大、對比夠。 */
import { assert, TestSuite } from './TestRunner';
import { academySessionPageView, type AcademySessionExtra, type AcademySessionInput } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import { academyWideSessionScreen } from '../assets/scripts/ui/coreux/AcademyWideSessionLayout';
import { academyMobileDataOf } from '../assets/scripts/ui/core/AcademyMobileData';
import { academyFlowBugRig } from './AcademyFlowBugRig';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { GeneralArtView } from '../assets/scripts/ui/components/GeneralArtView';
import { UxPainter } from '../assets/scripts/ui/coreux/UxPainter';
import type { AcademyStatKey } from '../assets/scripts/ui/coreux/AcademyMobileTypes';
import { UX_TEXT } from '../assets/scripts/ui/coreux/UxStyle';
import type { UxButton, UxHead, UxItem, UxText } from '../assets/scripts/ui/coreux/UxDraw';
import { Graphics, Mask, Node } from 'cc';

const STATS: AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];

/** WCAG 相對亮度對比 */
function contrast(a: string, b: string): number {
    const lum = (hex: string): number => {
        const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

type CardMentor = { id: string; name: string; noHead?: boolean };
const HUA: CardMentor = { id: 'hua-tuo', name: '華佗' };
/** 沒有對應人物圖的三種：有中文名、生代號的先祖、生代號的支援卡 */
const NO_ART: CardMentor[] = [
    { id: 'SUP_SIMA_HUI', name: '司馬徽', noHead: true },
    { id: 'MENTOR_ANCESTOR_no-one', name: 'MENTOR_ANCESTOR_no-one', noHead: true },
    { id: 'SUP_NO_ONE', name: 'no-one', noHead: true },
];

/** selected：選中第幾張（-1＝沒選） */
function screen(w: number, h: number, mentors: CardMentor[] = [HUA, HUA, HUA, HUA, HUA], selected = -1) {
    const ex: AcademySessionExtra = {
        energyLine: '', hintLine: '', notice: '', guide: '點一下課程看預估',
        courses: STATS.map((stat, n) => ({
            action: `course:${stat}`, label: stat, detail: '', sub: '', rainbow: false, selected: n === selected, enabled: true, stat, value: 121,
        })),
        panel: null, shop: null, shopEntry: { label: '商店', enabled: true, visible: true },
        mobile: {
            studentId: 'zhao-yun', studentName: '趙雲', turnNo: 1, turnsLeft: 17, energy: 78, energyMax: 100, knowledge: 22, statCap: 500,
            stats: STATS.map((stat) => ({ stat, name: stat, value: 121, grade: 'C' })),
            courses: STATS.map((stat, n) => ({ stat, name: stat, gain: 19, failPct: n === 0 ? 12 : 0, bonusPct: 22, burst: false, mentors: mentors[n] ? [{ ...mentors[n], bonusPct: 22, burst: false }] : [] })),
            mentors: [],
        },
    };
    const input: AcademySessionInput = { seasonNo: 2, currentWeek: 1, mentorName: '水鏡', dialogue: '練什麼？', canTrain: false, canRest: true, extra: ex };
    return academyWideSessionScreen(w, h, academySessionPageView(input, () => undefined), ex, ex.mobile!,
        { left: 0, right: 0, top: 0, bottom: 0 }, { lookup: () => undefined, menuOpen: false, hidePanel: false, helpOpen: false, helpTitle: '', helpBody: '', helpClose: '', art: {
            sceneOf: () => 's', courseIconOf: () => 'i', studentHeroOf: () => [], studentShadowOf: () => 'x', studentHeadOf: () => [],
        } as never });
}

const inside = (t: { x: number; y: number; w: number; h: number }, r: { x: number; y: number; w: number; h: number }): boolean => {
    const x = t.x + t.w / 2, y = t.y + t.h / 2;
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
};
const cardsOf = (items: UxItem[]): UxButton[] => items.filter((i): i is UxButton => i.k === 'button' && /^SessionCourse/.test(i.name));

export function createSuite(): TestSuite {
    const suite = new TestSuite('AcademyWideRowHeads1226', 1);

    suite.test('有人物圖的教官走共用讀取器', () => {
        for (const [w, h] of [[812, 375], [718, 354]]) {
            const heads = screen(w, h).items.filter((i): i is UxHead => i.k === 'head');
            assert.equals(5, heads.length, `${w} 頭像數`);
            assert.isTrue(heads.every((x) => x.id === 'hua-tuo' && x.shared === true), heads.map((x) => x.id).join(','));
        }
    });

    suite.test('缺圖寫名字：字 ≥12 css px、不壓到右下箭頭或「開始」、不露內部代號', () => {
        for (const [w, h] of [[812, 375], [718, 354]]) {
            for (const selected of [-1, 0]) {
                const s = screen(w, h, [NO_ART[0], NO_ART[1], NO_ART[2], HUA, HUA], selected);
                const cards = cardsOf(s.items);
                assert.isFalse(s.items.some((i) => (i.k === 'head' && i.id !== 'hua-tuo') || (i.k === 'text' && /MENTOR|SUP_|no-one/.test(i.text))), '不可露代號');
                for (let n = 0; n < 3; n++) {
                    const names = s.items.filter((i): i is UxText => i.k === 'text' && /^(司馬|司|教官|教)$/.test(i.text) && inside(i, cards[n]));
                    assert.equals(1, names.length, `${w} 卡 ${n} 名字`);
                    const name = names[0];
                    assert.isTrue(name.text[0] === (n === 0 ? '司' : '教'), name.text);
                    assert.isTrue(Math.min(name.size, name.h / 1.25) * s.frame.scale >= 12, `${w} ${name.size} ${s.frame.scale}`);
                    const goLeft = cards[n].x + cards[n].w - (selected === n ? 39 : 29);
                    assert.isTrue(name.x + name.w <= goLeft, `${w} 卡 ${n} 名字壓到右下鈕 ${name.x + name.w} > ${goLeft}`);
                }
            }
        }
    });

    suite.test('先祖教官去前綴用人物 id（選課資料）', async () => {
        const h = await academyFlowBugRig();
        assert.isTrue(await h.ctrl.enroll());
        const snapshot = JSON.parse(JSON.stringify(h.port.record!.committed)) as AcademyStateSnapshot;
        const card = { stat: 'str', gain: 19, failRatePct: 0, bonusPct: 0, mentors: [{ id: 'MENTOR_ANCESTOR_sima-yi', name: '司馬懿', bond: 0 }] };
        const data = academyMobileDataOf({ snapshot, cards: [card] as never, studentName: '少主', lookup: (key: string) => key });
        const mentor = data.courses.find((c) => c.stat === 'str')!.mentors[0];
        assert.equals('sima-yi', mentor.id);
        assert.isFalse(!!mentor.noHead);
    });

    suite.test('卡上的字對底色對比 ≥4.5（含金底選中卡；大號成長值有白描邊，不列）', () => {
        for (const selected of [-1, 0, 2]) {
            const items = screen(812, 375, [HUA, NO_ART[0], HUA, NO_ART[0], HUA], selected).items;
            let checked = 0;
            for (const card of cardsOf(items)) {
                items.forEach((t, n) => {
                    if (t.k !== 'text' || t.outline || !inside(t, card)) return;
                    let fill = '';
                    for (const under of items.slice(0, n)) {
                        if ((under.k !== 'box' && under.k !== 'button') || !inside(t, under)) continue;
                        const next = under.k === 'button' ? under.materialTint?.plate ?? under.paint?.fill : under.paint?.fill;
                        if (next && next.length === 7) fill = next;
                        else if (under.k === 'box' && !under.paint) fill = '#ffffff';
                    }
                    const ratio = contrast(t.tint ?? UX_TEXT[t.color], fill);
                    assert.isTrue(ratio >= 4.5, `${card.name} 「${t.text}」${ratio.toFixed(2)} 底 ${fill}`);
                    checked++;
                });
            }
            assert.isTrue(checked >= 10, `${checked}`);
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
            for (const k of ['clear', 'circle', 'fill', 'stroke', 'arc', 'rect', 'roundRect', 'moveTo', 'lineTo', 'close', 'quadraticCurveTo', 'bezierCurveTo', 'ellipse']) g[k] ??= () => undefined;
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

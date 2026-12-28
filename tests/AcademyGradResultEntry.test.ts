/**
 * AcademyGradResultEntry.test.ts — 結業結算實際入口：直式走手機版、橫屏與旗標關走原版；按鈕功能接回控制器；版面不重疊。
 */
import { view } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { phoneCanvas, PHONES } from './helpers/PortraitPhoneScale';
import { AcademyGraduationController } from '../assets/scripts/ui/core/AcademyGraduationController';
import type { MentorHoldingsButtonBinding } from '../assets/scripts/ui/core/MentorHoldingsController';
import { academyGradScreen, type AcademyGradView } from '../assets/scripts/ui/coreux/AcademyGradLayout';
import { academyGradUseMobile } from '../assets/scripts/ui/coreux/AcademyGradMobileLayout';
import { AcademyGradResultPage } from '../assets/scripts/ui/coreux/AcademyGradResultPage';
import type { UxButton, UxRect, UxText } from '../assets/scripts/ui/coreux/UxDraw';
import { createKnowledgeLedger, earnKnowledge } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { buildAcademyGradResultView } from '../assets/scripts/ui/coreux/AcademyGradResultModel';
import { academyProctorTextOf } from '../assets/scripts/ui/core/AcademyGraduationController';
import { academyGradeOf, academyRatingScore, type AcademyGrade, type AcademyGraduationResult } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import type { AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const GENERAL = { id: 'da-qiao', name: '大喬', str: 40, lea: 55, int: 88, pol: 70, cha: 92 } as unknown as GeneralConfig;
const RECAP = '這一年學得最多的是智略。\n期中考一次過關。\n全年沒有生病。\n勁敵被你比下去了。\n師恩很深。\n\n總評：穩紮穩打的一年。';

async function openController() {
    const texts: Record<string, string> = {};
    const node = { active: true };
    let bindings: MentorHoldingsButtonBinding[] = [];
    let page: AcademyGradView | null = null;
    let press: (action: string) => void = () => undefined;
    const granted: string[] = [];
    const earned = earnKnowledge(createKnowledgeLedger(), 'course', 999);
    if (!earned.ok) throw new Error('入帳失敗');
    const ctrl = new AcademyGraduationController({
        mountHost: async (b) => { bindings = b; return { node, binder: { setTexts: (t: Record<string, string>) => { Object.assign(texts, t); }, setActives: () => undefined } }; },
        graduate: async () => ({ general: GENERAL, grade: 'B' as const, statTotal: 345, newTactics: ['TAC_A'], traits: [] }),
        view: () => ({ tacticName: (id) => (id === 'TAC_A' ? '火攻' : '連環計') }),
        toast: () => undefined,
        shop: {
            candidates: () => [{ id: 'TAC_BUY_A', tier: 'small' as const, hintLevel: 0 }, { id: 'TAC_BUY_B', tier: 'medium' as const, hintLevel: 0 }],
            grantTactic: async (_g, id) => { granted.push(id); return true; },
        },
        mobilePage: (v, p) => { page = v; press = p; },
    });
    await ctrl.mount();
    await ctrl.show('da-qiao', { graduated: true, childId: 'da-qiao', knowledgeLedger: earned.ledger } as unknown as AcademyStateSnapshot);
    ctrl.setRecap(RECAP);
    return { ctrl, texts, node, granted, bindings, page: () => page, press: (a: string) => press(a) };
}

const buttonsOf = (v: AcademyGradView, w: number, h: number): UxButton[] => academyGradScreen(w, h, v).items.filter((i): i is UxButton => i.k === 'button');

/** 找一組五維（同值）讓評級落在指定等級；找不到就丟錯，讓測試直接失敗 */
function statsAtGrade(grade: AcademyGrade): Record<AcademyStatKey, number> {
    for (let v = 0; v <= 400; v++) {
        const s = { str: v, lea: v, int: v, pol: v, cha: v } as Record<AcademyStatKey, number>;
        if (academyGradeOf(s, 0) === grade) return s;
    }
    throw new Error(`找不到 ${grade} 級的五維`);
}

/** 結算畫面的 view（直接走 model，評級輸入用同一組五維） */
function viewAt(grade: AcademyGrade, stats: Record<AcademyStatKey, number>) {
    const result = { general: GENERAL, grade, statTotal: 0, newTactics: [], traits: [] } as unknown as AcademyGraduationResult;
    return buildAcademyGradResultView(result, { academyGradTitle: '學府結業', academyGradGrade: `評級 ${grade}` }, {}, undefined, { stats, deduction: 0 });
}

function overlap(a: UxRect, b: UxRect): boolean {
    return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;
}

export function createAcademyGradResultEntrySuite(): TestSuite {
    const suite = new TestSuite('AcademyGradResultEntry (結業結算手機版入口)');

    suite.test('只有直式且旗標開才走手機版', () => {
        assert.isTrue(academyGradUseMobile(1080, 1920, true));
        assert.isFalse(academyGradUseMobile(1920, 1080, true));
        assert.isFalse(academyGradUseMobile(1080, 1920, false));
    });

    suite.test('頁面：旗標關、沒資料都不畫', async () => {
        const { page } = await openController();
        const data = page()!;
        const original = view.getVisibleSize;
        const made: unknown[] = [];
        const parent = { layer: 1, children: made, addChild: (n: unknown) => { made.push(n); } } as never;
        try {
            (view as { getVisibleSize: unknown }).getVisibleSize = () => ({ width: 1080, height: 1920 });
            assert.isFalse(new AcademyGradResultPage(false).sync(parent, data, () => undefined));
            assert.isFalse(new AcademyGradResultPage(true).sync(parent, null, () => undefined));
            assert.equals(0, made.length);
        } finally {
            (view as { getVisibleSize: unknown }).getVisibleSize = original;
        }
    });

    suite.test('結業後把彈窗同一份內容交給手機版：戰法、五維、回顧、戰法商店', async () => {
        const { page, texts } = await openController();
        const v = page()!;
        assert.equals('da-qiao', v.heroId);
        assert.equals(texts.academyGradTitle, v.title);
        assert.equals(5, v.stats.length);
        assert.isTrue(v.result!.lines.join('').includes('火攻'));
        assert.isTrue(v.result!.recap.join('').includes('總評'));
        assert.equals(2, v.result!.shop!.rows.length);
    });

    suite.test('手機版按鈕接回原功能：買戰法、收下關窗', async () => {
        const c = await openController();
        const before = c.page()!.result!.shop!.balance;
        c.press('buy:0');
        await new Promise((r) => setTimeout(r, 0));
        assert.equals('TAC_BUY_A', c.granted.join(','));
        assert.isFalse(c.page()!.result!.shop!.balance === before, '餘額沒更新');
        c.press('close');
        assert.isFalse(c.node.active);
        assert.isTrue(c.page() === null);
    });

    suite.test('手機尺寸：三個子畫面不重疊不出界，收下在右下、按鈕夠大、字夠大', async () => {
        const v = (await openController()).page()!;
        for (const [sw, sh] of PHONES) {
            const c = phoneCanvas(sw, sh);
            for (const panel of [undefined, 'recap', 'shop'] as const) {
                const shown = { ...v, result: { ...v.result!, panel } };
                const s = academyGradScreen(c.width, c.height, shown);
                const texts = s.items.filter((i): i is UxText => i.k === 'text');
                const buttons = buttonsOf(shown, c.width, c.height);
                const all: UxRect[] = [...texts, ...buttons];
                for (let i = 0; i < all.length; i++) {
                    assert.isTrue(all[i].x >= -0.5 && all[i].y >= -0.5 && all[i].x + all[i].w <= s.frame.w + 0.5 && all[i].y + all[i].h <= s.frame.h + 0.5, `出界 ${panel} ${JSON.stringify(all[i])}`);
                    for (let j = i + 1; j < all.length; j++) assert.isFalse(overlap(all[i], all[j]), `重疊 ${panel} ${JSON.stringify(all[i])} ${JSON.stringify(all[j])}`);
                }
                const px = s.frame.scale * c.scale;
                for (const b of buttons) assert.isTrue(b.h * px >= 44, `按鈕太小 ${b.name}`);
                for (const t of texts) assert.isTrue(t.size * px >= 11.5, `字太小 ${t.text}`);
                const gold = buttons.find((b) => b.style === 'gold')!;
                assert.isTrue(gold.x + gold.w >= s.frame.safe.x + s.frame.safe.w - 12 && gold.y + gold.h >= s.frame.safe.y + s.frame.safe.h - 12);
            }
        }
        assert.equals('GradClose,GradPractice,GradRecap,GradShop', buttonsOf(v, 1080, 1920).map((b) => b.name).filter((n) => n !== 'GradBack').sort().join(','));
    });

    suite.test('生活模擬風：文字很長時給「看全部」與翻頁，按鈕 ≥ 60px、字 ≥ 14px，不出界', async () => {
        const v = (await openController()).page()!;
        const long = Array.from({ length: 60 }, (_, i) => `第 ${i + 1} 件收穫：家學與戰法都有長進`).join('\n');
        const data: AcademyGradView = { ...v, result: { ...v.result!, lines: [long], recap: [long] } };
        for (const [sw, sh] of PHONES) {
            const c = phoneCanvas(sw, sh);
            for (const panel of [undefined, 'detail', 'recap', 'shop'] as const) {
                const s = academyGradScreen(c.width, c.height, { ...data, result: { ...data.result!, panel, page: 1 } });
                const px = s.frame.scale * c.scale;
                for (const i of s.items) {
                    if (i.k === 'button') assert.isTrue(i.h * px >= 60, `按鈕太小 ${sw} ${i.name} ${i.h * px}`);
                    if (i.k === 'text') assert.isTrue(i.size * px >= 14, `字太小 ${sw} ${panel} ${i.text.slice(0, 12)} ${i.size * px}`);
                    if (i.k === 'button' || i.k === 'text') assert.isTrue(i.x >= -0.5 && i.y >= -0.5 && i.x + i.w <= s.frame.w + 0.5 && i.y + i.h <= s.frame.h + 0.5, `出界 ${panel}`);
                }
                const names = s.items.map((i) => (i.k === 'button' ? i.name : ''));
                if (!panel) assert.isTrue(names.includes('GradDetail'), '缺看全部');
                if (panel === 'detail' || panel === 'recap') assert.isTrue(names.includes('GradPagePrev') && names.includes('GradPageNext'), '缺翻頁鈕');
            }
        }
    });

    suite.test('橫屏版面也帶結算資料：回顧、買戰法、收下', async () => {
        const v = (await openController()).page()!;
        const names = buttonsOf(v, 1600, 816).map((b) => b.name);
        assert.equals('GradBack,GradRecap,GradShop,GradPractice,GradClose', names.join(','));
    });

    suite.test('評級進度從本級起點算：C 從 0、B 從 574、A 從 609；差距數字與評級分同源', () => {
        for (const [grade, from, to, next] of [['C', '0', '574', 'B'], ['B', '574', '609', 'A'], ['A', '609', '641', 'S']] as const) {
            const stats = statsAtGrade(grade);
            const p = viewAt(grade, stats).progress!;
            assert.isTrue(p.kind === 'bar', `${grade} 應畫進度條`);
            if (p.kind !== 'bar') continue;
            const score = academyRatingScore(stats, 0);
            assert.equals(from, p.from);
            assert.equals(to, p.to);
            assert.isTrue(Math.abs(p.ratio - (score - Number(from)) / (Number(to) - Number(from))) < 1e-9, `${grade} 進度比例錯`);
            assert.isTrue(p.caption.includes(`再 ${Number(to) - score} 分升 ${next}`), `${grade} 差距文字：${p.caption}`);
        }
    });

    suite.test('S 不畫條，寫「已達最高」', () => {
        const p = viewAt('S', statsAtGrade('S')).progress!;
        assert.isTrue(p.kind === 'max');
        assert.equals('已達最高', p.caption);
    });

    suite.test('五維最低的一項標出來，建議「可以多練〈項目名〉」（用「武力」不用「武藝」）', () => {
        const v = viewAt('B', statsAtGrade('B'));
        const weak = v.stats.filter((s) => s.weakest);
        assert.equals(1, weak.length);
        assert.equals('武力', weak[0].label);
        assert.equals('可以多練武力', v.practiceHint);
    });

    suite.test('「？」評級說明含門檻、期中後果、失敗仍扣精力、過了得什麼、期末加點、C 仍結業', () => {
        const rules = viewAt('B', statsAtGrade('B')).result!.rules!;
        const text = rules.lines.join('\n');
        for (const part of ['S ≥ 641', 'A ≥ 609', 'B ≥ 574', '精力 -20', '心情 -10', '評級 -30', '失敗的訓練仍扣精力', '五維 +5', '1 點換 1 屬性', '單項上限 30', '評級 C 也能結業']) {
            assert.isTrue(text.includes(part), `說明缺：${part}`);
        }
    });

    suite.test('監考一行：有文字才給、畫在頁面上；沒有師恩教官就不給，且不改評級分', () => {
        const stats = statsAtGrade('B');
        const before = academyRatingScore(stats, 0);
        const withProctor = { ...viewAt('B', stats), proctor: '監考：測試先生' };
        assert.equals('監考：測試先生', withProctor.proctor);
        assert.equals(before, academyRatingScore(stats, 0));
        const c = phoneCanvas(PHONES[0][0], PHONES[0][1]);
        const words = academyGradScreen(c.width, c.height, withProctor).items.map((i) => (i.k === 'text' ? i.text : '')).join('|');
        assert.isTrue(words.includes('監考：測試先生'), '畫面缺監考一行');
        const noGratitude = { general: { ...GENERAL, academyTeacherGratitude: undefined }, grade: 'B' } as unknown as AcademyGraduationResult;
        assert.equals('', academyProctorTextOf(noGratitude, (k) => k));
        const unknownTeacher = { general: { ...GENERAL, academyTeacherGratitude: { mentorId: 'no-such-teacher', bond: 50 } }, grade: 'B' } as unknown as AcademyGraduationResult;
        assert.equals('', academyProctorTextOf(unknownTeacher, (k) => k));
    });

    suite.test('全頁不出現「第 36 回合」與英文屬性代號（str、lea、int、pol、cha）', () => {
        const v = viewAt('B', statsAtGrade('B'));
        const c = phoneCanvas(PHONES[0][0], PHONES[0][1]);
        for (const panel of [undefined, 'detail', 'recap', 'shop', 'rules'] as const) {
            const s = academyGradScreen(c.width, c.height, { ...v, result: { ...v.result!, panel } });
            const words = s.items.map((i) => (i.k === 'text' ? i.text : i.k === 'button' ? i.label ?? '' : '')).join('|');
            assert.isFalse(words.includes('第 36 回合'), `出現第 36 回合 ${panel}`);
            assert.isFalse(/\b(str|lea|int|pol|cha)\b/.test(words), `出現英文代號 ${panel}`);
        }
    });

    return suite;
}

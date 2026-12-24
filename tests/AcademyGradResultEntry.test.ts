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

    suite.test('頁面：直式顯示；橫屏、旗標關、沒資料都不畫', async () => {
        const { page } = await openController();
        const data = page()!;
        const original = view.getVisibleSize;
        const made: unknown[] = [];
        const parent = { layer: 1, children: made, addChild: (n: unknown) => { made.push(n); } } as never;
        try {
            (view as { getVisibleSize: unknown }).getVisibleSize = () => ({ width: 1920, height: 1080 });
            assert.isFalse(new AcademyGradResultPage(true).sync(parent, data, () => undefined));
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
        assert.equals('GradClose,GradRecap,GradShop', buttonsOf(v, 1080, 1920).map((b) => b.name).filter((n) => n !== 'GradBack').sort().join(','));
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

    suite.test('橫屏版面不受結算資料影響', async () => {
        const v = (await openController()).page()!;
        const names = buttonsOf(v, 1600, 816).map((b) => b.name);
        assert.equals('GradClose', names.join(','));
    });

    return suite;
}

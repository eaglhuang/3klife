/**
 * AcademyGradSeqEntry.test.ts — 結業典禮 → 成績單接進結業流程：只開兩段、可跳過、橫屏與旗標關不演、換語言重畫、版面不重疊。
 */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { view } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { phoneCanvas, PHONES } from './helpers/PortraitPhoneScale';
import { AcademyGradSeqPage } from '../assets/scripts/ui/coreux/AcademyGradSeqPage';
import type { UxButton, UxImage, UxRect, UxItem, UxFrame } from '../assets/scripts/ui/coreux/UxDraw';
import { settleAcademyGraduation } from '../assets/scripts/core/systems/nurture/AcademyGraduationSettle';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { AcademyGraduationWireResult } from '../assets/scripts/core/systems/nurture/AcademyGraduationWire';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const GENERAL = { id: 'da-qiao', name: '大喬', str: 40, lea: 55, int: 88, pol: 70, cha: 92, learnedTraits: [] } as unknown as GeneralConfig;

/** 正式語系檔（主檔＋分檔），查不到回 key，與 I18nSystem.t 相同 */
function zhTable(): Record<string, string> {
    const dir = join(__dirname, '../assets/resources/i18n');
    const files = [join(dir, 'zh-TW.json'), ...readdirSync(join(dir, 'parts')).filter((f) => f.endsWith('.zh-TW.json')).map((f) => join(dir, 'parts', f))];
    return Object.assign({}, ...files.map((f) => JSON.parse(readFileSync(f, 'utf8'))));
}
const ZH = zhTable();
const zh = (k: string): string => ZH[k] ?? k;

function graduated() {
    const snapshot = createAcademySnapshot({
        worldSeed: 'gw', clanUuid: 'c', childId: 'da-qiao', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 150, lea: 160, int: 190, pol: 150, cha: 180 },
    });
    const settled = settleAcademyGraduation(GENERAL, snapshot, { year: 1, prayerMentors: [] });
    const after = { ...settled.snapshot, graduated: true };
    const result = { general: GENERAL, grade: 'B', statTotal: 830, newTactics: [], traits: [], snapshot: after, steps: settled.steps } as unknown as AcademyGraduationWireResult;
    return { result, before: after };
}

function start(size: { width: number; height: number }, enabled = true, lookup: (k: string) => string = zh) {
    const state = { renders: 0, shown: 0, hidden: 0, destroyed: 0, off: 0, items: [] as UxItem[], frame: null as UxFrame | null, press: (_a: string) => undefined as void, locale: () => undefined as void, resize: (() => undefined) as () => void };
    const page = new AcademyGradSeqPage(enabled, (_parent, draw, onAction) => {
        state.press = onAction;
        return {
            node: { isValid: true, destroy: () => { state.destroyed++; }, on: (_e: string, fn: () => void) => { state.resize = fn; } } as never,
            show: () => { state.shown++; },
            hide: () => { state.hidden++; },
            render: () => { state.renders++; const d = draw({ ...size, portrait: true, insets: { left: 0, right: 0, top: 0, bottom: 0 } }); state.items = d.items; state.frame = d.frame; },
        };
    });
    const original = view.getVisibleSize;
    (view as { getVisibleSize: unknown }).getVisibleSize = () => size;
    let shown = false;
    try {
        const g = graduated();
        shown = page.start({} as never, g.result, g.before, { lookup, onLocaleChanged: (h) => { state.locale = h; return () => { state.off++; }; } });
    } finally {
        (view as { getVisibleSize: unknown }).getVisibleSize = original;
    }
    return { page, state, shown };
}

const buttons = (items: UxItem[]): UxButton[] => items.filter((i): i is UxButton => i.k === 'button');
/** 螢幕像素＝設計單位 × frame.scale × 畫布換算（同 AcademyMobileMenuRest1224） */
const screenPx = (size: number, frame: UxFrame, c: { scale: number }): number => size * frame.scale * c.scale;
const texts = (items: UxItem[]): string[] => items.flatMap((i) => (i.k === 'text' ? [i.text] : []));
const overlap = (a: UxRect, b: UxRect): boolean =>
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;

const PHONE = { width: 1080, height: 1920 };

export function createAcademyGradSeqEntrySuite(): TestSuite {
    const suite = new TestSuite('AcademyGradSeqEntry (結業典禮與成績單入口)');

    suite.test('轉橫屏仍在原段落（改用橫拿版面）、轉回直式不重播', () => {
        const size = { ...PHONE };
        const { page, state } = start(size);
        state.press('next');
        // 橫拿分兩欄排、順序與分行不同：比內容
        const content = (): string => JSON.stringify(texts(state.items).flatMap((s) => s.split('\n')).sort());
        const before = content();
        for (const next of [{ width: 1920, height: 1080 }, PHONE]) {
            Object.assign(size, next);
            // 真機由 UxPage 在尺寸改變時重畫；這裡用換語言回呼觸發同一個 render
            state.resize();
            state.locale();
            assert.equals(before, content());
            const f = state.frame!;
            for (const b of buttons(state.items)) assert.isTrue(b.x >= 0 && b.x + b.w <= f.w + 0.01 && b.y + b.h <= f.h + 0.01, b.name);
        }
        assert.equals(0, state.hidden);
        assert.equals(0, state.destroyed);
        assert.isTrue(page.open);
    });

    suite.test('橫屏與旗標關不演', () => {
        assert.isFalse(start({ width: 1920, height: 1080 }).shown);
        assert.isFalse(start(PHONE, false).shown);
    });

    suite.test('典禮三段 → 成績單 → 點一下收起；只有這兩段', () => {
        const { page, state, shown } = start(PHONE);
        assert.isTrue(shown);
        for (let i = 0; i < 3; i++) {
            assert.isTrue(texts(state.items).includes('結業典禮'), `典禮第 ${i + 1} 段`);
            state.press('next');
        }
        assert.isTrue(texts(state.items).includes('成績單'));
        assert.isTrue(page.open);
        assert.isFalse(buttons(state.items).some((b) => b.name === 'GradSeqNext'), '成績單不該有收下／繼續鈕');
        state.press('next');
        assert.isFalse(page.open);
        assert.equals(1, state.destroyed);
        assert.equals(1, state.off);
    });

    suite.test('畫面上沒有露出翻譯鍵', () => {
        const { state } = start(PHONE);
        for (let i = 0; i < 4; i++) {
            for (const s of [...texts(state.items), ...buttons(state.items).map((b) => b.label ?? '')]) assert.isFalse(s.startsWith('ui.'), s);
            if (i < 3) state.press('next');
        }
    });

    suite.test('跳過直接收起', () => {
        const { page, state } = start(PHONE);
        state.press('skip');
        assert.isFalse(page.open);
        assert.equals(1, state.hidden);
    });

    suite.test('換語言當場重畫', () => {
        let lang = 'zh';
        const { state } = start(PHONE, true, (k) => (lang === 'en' && k === 'ui.academy.gradscr.skip' ? 'Skip' : zh(k)));
        assert.isTrue(buttons(state.items).some((b) => b.label === '跳過'));
        lang = 'en';
        state.locale();
        assert.isTrue(buttons(state.items).some((b) => b.label === 'Skip'));
    });

    suite.test('成績單：整個畫面都是點擊目標（action next），沒有按鈕', () => {
        const { state } = start(PHONE);
        for (let i = 0; i < 3; i++) state.press('next');
        const tap = state.items.find((x): x is UxImage => x.k === 'image' && x.action === 'next');
        assert.isTrue(!!tap, '成績單缺全畫面點擊目標');
        assert.equals(0, tap!.x);
        assert.equals(0, tap!.y);
        assert.equals(state.frame!.w, tap!.w);
        assert.equals(state.frame!.h, tap!.h);
        assert.isFalse(buttons(state.items).some((b) => b.name === 'GradSeqNext'));
    });

    suite.test('手機尺寸：典禮的按鈕不重疊、不出界、手指按得到；成績單文字不出界、字 ≥ 14 螢幕像素（含 360×640）', () => {
        for (const [w, h] of PHONES) {
            const canvas = phoneCanvas(w, h);
            const { state } = start({ width: canvas.width, height: canvas.height });
            const skip = state.items.find((x) => x.k === 'button' && x.name === 'GradSeqSkip') as UxButton;
            const next = state.items.find((x) => x.k === 'button' && x.name === 'GradSeqNext') as UxButton;
            assert.isFalse(overlap(skip, next));
            const fc = phoneCanvas(w, h);
            for (const item of state.items) {
                if (item.k === 'text') {
                    assert.isTrue(item.y + item.h <= next.y, `${w}x${h} 典禮文字壓到繼續鈕：${item.text}`);
                    assert.isTrue(screenPx(item.size, state.frame!, fc) >= 14 - 0.01, `${w}x${h} 典禮文字「${item.text}」${screenPx(item.size, state.frame!, fc).toFixed(1)} < 14`);
                }
            }
            assert.isTrue(next.h >= 60 && skip.h >= 60);
            for (let i = 0; i < 3; i++) state.press('next');
            const f = state.frame!;
            const k = f.scale * canvas.scale;
            const skip2 = state.items.find((x) => x.k === 'button' && x.name === 'GradSeqSkip') as UxButton;
            assert.isTrue(skip2.h * k >= 48 && skip2.w * k >= 48, `${w}x${h} 成績單跳過鈕太小`);
            for (const item of state.items) {
                if (item.k === 'text') {
                    assert.isTrue(item.x >= 0 && item.y >= 0 && item.x + item.w <= f.w + 0.01 && item.y + item.h <= f.h + 0.01, `${w}x${h} 成績單文字出界：${item.text}`);
                    assert.isTrue(screenPx(item.size, f, canvas) >= 14 - 0.01, `${w}x${h} 成績單文字「${item.text}」${screenPx(item.size, f, canvas).toFixed(1)} < 14`);
                }
            }
        }
    });

    return suite;
}

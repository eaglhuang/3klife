/**
 * AcademyGradSeqEntry.test.ts — 結業典禮 → 成績單接進結業流程：只開兩段、可跳過、橫屏與旗標關不演、換語言重畫、版面不重疊。
 */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { view } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { phoneCanvas, PHONES } from './helpers/PortraitPhoneScale';
import { AcademyGradSeqPage } from '../assets/scripts/ui/coreux/AcademyGradSeqPage';
import type { UxButton, UxRect, UxItem } from '../assets/scripts/ui/coreux/UxDraw';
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
    const state = { renders: 0, hidden: 0, destroyed: 0, off: 0, items: [] as UxItem[], press: (_a: string) => undefined as void, locale: () => undefined as void };
    const page = new AcademyGradSeqPage(enabled, (_parent, draw, onAction) => {
        state.press = onAction;
        return {
            node: { isValid: true, destroy: () => { state.destroyed++; } } as never,
            show: () => undefined,
            hide: () => { state.hidden++; },
            render: () => { state.renders++; state.items = draw({ ...size, portrait: true, insets: { left: 0, right: 0, top: 0, bottom: 0 } }).items; },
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
const texts = (items: UxItem[]): string[] => items.flatMap((i) => (i.k === 'text' ? [i.text] : []));
const overlap = (a: UxRect, b: UxRect): boolean =>
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;

const PHONE = { width: 1080, height: 1920 };

export function createAcademyGradSeqEntrySuite(): TestSuite {
    const suite = new TestSuite('AcademyGradSeqEntry (結業典禮與成績單入口)');

    suite.test('橫屏與旗標關不演', () => {
        assert.isFalse(start({ width: 1920, height: 1080 }).shown);
        assert.isFalse(start(PHONE, false).shown);
    });

    suite.test('典禮三段 → 成績單 → 收起；只有這兩段', () => {
        const { page, state, shown } = start(PHONE);
        assert.isTrue(shown);
        for (let i = 0; i < 3; i++) {
            assert.isTrue(texts(state.items).includes('結業典禮'), `典禮第 ${i + 1} 段`);
            state.press('next');
        }
        assert.isTrue(texts(state.items).includes('成績單'));
        assert.isTrue(page.open);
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

    suite.test('手機尺寸：按鈕不重疊、不出界、手指按得到，文字框不超出按鈕區', () => {
        for (const [w, h] of PHONES) {
            const canvas = phoneCanvas(w, h);
            const { state } = start({ width: canvas.width, height: canvas.height });
            for (let i = 0; i < 4; i++) {
                const [skip, next] = [state.items.find((x) => x.k === 'button' && x.name === 'GradSeqSkip') as UxButton, state.items.find((x) => x.k === 'button' && x.name === 'GradSeqNext') as UxButton];
                assert.isFalse(overlap(skip, next));
                for (const item of state.items) {
                    if (item.k === 'text') assert.isTrue(item.y + item.h <= next.y, `${w}x${h} 第 ${i} 頁文字壓到繼續鈕：${item.text}`);
                }
                assert.isTrue(next.h >= 60 && skip.h >= 60);
                if (i < 3) state.press('next');
            }
        }
    });

    return suite;
}

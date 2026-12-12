/**
 * AcademyMidtermProgressBar.test.ts — 學府期中目標進度條（獨立元件）測試
 *
 * 涵蓋：資料一律走 buildAcademyMidtermGoalView 預估（目標分與回合來自 JSON，目前 600）、
 * 進度比例夾在 0～1、剩餘回合、依狀態換色（fill 槽位）、文案走語系鍵且四語系齊全、白話不含 AI／系統、
 * 版面／screen／skin 節點齊全、不修改傳入快照。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_MIDTERM_PROGRESS_FALLBACK_ZH_TW,
    ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS,
    ACADEMY_MIDTERM_PROGRESS_TONE_SLOTS,
    ACADEMY_MIDTERM_RESULT_HOLD_TURNS,
    isAcademyMidtermBarVisible,
    academyMidtermProgressView,
    buildAcademyMidtermProgressModel,
    type AcademyMidtermProgressTone,
} from '../assets/scripts/ui/core/AcademyMidtermProgressBar';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const RES = path.resolve(__dirname, '../assets/resources');
const SPEC = path.join(RES, 'ui-spec');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
const LAYOUT_FILE = 'layouts/academy-midterm-progress-bar-main.json';
const SKIN_FILE = 'skins/academy-midterm-progress-bar-default.json';
const SCREEN_FILE = 'screens/academy-midterm-progress-bar-screen.json';

interface LayoutNode {
    name?: string;
    id?: string;
    type?: string;
    skinSlot?: string;
    styleSlot?: string;
    children?: LayoutNode[];
}

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

/** 依五維總分建立快照：五維平均分配，餘數給 str */
function snapshotWith(total: number, currentTurn: number, history?: number[], missed?: boolean): AcademyStateSnapshot {
    const base = Math.floor(total / 5);
    const rest = total - base * 5;
    const s = createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: base + rest, lea: base, int: base, pol: base, cha: base },
    });
    s.currentTurn = currentTurn;
    if (history !== undefined) s.turnTotalHistory = history.slice();
    if (missed !== undefined) s.midtermMissed = missed;
    return s;
}

function layoutNodes(): LayoutNode[] {
    const out: LayoutNode[] = [];
    const walk = (n: LayoutNode): void => {
        out.push(n);
        for (const c of n.children ?? []) walk(c);
    };
    walk(readJson<{ root: LayoutNode }>(path.join(SPEC, LAYOUT_FILE)).root);
    return out;
}

const identity = (key: string): string => key;

export function createAcademyMidtermProgressBarSuite(): TestSuite {
    const suite = new TestSuite('AcademyMidtermProgressBar (學府期中目標進度條)');

    suite.test('目標總分與目標回合來自 JSON；目標總分為 600（12/12 使用者本人確認）', () => {
        const model = buildAcademyMidtermProgressModel(snapshotWith(300, 3));
        assert.equals(ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast, model.goalTotal);
        assert.equals(600, model.goalTotal);
        assert.equals(ACADEMY_GROWTH_RULES.midtermGoal.turn, model.goalTurn);
    });

    suite.test('目前分數為五維加總；進度比例 = 目前 ÷ 目標，夾在 0～1', () => {
        const half = buildAcademyMidtermProgressModel(snapshotWith(300, 3));
        assert.equals(300, half.currentTotal);
        assert.equals(300 / 600, half.fillRatio);
        const over = buildAcademyMidtermProgressModel(snapshotWith(700, 5));
        assert.equals(1, over.fillRatio, '超過目標時比例夾在 1');
        const zero = buildAcademyMidtermProgressModel(snapshotWith(0, 1));
        assert.equals(0, zero.fillRatio);
    });

    suite.test('目標總分若由規則注入，比例與目標同步換算（不寫死 600）', () => {
        const rules = {
            midtermGoal: { turn: 18, fiveStatTotalAtLeast: 1000 },
            rating: { midtermMissDeduction: 20 },
        };
        const model = buildAcademyMidtermProgressModel(snapshotWith(300, 3), rules);
        assert.equals(1000, model.goalTotal);
        assert.equals(0.3, model.fillRatio);
    });

    suite.test('剩餘回合 = 目標回合減目前回合；已到目標回合時為 0 並顯示「期中考已到」', () => {
        const mid = buildAcademyMidtermProgressModel(snapshotWith(300, 5));
        assert.equals(ACADEMY_GROWTH_RULES.midtermGoal.turn - 5, mid.remainingTurns);
        const due = buildAcademyMidtermProgressModel(snapshotWith(300, ACADEMY_GROWTH_RULES.midtermGoal.turn + 1));
        assert.equals(0, due.remainingTurns);
        const view = academyMidtermProgressView(due, identity);
        assert.equals(ACADEMY_MIDTERM_PROGRESS_FALLBACK_ZH_TW[ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS.remainingDone], view.texts.midtermBarRemaining);
    });

    suite.test('狀態分五色：達標、可達標、差一點、危險、尚無趨勢、未達標，各有對應 fill 槽位', () => {
        const goalTurn = ACADEMY_GROWTH_RULES.midtermGoal.turn;
        const cases: Array<{ tone: AcademyMidtermProgressTone; snap: AcademyStateSnapshot }> = [
            { tone: 'met', snap: snapshotWith(620, 5) },
            // 目前 500，剩 4 回合，平均 +30 → 預估 620 ≥ 600
            { tone: 'reachable', snap: snapshotWith(500, goalTurn - 4, [440, 470, 500]) },
            // 目前 500，剩 4 回合，平均 +20 → 預估 580，落在 [540, 600)
            { tone: 'nearMiss', snap: snapshotWith(500, goalTurn - 4, [480, 500]) },
            // 目前 500，剩 4 回合，平均 +5 → 預估 520 < 540
            { tone: 'danger', snap: snapshotWith(500, goalTurn - 4, [495, 500]) },
            { tone: 'noTrend', snap: snapshotWith(300, 5) },
            { tone: 'miss', snap: snapshotWith(300, goalTurn, [280, 300]) },
        ];
        for (const c of cases) {
            const model = buildAcademyMidtermProgressModel(c.snap);
            assert.equals(c.tone, model.tone, `狀態 ${c.tone}`);
            const view = academyMidtermProgressView(model, identity);
            assert.equals(ACADEMY_MIDTERM_PROGRESS_TONE_SLOTS[c.tone], view.fill.slot, `${c.tone} 換色槽位`);
        }
    });

    suite.test('達標時 tone 為 met，且與 goal view 的 statusKey 對應', () => {
        const model = buildAcademyMidtermProgressModel(snapshotWith(600, 5));
        assert.equals('met', model.tone);
        assert.isTrue(model.met);
        assert.equals(0, model.gap);
    });

    suite.test('文案：預估有值時顯示預估分；無趨勢時顯示尚無趨勢；目前分與剩餘回合正確', () => {
        const withTrend = buildAcademyMidtermProgressModel(snapshotWith(500, ACADEMY_GROWTH_RULES.midtermGoal.turn - 4, [480, 500]));
        const shown = academyMidtermProgressView(withTrend, identity);
        assert.equals('目前 500／600', shown.texts.midtermBarNow);
        assert.equals('預估 580', shown.texts.midtermBarProjected);
        assert.equals('距期中考還有 4 回合', shown.texts.midtermBarRemaining);
        assert.equals('差一點', shown.texts.midtermBarStatus);
        assert.equals('期中目標', shown.texts.midtermBarTitle);

        const noTrend = academyMidtermProgressView(buildAcademyMidtermProgressModel(snapshotWith(300, 5)), identity);
        assert.equals('預估：尚無趨勢', noTrend.texts.midtermBarProjected);
        assert.equals('尚無趨勢', noTrend.texts.midtermBarStatus);
    });

    suite.test('語系查得到時套用語系字，並替換 {0}、{1} 佔位', () => {
        const lookup = (key: string): string =>
            key === ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS.now ? 'NOW {0} of {1}' : key;
        const view = academyMidtermProgressView(buildAcademyMidtermProgressModel(snapshotWith(300, 5)), lookup);
        assert.equals('NOW 300 of 600', view.texts.midtermBarNow);
    });

    suite.test('不修改傳入快照', () => {
        const s = snapshotWith(500, 14, [480, 500]);
        const before = JSON.stringify(s);
        academyMidtermProgressView(buildAcademyMidtermProgressModel(s), identity);
        assert.equals(before, JSON.stringify(s), '快照不變');
    });

    suite.test('四語系都有全部文案鍵，zh-TW 與後備字一致，且不含 AI／系統', () => {
        const keys = Object.values(ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS);
        for (const lang of LANGS) {
            const dict = readJson<Record<string, string>>(path.join(RES, 'i18n', `${lang}.json`));
            for (const key of keys) {
                const text = dict[key];
                assert.isTrue(typeof text === 'string' && text.length > 0, `${lang} 缺 ${key}`);
                assert.isFalse(/AI|系統/.test(text as string), `${lang} ${key} 不可含 AI／系統`);
                if (lang === 'zh-TW') {
                    assert.equals(ACADEMY_MIDTERM_PROGRESS_FALLBACK_ZH_TW[key], text, `zh-TW ${key} 與後備字一致`);
                }
            }
        }
    });

    suite.test('版面：各文案節點 id 齊全，名稱與 skin 槽位齊全，screen 指向本版面與 skin', () => {
        const nodes = layoutNodes();
        const ids = nodes.map((n) => n.id).filter((x): x is string => typeof x === 'string');
        for (const id of ['midtermBarRoot', 'midtermBarTitle', 'midtermBarTrack', 'midtermBarFill', 'midtermBarNow', 'midtermBarProjected', 'midtermBarRemaining', 'midtermBarStatus']) {
            assert.isTrue(ids.includes(id), `版面要有 ${id}`);
        }
        const skin = readJson<{ slots: Record<string, unknown> }>(path.join(SPEC, SKIN_FILE));
        for (const n of nodes) {
            if (n.skinSlot !== undefined) assert.isTrue(n.skinSlot in skin.slots, `skin 缺槽 ${n.skinSlot}`);
            if (n.styleSlot !== undefined) assert.isTrue(n.styleSlot in skin.slots, `skin 缺樣式 ${n.styleSlot}`);
        }
        for (const slot of Object.values(ACADEMY_MIDTERM_PROGRESS_TONE_SLOTS)) {
            assert.isTrue(slot in skin.slots, `skin 缺換色槽 ${slot}`);
        }
        const screen = readJson<{ layout: string; skin: string }>(path.join(SPEC, SCREEN_FILE));
        assert.equals('academy-midterm-progress-bar-main', screen.layout, 'screen 指向版面');
        assert.equals('academy-midterm-progress-bar-default', screen.skin, 'screen 指向 skin');
    });

    suite.test('期中已過：結果態看期中旗標（已達標／未達標），不看之後增加的總分；留兩回合', () => {
        const goalTurn = ACADEMY_GROWTH_RULES.midtermGoal.turn;
        const goal = ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast;
        const missed = buildAcademyMidtermProgressModel(snapshotWith(goal + 50, goalTurn + 1, undefined, true));
        assert.equals('miss', missed.tone, '期中沒達標：之後練高了也維持未達標');
        assert.isFalse(missed.met);
        const hit = buildAcademyMidtermProgressModel(snapshotWith(goal - 100, goalTurn + 1, undefined, false));
        assert.equals('met', hit.tone);
        assert.isTrue(hit.met);
        assert.isTrue(isAcademyMidtermBarVisible(goalTurn + ACADEMY_MIDTERM_RESULT_HOLD_TURNS, goalTurn));
        assert.isFalse(isAcademyMidtermBarVisible(goalTurn + ACADEMY_MIDTERM_RESULT_HOLD_TURNS + 1, goalTurn));
    });

    suite.test('舊存檔缺 midtermMissed：期中已過也退回即時判定，沒達標不誤報已達標', () => {
        const goalTurn = ACADEMY_GROWTH_RULES.midtermGoal.turn;
        const goal = ACADEMY_GROWTH_RULES.midtermGoal.fiveStatTotalAtLeast;
        const legacy = buildAcademyMidtermProgressModel(snapshotWith(goal - 100, goalTurn + 1));
        assert.isFalse(legacy.met, '總分沒到門檻');
        assert.equals('miss', legacy.tone);
    });

    return suite;
}

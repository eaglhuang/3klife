// @spec-source → 學府培育期中目標進度（academy-gap-audit-1211 A4；12/04 裁決「期中達標目標」；doc_spec_1570 §4「主畫面常駐顯示」）
/**
 * AcademyMidtermProgressBar — 學府期中目標進度條（獨立元件，純邏輯，不依賴 cc，不接畫面）。
 *
 * 1. 資料一律來自 buildAcademyMidtermGoalView 的預估（#3838）：目前分數、目標總分、預估分數、剩餘回合。
 *    目標回合與目標總分讀 academy-growth-rules.json（midtermGoal），不寫死。
 * 2. 狀態沿用 goal view 的 statusKey，映射成五色（達標、可達標、差一點、危險、尚無趨勢、未達標）。
 *    進度條填色槽位見 ACADEMY_MIDTERM_PROGRESS_TONE_SLOTS，版面與 skin 見 academy-midterm-progress-bar-*.json。
 * 3. 文案走語系鍵；語系檔未載入時退回 ACADEMY_MIDTERM_PROGRESS_FALLBACK_ZH_TW（與 zh-TW.json 同值）。
 *
 * 不修改引擎、不改 Flow；畫面端把 AcademyMidtermProgressViewState 套到節點上即可。
 * 所有函式都是純函式：不修改傳入的快照。
 */
import { ACADEMY_GROWTH_RULES } from '../../core/systems/nurture/AcademyGrowthRules';
import {
    buildAcademyMidtermGoalView,
    type AcademyMidtermGoalRules,
    type AcademyMidtermStatusKey,
} from '../../core/systems/nurture/AcademyMidtermGoalView';
import type { AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';

/** 進度條文案鍵（狀態文字沿用 goal view 的 ui.academy.midterm.status.* 鍵） */
export const ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS = {
    title: 'ui.academy.midtermbar.title',
    now: 'ui.academy.midtermbar.now',
    projected: 'ui.academy.midtermbar.projected',
    projectedNone: 'ui.academy.midtermbar.projected_none',
    remaining: 'ui.academy.midtermbar.remaining',
    remainingDone: 'ui.academy.midtermbar.remaining_done',
} as const;

/** 語系檔還沒載入時的繁中後備字（與 zh-TW.json 同值，測試會對照） */
export const ACADEMY_MIDTERM_PROGRESS_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS.title]: '期中目標',
    [ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS.now]: '目前 {0}／{1}',
    [ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS.projected]: '預估 {0}',
    [ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS.projectedNone]: '預估：尚無趨勢',
    [ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS.remaining]: '距期中考還有 {0} 回合',
    [ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS.remainingDone]: '期中考已到',
    'ui.academy.midterm.status.met': '已達標',
    'ui.academy.midterm.status.reachable': '可達標',
    'ui.academy.midterm.status.nearMiss': '差一點',
    'ui.academy.midterm.status.danger': '危險',
    'ui.academy.midterm.status.noTrend': '尚無趨勢',
    'ui.academy.midterm.status.miss': '未達標',
};

/** 期中回合結束後，結果（已達標／未達標）還留著顯示幾回合（第九輪審查 #6；建議值，待 PM 校準） */
export const ACADEMY_MIDTERM_RESULT_HOLD_TURNS = 2;

/** 進度條要不要顯示：期中回合（含）以前常駐；過了期中再留 ACADEMY_MIDTERM_RESULT_HOLD_TURNS 回合顯示結果 */
export function isAcademyMidtermBarVisible(turn: number, goalTurn: number): boolean {
    return turn <= goalTurn + ACADEMY_MIDTERM_RESULT_HOLD_TURNS;
}

/** 進度條狀態（五色加一：未達標） */
export type AcademyMidtermProgressTone = 'met' | 'reachable' | 'nearMiss' | 'danger' | 'noTrend' | 'miss';

/** 狀態 → 填色 skin 槽位（槽位定義見 academy-midterm-progress-bar-default.json） */
export const ACADEMY_MIDTERM_PROGRESS_TONE_SLOTS: Readonly<Record<AcademyMidtermProgressTone, string>> = {
    met: 'academy.midtermbar.fill.met',
    reachable: 'academy.midtermbar.fill.reachable',
    nearMiss: 'academy.midtermbar.fill.nearMiss',
    danger: 'academy.midtermbar.fill.danger',
    noTrend: 'academy.midtermbar.fill.noTrend',
    miss: 'academy.midtermbar.fill.miss',
};

/** goal view 的狀態鍵 → 進度條狀態（一對一） */
const STATUS_TO_TONE: Readonly<Record<AcademyMidtermStatusKey, AcademyMidtermProgressTone>> = {
    'ui.academy.midterm.status.met': 'met',
    'ui.academy.midterm.status.reachable': 'reachable',
    'ui.academy.midterm.status.nearMiss': 'nearMiss',
    'ui.academy.midterm.status.danger': 'danger',
    'ui.academy.midterm.status.noTrend': 'noTrend',
    'ui.academy.midterm.status.miss': 'miss',
};

export type AcademyMidtermProgressSnapshotInput = Pick<
    AcademyStateSnapshot,
    'stats' | 'currentTurn' | 'turnTotalHistory' | 'midtermMissed'
>;

export interface AcademyMidtermProgressModel {
    readonly goalTurn: number;
    readonly goalTotal: number;
    readonly currentTotal: number;
    /** 距目標總分的差額，達標為 0 */
    readonly gap: number;
    /** 進度比例 0～1（目前 ÷ 目標，夾在範圍內） */
    readonly fillRatio: number;
    /** 距目標回合的剩餘回合數，已到為 0 */
    readonly remainingTurns: number;
    /** 目前回合（用來判斷期中已過，過了就收起進度條） */
    readonly currentTurn: number;
    /** 預估的期中總分；尚無趨勢時為 null */
    readonly projectedTotal: number | null;
    readonly met: boolean;
    readonly tone: AcademyMidtermProgressTone;
    readonly statusKey: AcademyMidtermStatusKey;
}

export interface AcademyMidtermProgressViewState {
    /** 節點 id → 文字 */
    readonly texts: {
        readonly midtermBarTitle: string;
        readonly midtermBarNow: string;
        readonly midtermBarProjected: string;
        readonly midtermBarRemaining: string;
        readonly midtermBarStatus: string;
    };
    /** 填色：比例與 skin 槽位（依狀態換色） */
    readonly fill: { readonly ratio: number; readonly slot: string };
    /** 常駐進度條預設顯示 */
    readonly actives: { readonly midtermBarRoot: boolean };
}

export type AcademyMidtermProgressTextLookup = (key: string) => string;

/** 建立進度條資料。資料一律走 goal view 預估；不修改傳入的快照。 */
export function buildAcademyMidtermProgressModel(
    snapshot: Readonly<AcademyMidtermProgressSnapshotInput>,
    rules: AcademyMidtermGoalRules = ACADEMY_GROWTH_RULES,
): AcademyMidtermProgressModel {
    const view = buildAcademyMidtermGoalView(
        {
            stats: snapshot.stats,
            currentTurn: snapshot.currentTurn,
            recentTotals: snapshot.turnTotalHistory,
            midtermMissed: snapshot.midtermMissed,
        },
        rules,
    );
    const ratio = view.goalTotal > 0 ? view.currentTotal / view.goalTotal : 0;
    // 期中已過：顯示的是期中那一刻的結果（未達標扣分旗標），不再是隨後續訓練增加的目前總分
    // 舊存檔沒有 midtermMissed 欄位（undefined）時沒有期中結果可看，退回即時判定，不誤報「已達標」（review14 #5）
    const resultPhase = snapshot.currentTurn > view.goalTurn && snapshot.midtermMissed !== undefined;
    const resultStatusKey: AcademyMidtermStatusKey = snapshot.midtermMissed ? 'ui.academy.midterm.status.miss' : 'ui.academy.midterm.status.met';
    return {
        goalTurn: view.goalTurn,
        goalTotal: view.goalTotal,
        currentTotal: view.currentTotal,
        gap: view.gap,
        fillRatio: Math.min(1, Math.max(0, ratio)),
        remainingTurns: view.remainingTurns,
        currentTurn: snapshot.currentTurn,
        projectedTotal: view.trend.projectedTotal,
        met: resultPhase ? !snapshot.midtermMissed : view.met,
        tone: STATUS_TO_TONE[resultPhase ? resultStatusKey : view.statusKey],
        statusKey: resultPhase ? resultStatusKey : view.statusKey,
    };
}

/** 取語系字；查無時退回後備字，再退回鍵本身；{0}、{1} 依序替換 */
function formatText(lookup: AcademyMidtermProgressTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_MIDTERM_PROGRESS_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

/** 把進度條資料轉成畫面節點內容：文案、填色比例與槽位。 */
export function academyMidtermProgressView(
    model: Readonly<AcademyMidtermProgressModel>,
    lookup: AcademyMidtermProgressTextLookup,
): AcademyMidtermProgressViewState {
    const remaining = model.remainingTurns > 0
        ? formatText(lookup, ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS.remaining, model.remainingTurns)
        : formatText(lookup, ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS.remainingDone);
    const projected = model.projectedTotal === null
        ? formatText(lookup, ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS.projectedNone)
        : formatText(lookup, ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS.projected, Math.round(model.projectedTotal));
    return {
        texts: {
            midtermBarTitle: formatText(lookup, ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS.title),
            midtermBarNow: formatText(lookup, ACADEMY_MIDTERM_PROGRESS_TEXT_KEYS.now, model.currentTotal, model.goalTotal),
            midtermBarProjected: projected,
            midtermBarRemaining: remaining,
            midtermBarStatus: formatText(lookup, model.statusKey),
        },
        fill: { ratio: model.fillRatio, slot: ACADEMY_MIDTERM_PROGRESS_TONE_SLOTS[model.tone] },
        // 期中過了還留幾回合顯示結果，再收起，避免第二學年一直顯示「期中考已到」
        actives: { midtermBarRoot: isAcademyMidtermBarVisible(model.currentTurn, model.goalTurn) },
    };
}

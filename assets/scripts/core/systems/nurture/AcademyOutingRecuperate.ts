// @spec-source → 學府 G15 外出、療養、負面狀態（設計稿 academy-g14-g15-design.md，PM 暫定數值）
/**
 * AcademyOutingRecuperate — 學府出遊（OUTING）、靜心調養（RECUPERATE）與負面狀態的純邏輯（不依賴 cc）。
 *
 * 只做「判定」與「數值結算」，不接畫面、不改 AcademyTrainingEngine：
 * - 引擎的 applyAction 要自行處理：回合推進、精力／心情夾在上下限內、寫回狀態。
 * - 疲勞：本模組回傳 fatigueActionFor()，引擎若拿到 'REST' 才呼叫 AcademyFatigue.recordTurn；拿到 null 則不動連續訓練數。
 * - 數值全部在 assets/resources/data/academy-outing-recuperate.json，這裡只讀取。
 * - 隨機用呼叫端傳入的 IntRng（DeterministicRngSession 結構相容），維持防 SL 的可重播性。
 * 所有函式都是純函式：回傳新物件，不修改傳入的 state。
 */
import outingJson from '../../../../resources/data/academy-outing-recuperate.json';

/** 本模組負責的行動（不含 TRAIN／REST／GIMMICK_INTERACT／RESOLVE_INTERRUPT）。 */
export type OutingRecuperateAction = 'OUTING' | 'RECUPERATE';

export interface OutingRecuperateState {
    /** 已出遊過的季序（1 起算的整數，升冪、不重複）。缺值視為 []。 */
    readonly outingUsedSeasons: readonly number[];
    /** 目前的負面狀態名稱（沿用既有字串，例如 '心浮氣躁'）。缺值視為 []。 */
    readonly negativeStatuses: readonly string[];
}

/** 最小亂數介面：DeterministicRngSession 與 IDeterministicRng 都符合。 */
export interface IntRng {
    nextInt(maxExclusive: number, salt: string): number;
}

export interface OutingRules {
    moodDelta: number;
    energyGain: { min: number; max: number };
    perSeasonMax: number;
    countsAsRestForFatigue: boolean;
    eventTitleKey: string;
    eventLineKeys: string[];
}

export interface RecuperateRules {
    moodDelta: number;
    energyGain: { min: number; max: number };
    clearAllNegativeStatuses: boolean;
    countsAsRestForFatigue: boolean;
    eventTitleKey: string;
    eventLineKey: string;
}

export interface OutingRecuperateRulesFile {
    schemaVersion: number;
    outing: OutingRules;
    recuperate: RecuperateRules;
    negativeStatusLabels: Record<string, string>;
}

/** 出遊／療養的數值與文案 key，來自 academy-outing-recuperate.json。 */
export const ACADEMY_OUTING_RECUPERATE_RULES: OutingRecuperateRulesFile = outingJson;

export interface OutingResult {
    readonly state: OutingRecuperateState;
    readonly moodDelta: number;
    readonly energyGain: number;
    /** 本次隨機選中的紀事文案 key（白話文案，不寫進季事件池）。 */
    readonly eventLineKey: string;
    readonly eventTitleKey: string;
}

export interface RecuperateResult {
    readonly state: OutingRecuperateState;
    readonly moodDelta: number;
    readonly energyGain: number;
    /** 本次被清掉的負面狀態（依原順序）。 */
    readonly clearedStatuses: readonly string[];
    readonly eventLineKey: string;
    readonly eventTitleKey: string;
}

/** 建立初始狀態：未出遊、無負面狀態。 */
export function createOutingRecuperateState(): OutingRecuperateState {
    return { outingUsedSeasons: [], negativeStatuses: [] };
}

function assertSeasonIndex(seasonIndex: number): void {
    if (!Number.isInteger(seasonIndex) || seasonIndex < 1) {
        throw new Error(`AcademyOutingRecuperate: 季序必須是 1 起算的整數，收到 ${String(seasonIndex)}`);
    }
}

/**
 * 讀取存檔的 outingUsedSeasons。非陣列一律回 []；項目非正整數者丟棄；去重並升冪排序。
 * 舊存檔缺欄即為 []，不回填推算值。
 */
export function normalizeOutingUsedSeasons(raw: unknown): number[] {
    if (!Array.isArray(raw)) return [];
    const set = new Set<number>();
    for (const v of raw) {
        if (typeof v === 'number' && Number.isInteger(v) && v >= 1) set.add(v);
    }
    return Array.from(set).sort((a, b) => a - b);
}

/**
 * 讀取負面狀態。
 * - raw 為 undefined（舊存檔沒有通用欄位）：改讀 legacyPayload.negativeTraits（潁川舊存檔的私有 payload）。
 * - raw 存在但不是陣列：回 []（壞值，不讀 legacy）。
 * - 陣列項目只接受非空字串，去除前後空白並去重，保留原順序。
 * 舊 payload 本身不在這裡修改，由呼叫端決定是否寫回。
 */
export function normalizeNegativeStatuses(raw: unknown, legacyPayload?: { negativeTraits?: unknown } | null): string[] {
    const source = raw === undefined ? legacyPayload?.negativeTraits : raw;
    if (!Array.isArray(source)) return [];
    const out: string[] = [];
    for (const v of source) {
        if (typeof v !== 'string') continue;
        const t = v.trim();
        if (t.length > 0 && !out.includes(t)) out.push(t);
    }
    return out;
}

/** 出遊是否可用。可用回 null，不可用回原因（給 UI 停用按鈕用）。 */
export function outingBlockReason(state: OutingRecuperateState, seasonIndex: number): string | null {
    assertSeasonIndex(seasonIndex);
    const used = state.outingUsedSeasons.filter(s => s === seasonIndex).length;
    if (used >= ACADEMY_OUTING_RECUPERATE_RULES.outing.perSeasonMax) return 'outing-season-limit';
    return null;
}

/** 療養是否可用：只在有負面狀態時可用。可用回 null，不可用回原因。 */
export function recuperateBlockReason(state: OutingRecuperateState): string | null {
    if (state.negativeStatuses.length === 0) return 'no-negative-status';
    return null;
}

function rollRange(rng: IntRng, range: { min: number; max: number }, salt: string): number {
    const span = range.max - range.min + 1;
    return range.min + rng.nextInt(span, salt);
}

function pickLine(rng: IntRng, keys: readonly string[], salt: string): string {
    return keys[rng.nextInt(keys.length, salt)];
}

/**
 * 結算出遊。同季超過 perSeasonMax 時丟錯（引擎應先用 outingBlockReason 擋住）。
 * 出遊不改負面狀態；只記錄季序。
 */
export function applyOuting(state: OutingRecuperateState, seasonIndex: number, rng: IntRng): OutingResult {
    const reason = outingBlockReason(state, seasonIndex);
    if (reason !== null) {
        throw new Error(`AcademyOutingRecuperate: 本季已出遊過（季序 ${seasonIndex}），原因 ${reason}`);
    }
    const rules = ACADEMY_OUTING_RECUPERATE_RULES.outing;
    const energyGain = rollRange(rng, rules.energyGain, 'academy.outing.energy');
    const eventLineKey = pickLine(rng, rules.eventLineKeys, 'academy.outing.line');
    const usedSet = new Set<number>([...state.outingUsedSeasons, seasonIndex]);
    return {
        state: { ...state, outingUsedSeasons: Array.from(usedSet).sort((a, b) => a - b) },
        moodDelta: rules.moodDelta,
        energyGain,
        eventLineKey,
        eventTitleKey: rules.eventTitleKey,
    };
}

/**
 * 結算療養。沒有負面狀態時丟錯（引擎應先用 recuperateBlockReason 擋住）。
 * clearAllNegativeStatuses 為 true 時清空全部負面狀態。
 */
export function applyRecuperate(state: OutingRecuperateState, rng: IntRng): RecuperateResult {
    const reason = recuperateBlockReason(state);
    if (reason !== null) {
        throw new Error(`AcademyOutingRecuperate: 無負面狀態不可療養，原因 ${reason}`);
    }
    const rules = ACADEMY_OUTING_RECUPERATE_RULES.recuperate;
    const energyGain = rollRange(rng, rules.energyGain, 'academy.recuperate.energy');
    const clearedStatuses = rules.clearAllNegativeStatuses ? [...state.negativeStatuses] : [];
    const remaining = rules.clearAllNegativeStatuses ? [] : [...state.negativeStatuses];
    return {
        state: { ...state, negativeStatuses: remaining },
        moodDelta: rules.moodDelta,
        energyGain,
        clearedStatuses,
        eventLineKey: rules.eventLineKey,
        eventTitleKey: rules.eventTitleKey,
    };
}

/**
 * 這個行動要不要當作「休息」記入疲勞。
 * 回 'REST' 表示呼叫 AcademyFatigue.recordTurn(state, 'REST')（連續訓練歸零）；
 * 回 null 表示不碰連續訓練數。
 */
export function fatigueActionFor(action: OutingRecuperateAction): 'REST' | null {
    const counts = action === 'OUTING'
        ? ACADEMY_OUTING_RECUPERATE_RULES.outing.countsAsRestForFatigue
        : ACADEMY_OUTING_RECUPERATE_RULES.recuperate.countsAsRestForFatigue;
    return counts ? 'REST' : null;
}

/** 負面狀態的顯示文案 key；未登記的狀態回傳 null，由畫面決定如何顯示。 */
export function negativeStatusLabelKey(status: string): string | null {
    const labels = ACADEMY_OUTING_RECUPERATE_RULES.negativeStatusLabels;
    return Object.prototype.hasOwnProperty.call(labels, status) ? labels[status] : null;
}

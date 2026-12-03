// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §3.3 稀有天賦覺醒（PROG-2-10610）
/**
 * LineageRareAwaken — 傳承師稀有天賦覺醒純邏輯（純邏輯，不依賴 cc）。
 *
 * 規則摘要：
 * - 傳承師持有的稀有天賦（白色因子中標 rare），孩子拿到時以 awakenChance 直接覺醒。
 * - 沒覺醒者進入「萌芽」（萌芽數從 1 起算），之後每被再傳承一次（成為別人的傳承師）萌芽數 +1，
 *   達 awakenStacks 時覺醒。
 * - 夫妻傳承師（非生父母）時覺醒機率 +coupleBonus，結果夾在 [0, 1]。
 *
 * 約束：
 * - 亂數由呼叫端注入 rng（回傳 [0, 1) 的函式），本模組不取亂數。
 * - 本模組不讀寫存檔；狀態以值物件傳入傳出。
 * - 數值皆為 provisional，待企劃定案。
 */

/** 稀有天賦覺醒設定（數值 provisional） */
export interface RareAwakenConfig {
    /** 孩子直接覺醒的基礎機率 */
    readonly awakenChance: number;
    /** 萌芽疊代達此數值即覺醒 */
    readonly awakenStacks: number;
    /** 夫妻傳承師（非生父母）的覺醒機率加成 */
    readonly coupleBonus: number;
}

/** 預設設定，對應規格書 §3.3（provisional） */
export const RARE_AWAKEN_DEFAULTS: RareAwakenConfig = Object.freeze({
    awakenChance: 0.15,
    awakenStacks: 3,
    coupleBonus: 0.10,
});

/** 亂數函式，回傳 [0, 1) */
export type RareAwakenRng = () => number;

/** 稀有天賦在某個孩子身上的狀態 */
export interface RareTraitState {
    /** 是否已覺醒 */
    readonly awakened: boolean;
    /** 萌芽數（未覺醒時有效；覺醒後保持最後值） */
    readonly stacks: number;
}

function clamp01(value: number): number {
    if (value < 0) return 0;
    if (value > 1) return 1;
    return value;
}

/**
 * 計算單次直接覺醒的機率。
 * 機率 = awakenChance（+ coupleBonus，若為夫妻傳承師），夾在 [0, 1]。
 */
export function resolveRareAwakenChance(
    isCoupleMentor: boolean,
    config: RareAwakenConfig = RARE_AWAKEN_DEFAULTS,
): number {
    const bonus = isCoupleMentor ? config.coupleBonus : 0;
    return clamp01(config.awakenChance + bonus);
}

/**
 * 孩子拿到稀有天賦時的覺醒判定。
 * 恰好呼叫一次 rng：rng() < 機率 即覺醒；否則進入萌芽（萌芽數 1）。
 */
export function resolveChildRareTrait(input: {
    readonly isCoupleMentor: boolean;
    readonly rng: RareAwakenRng;
    readonly config?: RareAwakenConfig;
}): RareTraitState {
    const config = input.config ?? RARE_AWAKEN_DEFAULTS;
    const chance = resolveRareAwakenChance(input.isCoupleMentor, config);
    const awakened = input.rng() < chance;
    // 萌芽就算 1（使用者裁決 2026-12-03）：未覺醒從萌芽 1 起算，疊到 awakenStacks 覺醒
    return { awakened, stacks: awakened ? 0 : 1 };
}

/**
 * 萌芽疊代：每被再傳承一次呼叫一次。
 * 已覺醒者原樣回傳；未覺醒者萌芽數 +1，達 awakenStacks 時覺醒。
 */
export function advanceRareSprout(
    state: RareTraitState,
    config: RareAwakenConfig = RARE_AWAKEN_DEFAULTS,
): RareTraitState {
    if (state.awakened) return state;
    // 萌芽最低為 1：舊狀態若為 0（改版前）也視為萌芽 1 起算
    const stacks = Math.max(1, state.stacks) + 1;
    return { awakened: stacks >= config.awakenStacks, stacks };
}

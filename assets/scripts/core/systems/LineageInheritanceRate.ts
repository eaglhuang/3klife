// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §3.2 繼承率、§9 相性修正夾 ±0.20、TC-LIN-06／TC-LIN-07（PROG-2-10536）
/**
 * LineageInheritanceRate — 傳承因子繼承率與星數調整純邏輯（不依賴 cc）。
 *
 * 範圍：單次嘗試成功率、出手次數、成功後的掉星／加星。
 * 不含：依星數加權抽因子、保底補抽、格滿汰換（由呼叫端或後續卡處理）。
 *
 * 呼叫端傳入的 random 為 [0, 1) 的隨機函式，便於測試以固定序列驗證。
 */

export interface InheritanceRateConfig {
    /** 一般傳承師每次嘗試機率 */
    readonly teacherRate: number;
    /** 夫妻傳承師（非生父母）加成 */
    readonly coupleBonus: number;
    /** 祖代相對於傳承師的倍率 */
    readonly gen2Decay: number;
    /** 相性修正的絕對值上限（夾 ±compatCap） */
    readonly compatCap: number;
    /** 每位傳承師出手次數 */
    readonly rollsPerTeacher: number;
    /** 每位祖代出手次數 */
    readonly rollsPerGrand: number;
    /** 成功後掉 1 星的機率 */
    readonly starDropChance: number;
    /** 友誼達標傳承師的加 1 星機率 */
    readonly starUpChance: number;
    /** 觸發加星所需的家主友誼等級（含） */
    readonly starUpMinFriendLv: number;
    readonly minStar: number;
    readonly maxStar: number;
}

export const INHERITANCE_RATE_DEFAULTS: InheritanceRateConfig = Object.freeze({
    teacherRate: 0.6,
    coupleBonus: 0.1,
    gen2Decay: 0.5,
    compatCap: 0.2,
    rollsPerTeacher: 2,
    rollsPerGrand: 1,
    starDropChance: 0.25,
    starUpChance: 0.2,
    starUpMinFriendLv: 4,
    minStar: 1,
    maxStar: 5,
});

const REQUIRED_KEYS: readonly (keyof InheritanceRateConfig)[] = [
    'teacherRate',
    'coupleBonus',
    'gen2Decay',
    'compatCap',
    'rollsPerTeacher',
    'rollsPerGrand',
    'starDropChance',
    'starUpChance',
    'starUpMinFriendLv',
    'minStar',
    'maxStar',
];

/**
 * 載入繼承率設定；缺欄位或型別錯誤直接拋錯（fail-fast）。
 */
export function loadInheritanceRateConfig(raw: unknown): InheritanceRateConfig {
    if (raw === null || typeof raw !== 'object') {
        throw new Error('InheritanceRateConfig: 設定必須是物件');
    }
    const record = raw as Record<string, unknown>;
    const missing = REQUIRED_KEYS.filter((key) => typeof record[key] !== 'number' || !Number.isFinite(record[key] as number));
    if (missing.length > 0) {
        throw new Error(`InheritanceRateConfig: 缺少或非數值欄位 ${missing.join(', ')}`);
    }
    const config = {} as Record<keyof InheritanceRateConfig, number>;
    for (const key of REQUIRED_KEYS) {
        config[key] = record[key] as number;
    }
    if (config.minStar > config.maxStar) {
        throw new Error('InheritanceRateConfig: minStar 不可大於 maxStar');
    }
    return Object.freeze(config) as InheritanceRateConfig;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

/**
 * 計算單次嘗試成功機率。
 *
 * 順序（暫定，見缺口表）：
 *   1. 基礎 = teacherRate；若為夫妻傳承師（非生父母）再加 coupleBonus
 *   2. 祖代則基礎 × gen2Decay（祖代不會是夫妻加成）
 *   3. 加上相性修正，修正值夾在 ±compatCap
 *   4. 結果夾在 [0, 1]
 *
 * compatSum 由呼叫端決定要傳哪一組相性值（祖代是否套用相性由呼叫端決定）。
 */
export function computeAttemptChance(
    input: { isGrand: boolean; isCouple: boolean; compatSum: number },
    config: InheritanceRateConfig = INHERITANCE_RATE_DEFAULTS,
): number {
    let base = config.teacherRate;
    if (input.isCouple && !input.isGrand) {
        base += config.coupleBonus;
    }
    if (input.isGrand) {
        base *= config.gen2Decay;
    }
    const compat = clamp(input.compatSum, -config.compatCap, config.compatCap);
    return clamp(base + compat, 0, 1);
}

/** 出手次數：傳承師 rollsPerTeacher，祖代 rollsPerGrand。 */
export function rollCountFor(isGrand: boolean, config: InheritanceRateConfig = INHERITANCE_RATE_DEFAULTS): number {
    return isGrand ? config.rollsPerGrand : config.rollsPerTeacher;
}

/** 單次嘗試判定：random() < chance 即成功。 */
export function rollAttemptSuccess(chance: number, random: () => number): boolean {
    return random() < chance;
}

/**
 * 成功拿到因子後的星數調整。
 *
 * - 先以 starDropChance 掉 1 星（最少 minStar）
 * - 祖代固定再 −1 星（最少 minStar）
 * - 傳承師且家主友誼 ≥ starUpMinFriendLv，以 starUpChance 加 1 星
 * - 結果夾在 [minStar, maxStar]
 *
 * random 依序被呼叫：先掉星、再加星（僅在符合條件時才呼叫加星那一次）。
 */
export function adjustStarAfterSuccess(
    input: { baseStar: number; isGrand: boolean; friendLv: number },
    random: () => number,
    config: InheritanceRateConfig = INHERITANCE_RATE_DEFAULTS,
): number {
    let star = input.baseStar;
    if (random() < config.starDropChance) {
        star -= 1;
    }
    if (input.isGrand) {
        star -= 1;
    } else if (input.friendLv >= config.starUpMinFriendLv && random() < config.starUpChance) {
        star += 1;
    }
    return clamp(star, config.minStar, config.maxStar);
}

/** 保底補抽的因子星數懲罰（規格 §3.2：不足從傳承師因子池補抽，每補一個星數 −1） */
export const GUARANTEE_SUPPLEMENT_STAR_PENALTY = 1;

/**
 * 保底計畫（規格 §3.2 保底；PROG-2-10558）：
 * - 需補 = max(0, minCount − 已抽數)，夫妻傳承師 minCount=3、一般 2（呼叫端傳入）。
 * - 實補 = min(需補, 傳承師因子池可補數)；池不足時 shortfall 為仍缺的個數（呼叫端決定是否延後或留空）。
 * - 每個實補因子星數 −GUARANTEE_SUPPLEMENT_STAR_PENALTY（由呼叫端套用）。
 */
export function planFactorGuarantee(params: {
    drawnCount: number;
    minCount: number;
    poolSize: number;
}): { supplementCount: number; shortfall: number; starPenalty: number } {
    const drawn = Math.max(0, Math.floor(params.drawnCount));
    const need = Math.max(0, Math.floor(params.minCount) - drawn);
    const pool = Math.max(0, Math.floor(params.poolSize));
    const supplementCount = Math.min(need, pool);
    return {
        supplementCount,
        shortfall: need - supplementCount,
        starPenalty: GUARANTEE_SUPPLEMENT_STAR_PENALTY,
    };
}

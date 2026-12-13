// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §3.5 家門奇才（PROG-2-10558；使用者裁決：機率隨培養投入增加）
/**
 * LineageGeniusModel — 家門奇才機率與保底純邏輯（不依賴 cc）。
 *
 * 機率＝baseChance ＋ Σ(weight × min(投入值 / max, 1))，夾在 [0, maxChance]。
 * 投入三項：上學回合數、練習次數、互動次數（數值來源由呼叫端提供）。
 * 保底：連續 pityEvery 位完成開蒙禮的子嗣未出奇才，第 pityEvery 位必出（PM 回覆 Q4）。
 * 亂數由呼叫端注入；保底觸發時不消耗亂數。
 */

export interface InvestmentDimensionRule {
    readonly max: number;
    readonly weight: number;
}

export interface GeniusRules {
    readonly provisional: boolean;
    readonly baseChance: number;
    readonly maxChance: number;
    readonly pityEvery: number;
    readonly investment: {
        readonly schoolRounds: InvestmentDimensionRule;
        readonly practiceCount: InvestmentDimensionRule;
        readonly interactCount: InvestmentDimensionRule;
    };
}

export interface GeniusInvestment {
    readonly schoolRounds: number;
    readonly practiceCount: number;
    readonly interactCount: number;
}

export interface GeniusRollResult {
    readonly isGenius: boolean;
    /** 本次是否由保底觸發 */
    readonly guaranteed: boolean;
    /** 本次計算出的機率（保底觸發時仍為原機率，供揭曉與除錯） */
    readonly chance: number;
    /** 寫回存檔的計數：奇才出現時歸 0，否則 +1 */
    readonly nextChildrenSinceGenius: number;
}

/**
 * 載入家門奇才規則；缺欄位、數值超出範圍一律拋錯（fail-fast）。
 */
export function loadGeniusRules(raw: unknown): GeniusRules {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('GeniusRules: 設定必須是物件');
    }
    const r = raw as Record<string, unknown>;
    const num = (value: unknown, key: string, min: number, max: number): number => {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
            throw new Error(`GeniusRules: ${key} 必須是 ${min}～${max} 的數字`);
        }
        return value;
    };
    const inv = r.investment as Record<string, unknown> | undefined;
    if (!inv || typeof inv !== 'object') {
        throw new Error('GeniusRules: 缺少 investment');
    }
    const dim = (key: 'schoolRounds' | 'practiceCount' | 'interactCount'): InvestmentDimensionRule => {
        const d = inv[key] as Record<string, unknown> | undefined;
        if (!d || typeof d !== 'object') throw new Error(`GeniusRules: 缺少 investment.${key}`);
        const max = num(d.max, `investment.${key}.max`, Number.MIN_VALUE, Number.POSITIVE_INFINITY);
        const weight = num(d.weight, `investment.${key}.weight`, 0, 1);
        return { max, weight };
    };
    const baseChance = num(r.baseChance, 'baseChance', 0, 1);
    const maxChance = num(r.maxChance, 'maxChance', 0, 1);
    if (baseChance > maxChance) throw new Error('GeniusRules: baseChance 不可大於 maxChance');
    const pityEvery = num(r.pityEvery, 'pityEvery', 1, Number.POSITIVE_INFINITY);
    if (!Number.isInteger(pityEvery)) throw new Error('GeniusRules: pityEvery 必須是整數');
    return Object.freeze({
        provisional: r.provisional === true,
        baseChance,
        maxChance,
        pityEvery,
        investment: Object.freeze({
            schoolRounds: dim('schoolRounds'),
            practiceCount: dim('practiceCount'),
            interactCount: dim('interactCount'),
        }),
    });
}

function ratio(value: number, max: number): number {
    if (!Number.isFinite(value) || value <= 0) return 0;
    return Math.min(value / max, 1);
}

/**
 * 依培養投入計算家門奇才機率（未計保底）。
 */
export function computeGeniusChance(investment: GeniusInvestment, rules: GeniusRules): number {
    const inv = rules.investment;
    const bonus =
        inv.schoolRounds.weight * ratio(investment.schoolRounds, inv.schoolRounds.max) +
        inv.practiceCount.weight * ratio(investment.practiceCount, inv.practiceCount.max) +
        inv.interactCount.weight * ratio(investment.interactCount, inv.interactCount.max);
    const chance = Math.min(rules.maxChance, Math.max(0, rules.baseChance + bonus));
    return Number(chance.toFixed(6));
}

/**
 * 判定一位完成開蒙禮的子嗣是否為家門奇才。
 * - childrenSinceGenius：自上次奇才起、已完成開蒙禮但未出奇才的子嗣數（存檔欄位）。
 * - 本次為第 pityEvery 位（childrenSinceGenius + 1 >= pityEvery）時保底必出，不消耗亂數。
 */
export function rollFamilyGenius(params: {
    investment: GeniusInvestment;
    childrenSinceGenius: number;
    rules: GeniusRules;
    random: () => number;
}): GeniusRollResult {
    const { rules } = params;
    const counter = Math.max(0, Math.floor(params.childrenSinceGenius));
    const chance = computeGeniusChance(params.investment, rules);
    const attempt = counter + 1;

    if (attempt >= rules.pityEvery) {
        return { isGenius: true, guaranteed: true, chance, nextChildrenSinceGenius: 0 };
    }
    const hit = params.random() < chance;
    return {
        isGenius: hit,
        guaranteed: false,
        chance,
        nextChildrenSinceGenius: hit ? 0 : attempt,
    };
}

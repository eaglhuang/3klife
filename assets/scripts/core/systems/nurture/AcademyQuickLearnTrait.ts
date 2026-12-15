// @spec-source → 學府培育機制拆解_賽馬娘對照.md §4 P2「速學 → 敏學」（提案數字，PM 暫定 12/07）
/**
 * AcademyQuickLearnTrait — 速學 → 敏學特質（純邏輯，不依賴 cc）。
 *
 * 孩子每次「學會一個技能」時，若該技能是用提示折扣學會（提示級數 >= requireHintLevelAtLeast）
 * 且在本季內，記一次「速學點數」。點數達 quickThreshold 獲得「速學」；達 sharpThreshold 升為「敏學」。
 * 換季時點數歸零，已獲得的等級保留（特質不因換季消失）。
 * 門檻與計數規則全部在 assets/resources/data/academy-quicklearn-config.json，這裡只做計數與判定。
 */
import quickLearnJson from '../../../../resources/data/academy-quicklearn-config.json';

/** 速學等級：未獲得、速學、敏學。 */
export type AcademyQuickLearnTier = 'NONE' | 'QUICK' | 'SHARP';

export interface AcademyQuickLearnTraitState {
    /** 本季速學點數（換季歸零） */
    readonly points: number;
    /** 已獲得的最高等級（換季保留，不因點數歸零而降級） */
    readonly tier: AcademyQuickLearnTier;
}

/** 學會技能事件：只需要用到的提示級數。 */
export interface AcademyQuickLearnEvent {
    readonly hintLevel: number;
}

export interface AcademyQuickLearnRules {
    schemaVersion: number;
    /** 速學點數達此值獲得「速學」 */
    quickThreshold: number;
    /** 速學點數達此值升為「敏學」 */
    sharpThreshold: number;
    /** 提示級數達此值以上的學會才計點 */
    requireHintLevelAtLeast: number;
    /** 各等級買戰法學費折扣（百分比）；缺值視為 0 */
    tuitionDiscountPct?: Partial<Record<AcademyQuickLearnTier, number>>;
}

/** 速學門檻與計數規則，來自 academy-quicklearn-config.json。 */
export const ACADEMY_QUICKLEARN_RULES: AcademyQuickLearnRules = quickLearnJson as AcademyQuickLearnRules;

const TIER_RANK: Readonly<Record<AcademyQuickLearnTier, number>> = { NONE: 0, QUICK: 1, SHARP: 2 };

/** 建立初始狀態（點數 0、等級 NONE）。 */
export function createQuickLearnTrait(): AcademyQuickLearnTraitState {
    return { points: 0, tier: 'NONE' };
}

/** 單看點數依門檻推導的等級，不考慮已保留的等級。 */
function tierFromPoints(points: number): AcademyQuickLearnTier {
    if (points >= ACADEMY_QUICKLEARN_RULES.sharpThreshold) {
        return 'SHARP';
    }
    if (points >= ACADEMY_QUICKLEARN_RULES.quickThreshold) {
        return 'QUICK';
    }
    return 'NONE';
}

/** 取兩個等級中較高者；等級只升不降。 */
function higherTier(a: AcademyQuickLearnTier, b: AcademyQuickLearnTier): AcademyQuickLearnTier {
    return TIER_RANK[a] >= TIER_RANK[b] ? a : b;
}

/**
 * 記錄一次學會技能。回傳新物件，不改動傳入的狀態。
 * hintLevel 非有限數字時直接丟錯，避免髒資料靜默地影響點數；
 * hintLevel 低於 requireHintLevelAtLeast 時不計點，回傳與傳入內容相同的新物件。
 */
export function recordSkillLearned(
    state: AcademyQuickLearnTraitState,
    event: AcademyQuickLearnEvent
): AcademyQuickLearnTraitState {
    const hintLevel = event.hintLevel;
    if (typeof hintLevel !== 'number' || !Number.isFinite(hintLevel)) {
        throw new Error(`AcademyQuickLearnTrait: 提示級數非法 ${String(hintLevel)}，必須為有限數字`);
    }
    if (hintLevel < ACADEMY_QUICKLEARN_RULES.requireHintLevelAtLeast) {
        return { ...state };
    }
    const points = state.points + 1;
    return {
        points,
        tier: higherTier(state.tier, tierFromPoints(points)),
    };
}

/** 目前速學等級。 */
export function quickLearnTier(state: AcademyQuickLearnTraitState): AcademyQuickLearnTier {
    return state.tier;
}

/** 換季：點數歸零，等級保留。回傳新物件。 */
export function resetSeason(state: AcademyQuickLearnTraitState): AcademyQuickLearnTraitState {
    return { points: 0, tier: state.tier };
}

const VALID_TIERS: readonly AcademyQuickLearnTier[] = ['NONE', 'QUICK', 'SHARP'];

/**
 * 存檔讀回。缺值或型別錯誤（非物件、點數非非負整數、等級不在允許值內）一律回初始狀態，不丟錯。
 * 讀回時等級不低於點數推導結果，避免存檔中點數與等級互相矛盾。
 */
export function readQuickLearnTrait(raw: unknown): AcademyQuickLearnTraitState {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        return createQuickLearnTrait();
    }
    const obj = raw as { points?: unknown; tier?: unknown };
    const points = obj.points;
    const tier = obj.tier;
    if (typeof points !== 'number' || !Number.isSafeInteger(points) || points < 0) {
        return createQuickLearnTrait();
    }
    if (typeof tier !== 'string' || !(VALID_TIERS as readonly string[]).includes(tier)) {
        return createQuickLearnTrait();
    }
    return {
        points,
        tier: higherTier(tier as AcademyQuickLearnTier, tierFromPoints(points)),
    };
}

/** 該等級買戰法的學費折扣百分比（0～100 整數）；壞值或缺值回 0。 */
export function quickLearnDiscountPct(tier: AcademyQuickLearnTier | undefined): number {
    const raw = tier ? ACADEMY_QUICKLEARN_RULES.tuitionDiscountPct?.[tier] : undefined;
    return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : 0;
}

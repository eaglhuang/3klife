// @spec-source → 學府與傳承情境定義表.md「教官師恩」「結業因子進傳承池」小節（12/10 使用者裁定；PROG-2-11507）
/**
 * LineageAcademyBridge — 學府結業結算 → 道場傳承輸入的轉接純函式（不依賴 cc，本檔尚未接線）。
 *
 * 道場傳承（LineageInheritanceRate 等）原本讀不到學府結業的兩個產出：
 * - 師恩（AcademyMentorGratitude，PROG-2-11462）：換成傳承師每次成功率的加成。
 * - 結業因子（academyGraduationFactors，3 星以上進傳承池）：整理成傳承池候選清單。
 * 本檔只把結算結果轉成道場看得懂的輸入，不改道場既有簽名、不寫存檔、不碰畫面與文案。
 *
 * 舊存檔相容：缺師恩與缺因子時 active=false、加成 0、池為空，道場行為與原本完全一樣。
 * 數值在 assets/resources/data/lineage-academy-bridge.json（建議值，待 PM 校準）。
 *
 * Unity 對照：像一個轉接頭，把學府那一邊的結算單轉成道場那一邊的插座格式。
 */
import rawConfig from '../../../resources/data/lineage-academy-bridge.json';
import type { InheritanceRateConfig } from './LineageInheritanceRate';

export interface LineageAcademyBridgeConfig {
    readonly schemaVersion: number;
    /** 師恩加成百分比整數 → 成功率倍數（例：2% → 0.02） */
    readonly pctToRate: number;
    /** 成功率加成上限（絕對值） */
    readonly rateBonusCap: number;
    /** 進傳承池最低星數 */
    readonly poolMinStars: number;
    /** 可進池的顏色 */
    readonly poolColors: readonly string[];
}

export const LINEAGE_ACADEMY_BRIDGE_CONFIG = rawConfig as unknown as LineageAcademyBridgeConfig;

/** 傳承池候選因子（來自學府結業） */
export interface LineageAcademyPoolFactor {
    readonly color: string;
    readonly key: string;
    readonly stars: number;
    /** 因子來源武將 id（結業者） */
    readonly sourceId: string;
}

/** 轉接輸出：道場傳承可直接讀取的輸入 */
export interface LineageAcademyInput {
    /** 有師恩或有進池因子才為 true；舊存檔缺欄位為 false */
    readonly active: boolean;
    /** 師恩等級（0＝尚未結下師恩） */
    readonly gratitudeLevel: number;
    /** 師恩加成百分比整數（已封頂） */
    readonly gratitudePct: number;
    /** 傳承師每次成功率加成（0～rateBonusCap） */
    readonly teacherRateBonus: number;
    /** 進傳承池的因子，依星數高到低、同星依色與鍵排序 */
    readonly poolFactors: readonly LineageAcademyPoolFactor[];
}

/** 結算結果的最小需求形狀（AcademyGraduationSettleResult 與 AcademyStateSnapshot 皆相容；全部可缺） */
export interface LineageAcademySettleLike {
    readonly mentor?: { readonly state?: { readonly level?: unknown; readonly bonusPct?: unknown } | null } | null;
    readonly general?: {
        readonly id?: unknown;
        readonly academyGraduationFactors?: readonly unknown[] | null;
    } | null;
}

export const EMPTY_LINEAGE_ACADEMY_INPUT: LineageAcademyInput = Object.freeze({
    active: false,
    gratitudeLevel: 0,
    gratitudePct: 0,
    teacherRateBonus: 0,
    poolFactors: Object.freeze([]) as readonly LineageAcademyPoolFactor[],
});

function nonNegInt(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

/** 由師恩加成百分比算成功率加成；負數、NaN 視為 0，並以 rateBonusCap 封頂 */
export function gratitudePctToRateBonus(
    pct: unknown,
    config: LineageAcademyBridgeConfig = LINEAGE_ACADEMY_BRIDGE_CONFIG,
): number {
    const p = nonNegInt(pct);
    return Math.min(config.rateBonusCap, Math.round(p * config.pctToRate * 10000) / 10000);
}

/** 挑出可進傳承池的結業因子：星數達標、顏色允許、資料格式正確；同色同鍵取最高星 */
export function pickAcademyPoolFactors(
    factors: readonly unknown[] | null | undefined,
    sourceId: string,
    config: LineageAcademyBridgeConfig = LINEAGE_ACADEMY_BRIDGE_CONFIG,
): LineageAcademyPoolFactor[] {
    if (!Array.isArray(factors)) return [];
    const best = new Map<string, LineageAcademyPoolFactor>();
    for (const item of factors) {
        if (!item || typeof item !== 'object') continue;
        const f = item as Record<string, unknown>;
        if (typeof f.color !== 'string' || !config.poolColors.includes(f.color)) continue;
        if (typeof f.key !== 'string' || f.key === '') continue;
        if (typeof f.stars !== 'number' || !Number.isInteger(f.stars) || f.stars < config.poolMinStars) continue;
        const id = `${f.color}:${f.key}`;
        const prev = best.get(id);
        if (!prev || f.stars > prev.stars) best.set(id, { color: f.color, key: f.key, stars: f.stars, sourceId });
    }
    return Array.from(best.values()).sort((a, b) => {
        if (b.stars !== a.stars) return b.stars - a.stars;
        if (a.color !== b.color) return a.color < b.color ? -1 : 1;
        return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    });
}

/**
 * 把結業結算結果（或讀回的存檔片段）轉成道場傳承輸入。
 * 缺師恩、缺因子、格式壞掉都不拋錯，回傳 active=false 的空輸入；輸入物件不被改動。
 */
export function buildLineageAcademyInput(
    settle: Readonly<LineageAcademySettleLike> | null | undefined,
    config: LineageAcademyBridgeConfig = LINEAGE_ACADEMY_BRIDGE_CONFIG,
): LineageAcademyInput {
    if (!settle || typeof settle !== 'object') return EMPTY_LINEAGE_ACADEMY_INPUT;
    const state = settle.mentor?.state;
    const gratitudeLevel = nonNegInt(state?.level);
    // 0 級不給加成，避免被改過的存檔 0 級卻帶加成
    const gratitudePct = gratitudeLevel > 0 ? nonNegInt(state?.bonusPct) : 0;
    const teacherRateBonus = gratitudePctToRateBonus(gratitudePct, config);
    const sourceId = typeof settle.general?.id === 'string' ? settle.general.id : '';
    const poolFactors = pickAcademyPoolFactors(settle.general?.academyGraduationFactors, sourceId, config);
    const active = teacherRateBonus > 0 || poolFactors.length > 0;
    if (!active) return EMPTY_LINEAGE_ACADEMY_INPUT;
    return { active, gratitudeLevel, gratitudePct, teacherRateBonus, poolFactors };
}

/**
 * 把師恩加成疊到繼承率設定上，回傳新設定（不改傳入物件、不改 computeAttemptChance 簽名）。
 * 只加在 teacherRate；夾在 [0, 1]。未啟動時原樣回傳同一份設定。
 */
export function applyAcademyBonusToRateConfig(
    base: InheritanceRateConfig,
    input: Readonly<LineageAcademyInput> | null | undefined,
): InheritanceRateConfig {
    if (!input || !input.active || !(input.teacherRateBonus > 0)) return base;
    const teacherRate = Math.min(1, Math.max(0, base.teacherRate + input.teacherRateBonus));
    return Object.freeze({ ...base, teacherRate }) as InheritanceRateConfig;
}

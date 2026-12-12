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
import type { BurstContributor, BurstPolicyId, BurstRole } from './LineageBurst';
import type { AcademyStateSnapshot } from './nurture/AcademyTypes';
import { readTeacherGratitude, type AcademyTeacherGratitude } from './nurture/AcademyTeacherGratitude';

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
    /** 學府結業稱號 id（academy-graduation-titles.json）；沒有為 null */
    readonly graduationTitleId: string | null;
    /** 師恩（結業時羈絆最高的教官）；沒有為 null */
    readonly teacherGratitude: AcademyTeacherGratitude | null;
}

/** 結算結果的最小需求形狀（AcademyGraduationSettleResult 與 AcademyStateSnapshot 皆相容；全部可缺） */
export interface LineageAcademySettleLike {
    readonly mentor?: { readonly state?: { readonly level?: unknown; readonly bonusPct?: unknown } | null } | null;
    readonly general?: {
        readonly id?: unknown;
        readonly academyGraduationFactors?: readonly unknown[] | null;
        readonly academyGraduationTitleId?: unknown;
        /** 師恩（道場傳承資料，與結業因子同放在武將身上） */
        readonly academyTeacherGratitude?: unknown;
    } | null;
    /** 師恩（結算結果或存檔欄位）；缺值視為沒有 */
    readonly teacherGratitude?: unknown;
}

export const EMPTY_LINEAGE_ACADEMY_INPUT: LineageAcademyInput = Object.freeze({
    active: false,
    gratitudeLevel: 0,
    gratitudePct: 0,
    teacherRateBonus: 0,
    poolFactors: Object.freeze([]) as readonly LineageAcademyPoolFactor[],
    graduationTitleId: null,
    teacherGratitude: null,
});

/** 結業稱號 id：只收非空字串，其餘視為沒有 */
function titleIdOf(value: unknown): string | null {
    return typeof value === 'string' && value.trim() !== '' ? value : null;
}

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
    return sortPoolFactors(Array.from(best.values()));
}

function sortPoolFactors(list: LineageAcademyPoolFactor[]): LineageAcademyPoolFactor[] {
    return list.sort((a, b) => {
        if (b.stars !== a.stars) return b.stars - a.stars;
        if (a.color !== b.color) return a.color < b.color ? -1 : 1;
        return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    });
}

/** 父母一方的最小形狀：只需要 id 與結業因子（武將 GeneralConfig 皆相容） */
export interface LineageAcademyParentLike {
    readonly id?: unknown;
    readonly academyGraduationFactors?: readonly unknown[] | null;
    readonly academyGraduationTitleId?: unknown;
}

/**
 * 由父母（可能是學府結業者）組出道場傳承輸入，只帶「結業因子進池」部分。
 * 師恩等級不存在武將身上（學府紀錄結業後即清），所以這裡不帶師恩；要師恩請用結算結果走 buildLineageAcademyInput。
 * 兩位父母的同色同鍵因子取最高星；沒有任何可進池因子時回傳 EMPTY（與舊行為完全相同）。
 */
export function buildLineageAcademyPoolInput(
    parents: readonly (LineageAcademyParentLike | null | undefined)[],
    config: LineageAcademyBridgeConfig = LINEAGE_ACADEMY_BRIDGE_CONFIG,
): LineageAcademyInput {
    const best = new Map<string, LineageAcademyPoolFactor>();
    let graduationTitleId: string | null = null;
    for (const parent of parents) {
        if (!parent || typeof parent !== 'object') continue;
        const sourceId = typeof parent.id === 'string' ? parent.id : '';
        for (const f of pickAcademyPoolFactors(parent.academyGraduationFactors, sourceId, config)) {
            const id = `${f.color}:${f.key}`;
            const prev = best.get(id);
            if (!prev || f.stars > prev.stars) best.set(id, f);
        }
        // 稱號取第一位有稱號的父母（父在前、母在後）
        if (graduationTitleId === null) graduationTitleId = titleIdOf(parent.academyGraduationTitleId);
    }
    if (best.size === 0 && graduationTitleId === null) return EMPTY_LINEAGE_ACADEMY_INPUT;
    return {
        active: true,
        gratitudeLevel: 0,
        gratitudePct: 0,
        teacherRateBonus: 0,
        poolFactors: sortPoolFactors(Array.from(best.values())),
        graduationTitleId,
        teacherGratitude: null,
    };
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
    const graduationTitleId = titleIdOf(settle.general?.academyGraduationTitleId);
    const teacherGratitude = readTeacherGratitude(settle.teacherGratitude) ?? readTeacherGratitude(settle.general?.academyTeacherGratitude);
    const active = teacherRateBonus > 0 || poolFactors.length > 0 || graduationTitleId !== null || teacherGratitude !== null;
    if (!active) return EMPTY_LINEAGE_ACADEMY_INPUT;
    return { active, gratitudeLevel, gratitudePct, teacherRateBonus, poolFactors, graduationTitleId, teacherGratitude };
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

/* ---------- 傳承爆發（burstRounds：第 10、28 回合）轉接：學府入口 → 學府引擎的選填欄位 lineageBurst ---------- */

/** 爆發用的五項屬性代碼（與學府五維同一套） */
export type AcademyBurstStatKey = 'str' | 'lea' | 'int' | 'pol' | 'cha';

/** 傳承爆發參與者上限：兩位傳承師（role teacher）、至多四位祖代（role grand）；見 LineageBurst.ts 規則要點 */
export const LINEAGE_BURST_TEACHER_MAX = 2;
export const LINEAGE_BURST_GRAND_MAX = 4;

/** 一位爆發來源（傳承師或祖代）的最小資料：來源 id、五項屬性、是否有可學奧義 */
export interface AcademyBurstSourceLike {
    readonly sourceId: string;
    readonly stats: Readonly<Partial<Record<AcademyBurstStatKey, number>>>;
    readonly hasSecret?: boolean;
}

/** 學府快照上的傳承爆發輸入（與 AcademyStateSnapshot.lineageBurst 同形） */
export type AcademyLineageBurstInput = NonNullable<AcademyStateSnapshot['lineageBurst']>;

export interface BuildAcademyLineageBurstInput {
    /** 入學時選的教官中的真傳承師（客卿等假教官不要傳進來） */
    readonly teachers: readonly AcademyBurstSourceLike[];
    /** 孩子的先祖（不含已列為傳承師者） */
    readonly grands: readonly AcademyBurstSourceLike[];
    /** 學府世界種子（rng.issueSeed 簽發的字串） */
    readonly worldSeed: string;
    readonly childId: string;
    /** 入學回合；用來組孩子鍵 childId#admissionTurn */
    readonly admissionTurn: number;
    /** 爆發方針；沒有玩家選擇時預設 steady */
    readonly policy?: BurstPolicyId;
}

/** 屬性同分時依此順序取第一個（與 AcademyMentorDef 的專長取法一致：武勇、智略、統率、政務、魅力） */
const BURST_STAT_ORDER: readonly AcademyBurstStatKey[] = ['str', 'int', 'lea', 'pol', 'cha'];

/** 取最高屬性當作該來源的爆發屬性（代替尚未定案的因子色→屬性表） */
function topBurstStatOf(stats: Readonly<Partial<Record<AcademyBurstStatKey, number>>>): AcademyBurstStatKey {
    let best: AcademyBurstStatKey = BURST_STAT_ORDER[0];
    let bestValue = nonNegInt(stats[best]);
    for (const key of BURST_STAT_ORDER) {
        const value = nonNegInt(stats[key]);
        if (value > bestValue) { best = key; bestValue = value; }
    }
    return best;
}

/** FNV-1a 32 位雜湊：同一世界種子＋孩子永遠得到同一個爆發種子（存檔重入結果相同） */
function burstSeedOf(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

function contributorOf(source: AcademyBurstSourceLike, role: BurstRole): BurstContributor {
    return {
        sourceId: source.sourceId,
        role,
        attr: topBurstStatOf(source.stats),
        // 第 9 章相性總修正尚未接入：先給 0（只影響觸發機率，不影響流程）
        compatTotal: 0,
        hasSecret: source.hasSecret === true,
    };
}

/**
 * 由傳承資料組出學府的爆發輸入。沒有任何傳承師或祖代時回傳 undefined（這一局不爆發、不寫欄位）。
 * 純函式：不讀存檔、不改傳入物件；同一輸入永遠得到同一輸出。
 */
export function buildAcademyLineageBurst(input: BuildAcademyLineageBurstInput): AcademyLineageBurstInput | undefined {
    const teachers = input.teachers.slice(0, LINEAGE_BURST_TEACHER_MAX).map((s) => contributorOf(s, 'teacher'));
    const grands = input.grands.slice(0, LINEAGE_BURST_GRAND_MAX).map((s) => contributorOf(s, 'grand'));
    const contributors = [...teachers, ...grands];
    if (contributors.length === 0) return undefined;
    return {
        policy: input.policy ?? 'steady',
        contributors,
        saveSeed: burstSeedOf(`${input.worldSeed}|${input.childId}`),
        childKey: `${input.childId}#${input.admissionTurn}`,
    };
}

/** 把爆發輸入掛到學府快照；沒有爆發輸入時原樣回傳（不長欄位，舊存檔行為不變） */
export function attachAcademyLineageBurst<T extends object>(snapshot: T, burst: AcademyLineageBurstInput | undefined): T {
    if (!burst) return snapshot;
    return { ...snapshot, lineageBurst: burst };
}

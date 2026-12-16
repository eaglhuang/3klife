// @spec-source → 學府「再入學」繼承設計 ngplus 方案一「屆次傳承」（12/12 雛型，待使用者選定方案）；PROG-2-11834
/**
 * AcademyCohortCarryover — 學府屆次傳承（純邏輯，不依賴 cc，尚未接畫面、未接入學流程）。
 *
 * 入學時只讀「前一屆」結業摘要（稱號評級、師恩等級、最高羈絆教官），換成一次性起跑加成：
 * - 評級 → 免費購買券／初始心情（gradeRewards）。
 * - 師恩等級 → 最高羈絆教官的起始羈絆加成（mentorBondStart），上限沿用師恩 perMentorBondCap。
 * - 起跑禮物數不超過 maxCarryoverSlots，依 slotPriority 取捨；只看上一屆，不累積（防雪球）。
 * - Feature flag：academy-cohort-carryover.json 的 enabled，預設 false；關閉時一律回空加成。
 * - 數值全在 JSON，不改評級門檻。
 *
 * Unity 對照：像一個只讀設定的純計算器，輸入上一屆成績單，輸出一張起跑禮物清單。
 */
import rawConfig from '../../../../resources/data/academy-cohort-carryover.json';
import { ACADEMY_MENTOR_GRATITUDE_CONFIG } from './AcademyMentorGratitude';
import { clampMood } from './AcademyGrowthRules';
import type { AcademyStateSnapshot } from './AcademyTypes';

export type CarryoverSlotKind = 'mentorBond' | 'freeBuyTickets' | 'startMood';

export interface AcademyCohortCarryoverConfig {
    schemaVersion: number;
    /** feature flag：預設 false */
    enabled: boolean;
    maxCarryoverSlots: number;
    slotPriority: readonly CarryoverSlotKind[];
    gradeRewards: Readonly<Record<string, { freeBuyTickets: number; startMood: number }>>;
    mentorBondStart: readonly { level: number; bond: number }[];
    bondStartCap: number;
}

/** 前一屆結業摘要，預計存進學府存檔 lastGraduate（舊檔缺欄位為 null）。 */
export interface AcademyLastGraduate {
    titleId: string;
    /** S／A／B／C */
    grade: string;
    mentorGratitudeLevel: number;
    /** 羈絆最高的教官；沒有則為 null */
    topMentorId: string | null;
}

export interface AcademyCohortCarryover {
    /** 來源稱號 id；沒有加成時為 null */
    sourceTitleId: string | null;
    freeBuyTickets: number;
    startMood: number;
    mentorBond: { mentorId: string; bond: number } | null;
}

export interface AcademyEnrollStartState {
    mood: number;
    freeBuyTickets: number;
    /** mentorId → 羈絆 */
    mentorBonds: Record<string, number>;
}

export const ACADEMY_COHORT_CARRYOVER_CONFIG = rawConfig as unknown as AcademyCohortCarryoverConfig;

export const EMPTY_COHORT_CARRYOVER: Readonly<AcademyCohortCarryover> = Object.freeze({
    sourceTitleId: null,
    freeBuyTickets: 0,
    startMood: 0,
    mentorBond: null,
});

function nonNegInt(v: unknown): number {
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/** 屆次傳承是否開啟（feature flag，預設關）。 */
export function isCohortCarryoverEnabled(config: AcademyCohortCarryoverConfig = ACADEMY_COHORT_CARRYOVER_CONFIG): boolean {
    return config.enabled === true;
}

/** 從存檔欄位還原前一屆摘要；缺欄位或格式壞掉回 null，不拋錯。 */
export function readLastGraduate(raw: unknown): AcademyLastGraduate | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.titleId !== 'string' || r.titleId.length === 0) return null;
    if (typeof r.grade !== 'string' || r.grade.length === 0) return null;
    const topMentorId = typeof r.topMentorId === 'string' && r.topMentorId.length > 0 ? r.topMentorId : null;
    return {
        titleId: r.titleId,
        grade: r.grade,
        mentorGratitudeLevel: nonNegInt(r.mentorGratitudeLevel),
        topMentorId,
    };
}

/**
 * 由前一屆結業摘要算起跑加成。輸入不會被改動；同輸入必同輸出。
 * 未開啟、沒有前一屆、評級不認得時回空加成。
 */
export function computeCohortCarryover(
    prevRecord: AcademyLastGraduate | null | undefined,
    config: AcademyCohortCarryoverConfig = ACADEMY_COHORT_CARRYOVER_CONFIG,
): AcademyCohortCarryover {
    if (!isCohortCarryoverEnabled(config)) return { ...EMPTY_COHORT_CARRYOVER };
    const prev = readLastGraduate(prevRecord);
    if (!prev) return { ...EMPTY_COHORT_CARRYOVER };

    const reward = config.gradeRewards[prev.grade];
    const bondRule = config.mentorBondStart.find((r) => r.level === prev.mentorGratitudeLevel);
    const candidates: Record<CarryoverSlotKind, boolean> = {
        mentorBond: !!bondRule && nonNegInt(bondRule.bond) > 0 && prev.topMentorId !== null,
        freeBuyTickets: !!reward && nonNegInt(reward.freeBuyTickets) > 0,
        startMood: !!reward && nonNegInt(reward.startMood) > 0,
    };

    const out: AcademyCohortCarryover = { ...EMPTY_COHORT_CARRYOVER };
    let slots = nonNegInt(config.maxCarryoverSlots);
    for (const kind of config.slotPriority) {
        if (slots <= 0) break;
        if (!candidates[kind]) continue;
        slots -= 1;
        if (kind === 'mentorBond' && bondRule && prev.topMentorId) {
            const cap = Math.min(nonNegInt(config.bondStartCap), ACADEMY_MENTOR_GRATITUDE_CONFIG.perMentorBondCap);
            out.mentorBond = { mentorId: prev.topMentorId, bond: Math.min(nonNegInt(bondRule.bond), cap) };
        } else if (kind === 'freeBuyTickets' && reward) {
            out.freeBuyTickets = nonNegInt(reward.freeBuyTickets);
        } else if (kind === 'startMood' && reward) {
            out.startMood = nonNegInt(reward.startMood);
        }
    }
    const any = out.freeBuyTickets > 0 || out.startMood > 0 || out.mentorBond !== null;
    out.sourceTitleId = any ? prev.titleId : null;
    return out;
}

/**
 * 入學時套用起跑加成，回傳新狀態（不改輸入）。
 * 教官羈絆加在既有值上，並以 bondStartCap 與師恩 perMentorBondCap 封頂。
 */
export function applyCarryoverAtEnroll(
    state: Readonly<AcademyEnrollStartState>,
    carryover: Readonly<AcademyCohortCarryover>,
    config: AcademyCohortCarryoverConfig = ACADEMY_COHORT_CARRYOVER_CONFIG,
): AcademyEnrollStartState {
    const next: AcademyEnrollStartState = {
        mood: state.mood + nonNegInt(carryover.startMood),
        freeBuyTickets: state.freeBuyTickets + nonNegInt(carryover.freeBuyTickets),
        mentorBonds: { ...state.mentorBonds },
    };
    if (carryover.mentorBond) {
        const cap = Math.min(nonNegInt(config.bondStartCap), ACADEMY_MENTOR_GRATITUDE_CONFIG.perMentorBondCap);
        const id = carryover.mentorBond.mentorId;
        const cur = nonNegInt(next.mentorBonds[id]);
        next.mentorBonds[id] = Math.min(cap, cur + nonNegInt(carryover.mentorBond.bond));
    }
    return next;
}

/**
 * 入學快照套用上一屆加成（只動心情與最高羈絆教官的羈絆；免費購買券涉及商業化，一律不給）。
 * 旗標關閉、沒有上一屆或存檔欄位壞掉時，原樣回傳同一個快照物件。輸入不會被改動。
 */
export function applyLastGraduateToSnapshot(
    snap: AcademyStateSnapshot,
    rawLastGraduate: unknown,
    config: AcademyCohortCarryoverConfig = ACADEMY_COHORT_CARRYOVER_CONFIG,
): AcademyStateSnapshot {
    if (!isCohortCarryoverEnabled(config)) return snap;
    const carry = computeCohortCarryover(readLastGraduate(rawLastGraduate), config);
    if (carry.startMood <= 0 && !carry.mentorBond) return snap;
    const applied = applyCarryoverAtEnroll(
        { mood: clampMood(snap.mood), freeBuyTickets: 0, mentorBonds: { ...(snap.schoolMentorBond ?? {}) } },
        { ...carry, freeBuyTickets: 0 },
        config,
    );
    return { ...snap, mood: clampMood(applied.mood), schoolMentorBond: applied.mentorBonds };
}

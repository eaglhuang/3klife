/**
 * PrisonActions — 監獄裡的俘虜招降與釋放（純邏輯，不依賴 cc）
 *
 * 招降：成功率 = 基礎 + 每次探望加成（有上限）− 忠誠 × 懲罰係數，夾在 [min, max]。
 *       失敗後進入冷卻，冷卻期間不能再談。
 * 釋放：移出監獄，對方勢力好感提高（好感寫回 RivalNations，由 GameSession 負責）。
 * 所有數值在 assets/resources/data/prison-actions.json。
 */
import actionsCfg from '../../../resources/data/prison-actions.json';
import { DEFAULT_TARGET_LOYALTY } from './PrisonerOfWar';

export interface RecruitConfig {
    readonly basePercent: number;
    readonly perVisitPercent: number;
    readonly visitBonusCap: number;
    readonly loyaltyPenaltyPerPoint: number;
    readonly affectionPercentPerPoint: number;
    readonly minPercent: number;
    readonly maxPercent: number;
    readonly failCooldownSeasons: number;
}

export interface ReleaseConfig {
    readonly relationGain: number;
}

export type PrisonGift = 'wine' | 'book' | 'clothes';
export const PRISON_GIFTS: readonly PrisonGift[] = ['wine', 'book', 'clothes'];

export interface VisitConfig {
    /** 每季每位俘虜最多探望次數（含送禮） */
    readonly seasonCap: number;
    readonly affectionCap: number;
    readonly gifts: Readonly<Record<PrisonGift, { readonly baseAffection: number }>>;
    /** 依俘虜性格（Loyal／Brave／Wise／Playful）對每種禮物的倍率 */
    readonly personalityMultiplier: Readonly<Record<string, Readonly<Record<PrisonGift, number>>>>;
}

export interface PrisonActionsConfig {
    readonly recruit: RecruitConfig;
    readonly release: ReleaseConfig;
    readonly visit: VisitConfig;
}

export const PRISON_ACTIONS: PrisonActionsConfig = actionsCfg as PrisonActionsConfig;

/** 監獄裡的俘虜招降所需的最少資料（舊存檔沒有 general 快照時不能招降） */
export interface ImprisonedRecruitInfo {
    readonly visits?: number;
    readonly loyalty?: number;
    readonly affection?: number;
    readonly general?: unknown;
    readonly recruitCooldownUntil?: number;
}

export type RecruitBlockReason = 'NO_GENERAL_DATA' | 'COOLDOWN';

/** 招降成功率（%）：基礎 + 探望加成（上限次數）+ 好感加成 − 忠誠懲罰，夾在 min~max */
export function recruitRateOf(info: ImprisonedRecruitInfo, cfg: RecruitConfig = PRISON_ACTIONS.recruit): number {
    const visits = Math.min(Math.max(0, Math.floor(info.visits ?? 0)), cfg.visitBonusCap);
    const loyalty = typeof info.loyalty === 'number' && Number.isFinite(info.loyalty) ? info.loyalty : DEFAULT_TARGET_LOYALTY;
    const affection = typeof info.affection === 'number' && Number.isFinite(info.affection) ? Math.max(0, info.affection) : 0;
    const raw = cfg.basePercent
        + visits * cfg.perVisitPercent
        + affection * cfg.affectionPercentPerPoint
        - loyalty * cfg.loyaltyPenaltyPerPoint;
    return Math.round(Math.min(cfg.maxPercent, Math.max(cfg.minPercent, raw)) * 10) / 10;
}

/** 從武將快照取性格代號（沒有就回 undefined，好感倍率當 1） */
export function personalityTypeOf(general: unknown): string | undefined {
    const p = (general as { personality?: { type?: unknown } } | undefined)?.personality;
    return typeof p?.type === 'string' ? p.type : undefined;
}

/** 這次送禮加多少好感：基礎值 × 性格倍率，四捨五入；沒送禮（undefined）為 0 */
export function affectionDeltaOf(personality: string | undefined, gift: PrisonGift | undefined, cfg: VisitConfig = PRISON_ACTIONS.visit): number {
    if (!gift) return 0;
    const base = cfg.gifts[gift]?.baseAffection ?? 0;
    const mult = (personality ? cfg.personalityMultiplier[personality]?.[gift] : undefined) ?? 1;
    return Math.round(base * mult);
}

/** 本季已探望次數（換季自動歸零） */
export function visitsThisSeasonOf(info: { visitSeason?: number; visitsThisSeason?: number }, nowSeason: number): number {
    if (info.visitSeason !== nowSeason) return 0;
    return Math.max(0, Math.floor(info.visitsThisSeason ?? 0));
}

export type VisitBlockReason = 'SEASON_CAP';

export interface PrisonVisitResult {
    readonly ok: boolean;
    readonly blockedBy: VisitBlockReason | null;
    /** 這次加的好感（沒送禮或被擋為 0） */
    readonly affectionDelta: number;
    /** 探望後的好感總數 */
    readonly affection: number;
    /** 俘虜性格代號（沒有就 undefined） */
    readonly personality?: string;
}

/** 探望能不能再來：本季次數達上限就擋 */
export function visitBlockReason(
    info: { visitSeason?: number; visitsThisSeason?: number },
    nowSeason: number,
    cfg: VisitConfig = PRISON_ACTIONS.visit,
): VisitBlockReason | null {
    return visitsThisSeasonOf(info, nowSeason) >= cfg.seasonCap ? 'SEASON_CAP' : null;
}

/** 現在能不能談招降；能談回 null，不能談回原因 */
export function recruitBlockReason(info: ImprisonedRecruitInfo, nowSeason: number): RecruitBlockReason | null {
    if (!info.general) return 'NO_GENERAL_DATA';
    if (typeof info.recruitCooldownUntil === 'number' && nowSeason < info.recruitCooldownUntil) return 'COOLDOWN';
    return null;
}

export interface RecruitRollResult {
    readonly ok: boolean;
    readonly rate: number;
    readonly roll: number;
    readonly blockedBy: RecruitBlockReason | null;
    /** 失敗時的冷卻截止季；成功或被擋時為 undefined */
    readonly cooldownUntil?: number;
}

/** 擲一次招降：被擋時不擲骰；失敗就寫入冷卻截止季 */
export function rollImprisonedRecruit(
    info: ImprisonedRecruitInfo,
    nowSeason: number,
    random: () => number,
    cfg: RecruitConfig = PRISON_ACTIONS.recruit,
): RecruitRollResult {
    const rate = recruitRateOf(info, cfg);
    const blockedBy = recruitBlockReason(info, nowSeason);
    if (blockedBy) return { ok: false, rate, roll: 0, blockedBy };
    const roll = Math.round(random() * 1000) / 10;
    if (roll < rate) return { ok: true, rate, roll, blockedBy: null };
    return { ok: false, rate, roll, blockedBy: null, cooldownUntil: nowSeason + cfg.failCooldownSeasons };
}

/** 關押時要記下的招降資料：武將快照、忠誠（有才記）、探望次數從 0 開始 */
export function imprisonSnapshotOf(target: unknown): { general: unknown; loyalty?: number; visits: number } {
    const obj = target && typeof target === 'object' ? (target as { loyalty?: unknown }) : undefined;
    const loyalty = typeof obj?.loyalty === 'number' && Number.isFinite(obj.loyalty) ? obj.loyalty : undefined;
    return {
        general: obj ? { ...(target as object) } : undefined,
        ...(loyalty !== undefined ? { loyalty } : {}),
        visits: 0,
    };
}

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
    readonly minPercent: number;
    readonly maxPercent: number;
    readonly failCooldownSeasons: number;
}

export interface ReleaseConfig {
    readonly relationGain: number;
}

export interface PrisonActionsConfig {
    readonly recruit: RecruitConfig;
    readonly release: ReleaseConfig;
}

export const PRISON_ACTIONS: PrisonActionsConfig = actionsCfg as PrisonActionsConfig;

/** 監獄裡的俘虜招降所需的最少資料（舊存檔沒有 general 快照時不能招降） */
export interface ImprisonedRecruitInfo {
    readonly visits?: number;
    readonly loyalty?: number;
    readonly general?: unknown;
    readonly recruitCooldownUntil?: number;
}

export type RecruitBlockReason = 'NO_GENERAL_DATA' | 'COOLDOWN';

/** 招降成功率（%）：基礎 + 探望加成（上限次數）− 忠誠懲罰，夾在 min~max */
export function recruitRateOf(info: ImprisonedRecruitInfo, cfg: RecruitConfig = PRISON_ACTIONS.recruit): number {
    const visits = Math.min(Math.max(0, Math.floor(info.visits ?? 0)), cfg.visitBonusCap);
    const loyalty = typeof info.loyalty === 'number' && Number.isFinite(info.loyalty) ? info.loyalty : DEFAULT_TARGET_LOYALTY;
    const raw = cfg.basePercent + visits * cfg.perVisitPercent - loyalty * cfg.loyaltyPenaltyPerPoint;
    return Math.round(Math.min(cfg.maxPercent, Math.max(cfg.minPercent, raw)) * 10) / 10;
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

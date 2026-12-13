// @spec-source → 生活技能最小練習小遊戲細則（包 5）；PROG-2-10555 每季練習次數（暫定值，見 life-skill-practice-mini.json）
/**
 * LifeSkillPracticeQuota.ts — 每位武將每季練習次數（純邏輯，不依賴 cc）
 *
 * 次數上限由 life-skill-practice-mini.json 的 quota 區段提供（暫定每位武將每季 3 次，之後由 Antigravity 調）。
 * 計數存在 lifeSkills 存檔的保留鍵 PRACTICE_QUOTA_SAVE_KEY 下，格式為 { season, counts }；
 * season 為「年-季」鍵，換季時計數整包歸零（惰性重置：讀取時發現季別不同即視為空）。
 */

import practiceJson from '../../../resources/data/life-skill-practice-mini.json';

export const PRACTICE_QUOTA_SAVE_KEY = '__practiceQuota';
export const DEFAULT_PRACTICE_QUOTA_PER_SEASON = 3;

export interface PracticeQuotaConfig {
    /** 每位武將每季可練習次數（至少 0） */
    readonly perGeneralPerSeason: number;
}

export interface PracticeQuotaState {
    /** 目前計數所屬的季別鍵（seasonKeyOf）；空字串表示尚未有紀錄 */
    readonly season: string;
    /** 武將 id → 本季已練習次數 */
    readonly counts: Readonly<Record<string, number>>;
}

export function parsePracticeQuotaConfig(raw: unknown): PracticeQuotaConfig {
    const n = raw && typeof raw === 'object' ? (raw as { perGeneralPerSeason?: unknown }).perGeneralPerSeason : undefined;
    const v = typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : DEFAULT_PRACTICE_QUOTA_PER_SEASON;
    return { perGeneralPerSeason: v };
}

/** 目前設定的每季次數（來自 life-skill-practice-mini.json 的 quota） */
export const PRACTICE_QUOTA_CFG: PracticeQuotaConfig = parsePracticeQuotaConfig((practiceJson as { quota?: unknown }).quota);

export function emptyPracticeQuota(): PracticeQuotaState {
    return { season: '', counts: {} };
}

export function seasonKeyOf(year: number, season: number): string {
    return `${year}-${season}`;
}

/** 讀取存檔欄位；格式不符一律視為空（不丟錯，避免壞檔卡住遊戲）。 */
export function normalizePracticeQuota(raw: unknown): PracticeQuotaState {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyPracticeQuota();
    const r = raw as { season?: unknown; counts?: unknown };
    if (typeof r.season !== 'string' || !r.counts || typeof r.counts !== 'object' || Array.isArray(r.counts)) return emptyPracticeQuota();
    const counts: Record<string, number> = {};
    for (const [k, v] of Object.entries(r.counts as Record<string, unknown>)) {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) counts[k] = Math.floor(v);
    }
    return { season: r.season, counts };
}

/** 本季該武將剩餘次數；季別不同視為已換季（計數歸零）。 */
export function practiceRemaining(
    state: PracticeQuotaState, seasonKey: string, generalId: string, cfg: PracticeQuotaConfig,
): number {
    const used = state.season === seasonKey ? (state.counts[generalId] ?? 0) : 0;
    return Math.max(0, cfg.perGeneralPerSeason - used);
}

export interface ConsumeQuotaResult {
    ok: boolean;
    state: PracticeQuotaState;
}

/** 扣一次練習次數；次數用盡或武將 id 為空則 ok=false，state 原樣回傳。 */
export function consumePracticeQuota(
    state: PracticeQuotaState, seasonKey: string, generalId: string, cfg: PracticeQuotaConfig,
): ConsumeQuotaResult {
    if (!generalId) return { ok: false, state };
    if (practiceRemaining(state, seasonKey, generalId, cfg) <= 0) return { ok: false, state };
    const base = state.season === seasonKey ? state.counts : {};
    const used = (base[generalId] ?? 0) + 1;
    return { ok: true, state: { season: seasonKey, counts: { ...base, [generalId]: used } } };
}

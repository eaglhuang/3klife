/**
 * LifeWorkQuota — 每位武將每季打工次數的存檔格式（使用者 12/23 核准）。
 * 存在 lifeSkills 的保留鍵下，格式與練習次數相同：{ season, counts }；可省略，舊存檔沒有就當這季沒打過工。
 */
import workJson from '../../../../resources/data/life-work-jobs.json';
import { normalizePracticeQuota } from '../LifeSkillPracticeQuota';
import type { PracticeQuotaState } from '../LifeSkillPracticeQuota';

export const WORK_QUOTA_SAVE_KEY = '__workQuota';

/** 讀存檔：壞值當作沒打過，超過上限就修到上限 */
export function normalizeWorkQuota(raw: unknown, max: number = workJson.perSeason): PracticeQuotaState {
    const q = normalizePracticeQuota(raw);
    const counts: Record<string, number> = {};
    for (const id of Object.keys(q.counts)) if (q.counts[id] > 0) counts[id] = Math.min(max, q.counts[id]);
    return { season: q.season, counts };
}

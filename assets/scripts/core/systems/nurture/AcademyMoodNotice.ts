// @spec-source → 學府培育心情低落提示（flow 總覽 39 號：心情欄已有、提示條未做，PM 提案，待校準）
/**
 * AcademyMoodNotice — 心情低落提示的判定（純邏輯，不依賴 cc，不接畫面）。
 *
 * - 心情落在最低分段（academy-growth-rules.json 的 LOW）時顯示提示條。
 * - 同時帶出連續訓練回合數：達 fatigue 的 warnAfterTrainingTurns 時，文案建議「歇一回合」即可恢復。
 * - 目前收益倍率直接讀 moodGainPct，不另存。
 */
import { clampMood, moodGainPct, moodTierOf } from './AcademyGrowthRules';
import { ACADEMY_MOOD_STAGES, moodStageGainPct } from './AcademyMood';
import { ACADEMY_FATIGUE_RULES } from './AcademyFatigue';

/** 心情低落的分段 id（對應 academy-growth-rules.json mood.tiers）。 */
export const MOOD_NOTICE_LOW_TIER_ID = 'LOW';
/** 五段心情中需要提示的兩段（不調、絕不調）。 */
export const MOOD_NOTICE_TIER_IDS: readonly string[] = [MOOD_NOTICE_LOW_TIER_ID, 'VERY_LOW'];

export interface MoodNotice {
    /** 是否顯示提示條 */
    readonly show: boolean;
    /** 目前心情分段 id */
    readonly tierId: string;
    /** 目前訓練收益百分比（120 = ×1.20） */
    readonly gainPct: number;
    /** 連續訓練回合數（呼叫端傳入） */
    readonly consecutiveTraining: number;
    /** 是否建議歇息（連練已達 warn 門檻） */
    readonly suggestRest: boolean;
}

/**
 * 待機台詞是否取「低落」一句：低落（LOW）與極低（VERY_LOW）都取低落台詞。
 * 極低沒有專屬台詞，所以範圍與提示條相同（MOOD_NOTICE_TIER_IDS）。
 * 分段 id 是大寫（academy-growth-rules.json），不可用小寫 'low' 比。
 */
export function isMoodLowTier(mood: number | undefined): boolean {
    return MOOD_NOTICE_TIER_IDS.indexOf(moodTierOf(mood).id) >= 0;
}

/**
 * 判定心情提示。mood 缺值時依 AcademyGrowthRules 視為初始值；consecutiveTraining 小於 0 視為 0。
 */
export function moodNotice(mood: number | undefined, consecutiveTraining: number): MoodNotice {
    const tier = moodTierOf(mood);
    const consecutive = Number.isFinite(consecutiveTraining) && consecutiveTraining > 0 ? Math.floor(consecutiveTraining) : 0;
    return {
        show: MOOD_NOTICE_TIER_IDS.indexOf(tier.id) >= 0,
        tierId: tier.id,
        gainPct: ACADEMY_MOOD_STAGES.enabled ? moodStageGainPct(clampMood(mood)) : moodGainPct(mood),
        consecutiveTraining: consecutive,
        suggestRest: consecutive >= ACADEMY_FATIGUE_RULES.warnAfterTrainingTurns,
    };
}

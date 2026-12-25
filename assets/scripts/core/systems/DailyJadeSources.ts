// @spec-source → 總PM 12/22 裁定：教官卡抽價 150 靈玉、免費玩家每天約 175 靈玉（審查-1222/靈玉收支.md）
/**
 * DailyJadeSources — 每日靈玉（錢包鍵 gems）的免費來源：該領哪個獎勵套件、何時領（純函式，不依賴 cc）。
 *
 * 金額在 reward-config.json 的 BUNDLE_DAILY_JADE_*，入帳走 reward.claim（grantKey 冪等：同一天重開、改時間、連點都只入帳一次）。
 * 做法同 SupportTicketSources；連續登入天數沿用 LoginStreak，不新增任何存檔欄位。
 */
import dailyJadeData from '../../../resources/data/daily-jade.json';
import type { SupportTicketClaim } from './SupportTicketSources';

export interface DailyJadeConfig {
    enabled: boolean;
    /** 有遊戲伺服器位址（連線模式）時先不發：伺服器抽卡會用伺服器餘額覆蓋本機 gems */
    skipWhenServerLinked: boolean;
    login: { bundleId: string; amount: number };
    streak: { bundleId: string; period: number; amount: number };
    /** 每天第一次完成出巡任務 */
    outingFirst: { enabled: boolean; bundleId: string; amount: number; retreatBundleId: string; retreatAmount: number };
}

export const DAILY_JADE_CONFIG: Readonly<DailyJadeConfig> = Object.freeze({
    enabled: dailyJadeData.enabled,
    skipWhenServerLinked: dailyJadeData.skipWhenServerLinked,
    login: dailyJadeData.login,
    streak: dailyJadeData.streak,
    outingFirst: dailyJadeData.outingFirst,
});

/** 套件對應的靈玉量（入帳提示用）；不認識的套件回 0 */
export function dailyJadeAmountOf(bundleId: string, config: Readonly<DailyJadeConfig> = DAILY_JADE_CONFIG): number {
    if (bundleId === config.login.bundleId) return config.login.amount;
    if (bundleId === config.streak.bundleId) return config.streak.amount;
    if (bundleId === config.outingFirst.bundleId) return config.outingFirst.amount;
    if (bundleId === config.outingFirst.retreatBundleId) return config.outingFirst.retreatAmount;
    return 0;
}

/** 這次登入該領的靈玉套件：每天登入一份；連續登入每滿 period 天再加一份。day 是 UTC+8 日期字串（loginDayOf） */
export function dailyJadeClaims(consecutiveDays: number, day: string, config: Readonly<DailyJadeConfig> = DAILY_JADE_CONFIG): SupportTicketClaim[] {
    if (!config.enabled || !(consecutiveDays > 0)) return [];
    const claims: SupportTicketClaim[] = [
        { bundleId: config.login.bundleId, grantKey: `daily-jade:login:${day}`, source: { kind: 'login', ref: day } },
    ];
    if (config.streak.period > 0 && consecutiveDays % config.streak.period === 0) {
        claims.push({ bundleId: config.streak.bundleId, grantKey: `daily-jade:streak:${day}`, source: { kind: 'login', ref: day } });
    }
    return claims;
}

/** 每天第一次完成出巡任務：回一份套件（同日重送由 grantKey 擋）；關閉回 null。day 是 UTC+8 日期字串。撤退（retreated）改回七成套件，grantKey 相同 */
export function dailyOutingJadeClaim(day: string, config: Readonly<DailyJadeConfig> = DAILY_JADE_CONFIG, retreated = false): SupportTicketClaim | null {
    if (!config.enabled || !config.outingFirst.enabled) return null;
    const bundleId = retreated ? config.outingFirst.retreatBundleId : config.outingFirst.bundleId;
    return { bundleId, grantKey: `daily-jade:outing:${day}`, source: { kind: 'outing', ref: day } };
}

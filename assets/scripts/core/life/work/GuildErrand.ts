/**
 * GuildErrand — 第一年春、夏的行會雜差（純邏輯，不依賴 cc）。
 * 只有第一年改造流程存檔開放；工錢是家族銀兩（首次發薪前私房錢還不能入帳），固定金額。
 * 整隊每季只能做一次；完成判斷：guildErrandDone(session.lifeWorkQuota, 本季鍵)。
 * 記在既有打工次數表的 mkt_guild 鍵下，不加存檔欄位。
 */
export const GUILD_VENUE_ID = 'mkt_guild';

/** 這一季的雜差做過了沒 */
export function guildErrandDone(quota: { season: string; counts: Readonly<Record<string, number>> }, seasonKey: string): boolean {
    return quota.season === seasonKey && (quota.counts[GUILD_VENUE_ID] ?? 0) > 0;
}

const SILVER_BY_SEASON: Readonly<Record<number, number>> = { 1: 15, 2: 20 };

/** 這一季行會雜差付多少銀兩；null＝沒有雜差 */
export function guildErrandSilver(firstYearRework: boolean, season: number): number | null {
    return firstYearRework ? SILVER_BY_SEASON[season] ?? null : null;
}

/**
 * TeaBrewWiring — 泡茶和遊戲之間的接線。不加存檔欄位：次數記在現有 lifeStreetDay（當季）。
 * 獎勵（skillExp／shopAffinity）照資料檔帶出去；遊戲裡還沒有 tea_brew 技能與茶館好感欄位，呼叫端不給就只顯示。
 */
import type { LifeStreetDaySave } from '../../core/life/LifeStreetDay';
import type { TeaBrewConfig, TeaReward } from '../../core/systems/life/TeaBrewing';

/** lifeStreetDay.visits 的鍵（不是街景人物） */
export const TEA_BREW_VISITOR = '__tea_brew';
/** 本季泡茶好感已經給出去的記號（同一個現有欄位，不是街景人物） */
export const TEA_FRIEND_VISITOR = '__tea_friend';

export interface TeaBrewSessionPort {
    season(): number;
    lifeStreetDay(season: number): LifeStreetDaySave;
    recordLifeStreetVisit(season: number, id: string, venue: string, count: number): void;
}

export function teaBrewCount(port: TeaBrewSessionPort, cfg: TeaBrewConfig): number {
    return port.lifeStreetDay(port.season()).visits[TEA_BREW_VISITOR]?.[cfg.shopId] ?? 0;
}

/** 新手保底：只有開場那一季（第 0 季）的第一杯算第一次（沒有欄位可記「這輩子泡過沒」） */
export function teaBrewIsFirst(port: TeaBrewSessionPort, cfg: TeaBrewConfig): boolean {
    return port.season() === 0 && teaBrewCount(port, cfg) === 0;
}

export function recordTeaBrew(port: TeaBrewSessionPort, cfg: TeaBrewConfig, reward: TeaReward, grant?: (reward: TeaReward) => void): void {
    port.recordLifeStreetVisit(port.season(), TEA_BREW_VISITOR, cfg.shopId, teaBrewCount(port, cfg) + 1);
    grant?.(reward);
}

/** 好感來源名（FriendshipService.add 的 reason；不在劇情例外名單，會吃每季 20 上限） */
export const TEA_BREW_REASON = 'tea_brew';

/** 本季泡茶好感的結果：granted 已加；no-guest 店裡沒人，機會留著；used 本季已給過 */
export type TeaSeasonOutcome = 'granted' | 'no-guest' | 'used';

/**
 * 每季一次的泡茶好感（不分好壞喝法）：在場每位武將各加 cfg.seasonFriendship。
 * 店裡沒人時不算用掉，下次有人在再給；給過的記號放現有 lifeStreetDay（不加存檔欄位）。
 * add 由呼叫端傳入（遊戲端走 FriendshipService.add，每季上限在那裡夾住）。
 */
export function teaSeasonFriendship(
    port: TeaBrewSessionPort,
    cfg: TeaBrewConfig,
    guestIds: readonly string[],
    add: (generalId: string, delta: number, reason: string) => number,
): TeaSeasonOutcome {
    const season = port.season();
    if ((port.lifeStreetDay(season).visits[TEA_FRIEND_VISITOR]?.[cfg.shopId] ?? 0) > 0) return 'used';
    if (guestIds.length === 0) return 'no-guest';
    const delta = cfg.seasonFriendship ?? 0;
    for (const id of guestIds) if (delta > 0) add(id, delta, TEA_BREW_REASON);
    port.recordLifeStreetVisit(season, TEA_FRIEND_VISITOR, cfg.shopId, 1);
    return 'granted';
}

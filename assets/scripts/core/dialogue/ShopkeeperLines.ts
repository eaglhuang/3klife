// @spec-source → 市井大街店主開口（PROG-2-12457 第二批）
/**
 * ShopkeeperLines — 進店時店主先說一句的職業對照
 *
 * 店家 venueId → 路人台詞職業（data/dialogue/npc-pool）。書肆沒有對應職業，先用 student；
 * 雜貨鋪不在名單內，進店不說話。台詞本身走 PasserbyLineService（同一人最近 3 句不重複）。
 */
import type { PasserbySpeaker } from './PasserbyLineService';

const SHOP_OCCUPATION: Readonly<Record<string, string>> = {
    mkt_smithy: 'blacksmith',
    mkt_teahouse: 'teahouse_keeper',
    mkt_pharmacy: 'herb_shop',
    mkt_tavern: 'tavern_owner',
    mkt_bookshop: 'student',
};

/** 這家店的店主職業；沒有店主（或不在名單）回 null */
export function shopkeeperOccupation(venueId: string): string | null {
    return SHOP_OCCUPATION[venueId] ?? null;
}

/** 店主的說話者：同一家店固定同一人（id 由店家決定），性格固定取 0 */
export function shopkeeperSpeaker(venueId: string): PasserbySpeaker | null {
    const occupation = shopkeeperOccupation(venueId);
    return occupation ? { id: `shop:${venueId}`, occupation, seed: 0 } : null;
}

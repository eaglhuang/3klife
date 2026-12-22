// @spec-source → 共用框架總綱規格書 (doc_spec_1182) §5.3 命令路由、§5.5 權威原則；生活經濟落差表第 5／6 項；PROG-2-10883
/**
 * MarketCommands — 掛單命令（market.list.sell／market.list.query；market.list.add 已移除，見下）在本機 adapter 的處理器。
 *
 * 掛單表與府庫、武將個人錢包的寫入都在這層完成（經 MarketListingStore 純函式判定），宿主（GameSession）只提供讀寫點。
 * 業務拒絕（重複 id、已成交、自買、餘額不足）不丟例外，回 result.ok=false 與 reason，狀態不變。
 * 格式錯誤（欄位缺漏、型別不對）丟 INVALID_SCHEMA。
 */
import type { MarketListing, EconomySaveSlice } from '../../shared-base/SharedBaseTypes';
import { ApiError } from '../../../shared/api/ApiErrors';
import { sellMarketListing } from '../../economy/MarketListingStore';
import type { EconomyWalletParams } from '../../economy/EconomyWalletModel';
import type { LocalApiAdapter } from './LocalApiAdapter';

export interface MarketHost {
    /** 目前掛單表（唯讀快照）。 */
    listings(): readonly MarketListing[];
    /** 整表寫回（由宿主負責存檔）。 */
    setListings(next: MarketListing[]): void;
    /** 目前經濟分區（府庫＋個人錢包）。 */
    economy(): EconomySaveSlice;
    /** 整區寫回。 */
    setEconomy(next: EconomySaveSlice): void;
    /** 分帳參數（EconomyWalletParams，取自 economy-wallet.provisional.json）。 */
    walletParams(): EconomyWalletParams;
    /** 目前季序（上架季數、成交季數）。 */
    currentSeason(): number;
}

function requireString(value: unknown, field: string): string {
    if (typeof value !== 'string' || value.length === 0) throw new ApiError('INVALID_SCHEMA', `${field} 不可為空`);
    return value;
}

function requireCount(value: unknown, field: string): number {
    if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) throw new ApiError('INVALID_SCHEMA', `${field} 必須為正整數`);
    return value;
}

export function registerMarketCommands(adapter: LocalApiAdapter, getHost: () => MarketHost | null): void {
    const hostOrThrow = (): MarketHost => {
        const host = getHost();
        if (!host) throw new ApiError('MAINTENANCE', '掛單宿主尚未綁定');
        return host;
    };

    // 注意：不登錄 market.list.add。掛單只由季末自動掛單（GameSession，先經 item.consume 扣貨）寫入，
    // 外部命令若能直接上架，會繞過扣貨與賣家持貨驗證（偽造掛單）。

    // 成交一筆掛單：買方扣款，府庫八成、賣家兩成（EconomyWalletParams.saleTreasuryShare）。
    adapter.register('market.list.sell', (args) => {
        const host = hostOrThrow();
        const eventId = requireString(args.eventId, 'eventId');
        const sold = sellMarketListing({
            listings: host.listings(),
            economy: host.economy(),
            params: host.walletParams(),
            listingId: requireString(args.listingId, 'listingId'),
            buyerId: requireString(args.buyerId, 'buyerId'),
            settledSeason: host.currentSeason(),
            eventId,
            timestamp: typeof args.timestamp === 'number' ? args.timestamp : Date.now(),
        });
        if (!sold.ok) return { result: { ok: false, reason: sold.reason } };
        host.setEconomy(sold.economy);
        host.setListings(sold.listings);
        return {
            result: { ok: true, price: sold.price, treasuryPart: sold.treasuryPart, sellerPart: sold.sellerPart, taxPart: sold.taxPart },
            events: [{ evt: 'market.listingSettled', data: { listingId: requireString(args.listingId, 'listingId') } }],
        };
    });

    // 未成交掛單清單（唯讀）。
    adapter.register('market.list.query', () => {
        const host = hostOrThrow();
        const all = host.listings();
        const open = all.filter((listing) => listing.settledAt === null).map((listing) => ({ ...listing }));
        // settled：已成交掛單（市集看板算當季成交摘要用）；season：目前季序
        const settled = all.filter((listing) => listing.settledAt !== null).map((listing) => ({ ...listing }));
        return { result: { listings: open, settled, season: host.currentSeason() } };
    });
}

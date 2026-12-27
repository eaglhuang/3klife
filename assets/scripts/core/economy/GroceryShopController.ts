/**
 * GroceryShopController — 雜貨鋪買賣的交易控制（純邏輯，不 import cc）
 *
 * 負責把 GroceryShopModel 接上副作用，順序固定：
 *  - 買：先 model 扣銀兩（wallet.spend）→ 再 grantItem（物品入庫）；入庫失敗就退回銀兩，整筆不成交；
 *  - 賣：先 model 入帳（wallet.credit）→ 再 removeWork（從帳本移除）；移除失敗就扣回銀兩，整筆不成交；
 *  - 存檔：每筆成交後呼叫 setSave；本類別不寫檔。
 * 玩家賣作品的銀兩只進玩家錢包，不碰武將市場的「金＝府庫」。
 */
import { withSavesHeld } from '../systems/SavesHeld';
import {
    buyGrocery, GROCERY_CURRENCY, GroceryMarketSave, GroceryShopConfig, GroceryWalletPort, quoteSeasonal, sellWork,
    findGroceryItem, GroceryBuyFilter, matchesBuyFilter,
} from './GroceryShopModel';
import type { SeasonalPriceConfig } from './SeasonalPriceDrift';
import { festivalSpecials, stockForSeason, type FestivalHit } from './GroceryStock';

export interface GroceryWorkView {
    readonly uid: string;
    readonly recipeId: string;
    readonly quality: string;
    readonly heirloom: boolean;
}

export interface GroceryShopDeps {
    readonly cfg: GroceryShopConfig;
    readonly seasonCfg: SeasonalPriceConfig;
    readonly wallet: GroceryWalletPort;
    readonly season: () => number;
    readonly getSave: () => GroceryMarketSave;
    readonly setSave: (save: GroceryMarketSave) => void;
    /** 物品入庫（呼叫端走 item.grant）；回 false 或拋錯表示放不下，買入會退回銀兩 */
    readonly grantItem: (itemId: string, count: number) => boolean | Promise<boolean>;
    /** 買入期間壓住存檔：銀兩和貨寫在同一筆 */
    readonly holdActionSaves?: () => () => Promise<void>;
    /** 從帳本移除作品；傳家寶或不存在回 false */
    readonly removeWork: (uid: string) => boolean;
    readonly works: () => readonly GroceryWorkView[];
    /** 今天的節慶（無則回 null）；只影響特價，不影響進貨 */
    readonly festival?: () => FestivalHit | null;
}

export interface GroceryBuyRow { readonly itemId: string; readonly nameKey: string; readonly price: number; readonly arrow: string; readonly special: boolean }
export interface GroceryWorkRow { readonly uid: string; readonly recipeId: string; readonly quality: string; readonly price: number; readonly arrow: string; readonly sellable: boolean }

export type GroceryShopOutcome =
    | { readonly ok: true; readonly amount: number }
    | { readonly ok: false; readonly reason: 'bad-count' | 'unknown-item' | 'insufficient' | 'heirloom' | 'bad-config' | 'unknown-quality' | 'grant-failed' | 'work-missing' | 'out-of-stock' };

export const GROCERY_PRACTICE_SKILL_ID = 'tofu';

export class GroceryShopController {
    public constructor(private readonly _d: GroceryShopDeps) {}

    public get silver(): number { return this._d.wallet.balance(GROCERY_CURRENCY); }

    /** 今日上架與節慶特價（由季節與節慶即時算出，不存檔）。 */
    private _shelf(): { stock: string[]; specials: string[]; rate: number } {
        const season = this._d.season();
        const stock = stockForSeason(this._d.cfg, season);
        const sp = festivalSpecials(this._d.cfg, stock, this._d.festival?.() ?? null);
        return { stock, specials: [...sp.itemIds], rate: sp.rate };
    }

    public buyRows(filter?: GroceryBuyFilter): GroceryBuyRow[] {
        const save = this._d.getSave();
        const season = this._d.season();
        const shelf = this._shelf();
        return this._d.cfg.items.filter((item) => shelf.stock.includes(item.itemId) && matchesBuyFilter(item, filter)).map((item) => {
            const q = quoteSeasonal(item.itemId, item.basePrice, season, save, this._d.seasonCfg, this._d.cfg);
            const special = shelf.specials.includes(item.itemId) && shelf.rate < 1;
            const price = special ? Math.max(1, Math.round(q.price * shelf.rate)) : q.price;
            return { itemId: item.itemId, nameKey: item.nameKey, price, arrow: q.arrow, special };
        });
    }

    public sellRows(): GroceryWorkRow[] {
        const save = this._d.getSave();
        const season = this._d.season();
        return this._d.works().map((w) => {
            const base = this._d.cfg.workBasePrice[w.quality] ?? 0;
            const q = base > 0
                ? quoteSeasonal(`work:${w.recipeId}`, base, season, save, this._d.seasonCfg, this._d.cfg)
                : { price: 0, arrow: '' };
            return { uid: w.uid, recipeId: w.recipeId, quality: w.quality, price: q.price, arrow: q.arrow, sellable: !w.heirloom && base > 0 };
        });
    }

    /** 買入：先扣銀兩，等入庫確認成功才寫市場紀錄；入庫失敗或拋錯就把銀兩退回，不會扣了錢卻沒拿到東西 */
    public async buy(itemId: string, count: number): Promise<GroceryShopOutcome> {
        // 扣銀兩和入庫中間有等待：整段壓住存檔
        return withSavesHeld(this._d, () => this._buy(itemId, count));
    }

    private async _buy(itemId: string, count: number): Promise<GroceryShopOutcome> {
        if (!findGroceryItem(this._d.cfg, itemId)) return { ok: false, reason: 'unknown-item' };
        const shelf = this._shelf();
        const r = buyGrocery({
            cfg: this._d.cfg, seasonCfg: this._d.seasonCfg, wallet: this._d.wallet,
            save: this._d.getSave(), itemId, count, season: this._d.season(),
            inStock: shelf.stock, specialItemIds: shelf.specials, specialRate: shelf.rate,
        });
        if (!r.ok) return { ok: false, reason: r.reason };
        let granted = false;
        try { granted = await this._d.grantItem(itemId, count); } catch { granted = false; }
        if (!granted) {
            this._d.wallet.credit(GROCERY_CURRENCY, r.amount);
            return { ok: false, reason: 'grant-failed' };
        }
        this._d.setSave(r.save);
        return { ok: true, amount: r.amount };
    }

    public sell(uid: string): GroceryShopOutcome {
        const work = this._d.works().find((w) => w.uid === uid);
        if (!work) return { ok: false, reason: 'work-missing' };
        const r = sellWork({
            cfg: this._d.cfg, seasonCfg: this._d.seasonCfg, wallet: this._d.wallet,
            save: this._d.getSave(), work, season: this._d.season(),
        });
        if (!r.ok) return { ok: false, reason: r.reason };
        if (!this._d.removeWork(uid)) {
            this._d.wallet.spend(GROCERY_CURRENCY, r.amount);
            return { ok: false, reason: 'heirloom' };
        }
        this._d.setSave(r.save);
        return { ok: true, amount: r.amount };
    }
}

// @spec-source → 經濟系統 §道具定價（ECO-04）；PROG-2-12405 商城新畫面
/**
 * ShopChooseController — 商城新畫面（shop-choose）的流程（純邏輯，不依賴 cc）
 *
 * 一頁看完全部商品（最多 6 格）；點一格只是選中，右邊看說明，按「買 1 個」跳一次確認，
 * 確認「買下來」才扣錢發貨（取代舊畫面「同一列按兩次」）。
 * 錢不夠：金鈕灰掉寫「靈玉不夠」，並說還差多少。價格、功能、扣款發貨沿用 ItemShopPricing，這裡不改。
 * 貨幣（gems）一律叫「靈玉」；舊鍵的譯文是舊名稱，所以含貨幣名的句子改用 shopChoose.jade.* 鍵。
 *
 * texts / actives / enabled 的 key 等於 shop-choose-main(.portrait).json 節點 id（測試逐一比對）。
 */
import { canAffordOffer, ITEM_SHOP_OFFERS, purchaseShopOffer, type ShopOffer } from '../../core/systems/ItemShopPricing';
import { ITEM_ADMISSION_TOKEN, ITEM_JOB_CHANGE_ORDER, ITEM_LONGEVITY_PILL, ITEM_ORACLE_TOKEN } from '../../core/systems/ItemDef';
import { ITEM_DISPLAY_NAMES } from '../../core/systems/PlayerInventory';
import { offerEffectText, type ShopMainDeps } from './ShopMainController';

export const SHOP_TILE_SLOTS = 6;

/** 分頁列（傳承券／武將／道具／外觀），順序即按鈕 0..3 */
export const SHOP_TABS = ['voucher', 'general', 'item', 'appearance'] as const;
export type ShopTab = typeof SHOP_TABS[number];
/** 預設頁：現有六格是道具，沿用道具分類 */
export const SHOP_DEFAULT_TAB: ShopTab = 'item';
const SHOP_TAB_TEXT: Record<ShopTab, [string, string]> = {
    voucher: ['shopChoose.tab.voucher', '傳承券'],
    general: ['shopChoose.tab.general', '武將'],
    item: ['shopChoose.tab.item', '道具'],
    appearance: ['shopChoose.tab.appearance', '外觀'],
};

export interface ShopChooseView {
    selected: number;
    confirming: boolean;
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export interface ShopChooseDeps extends ShopMainDeps {
    translate?: (key: string, fallback: string, ...args: (string | number)[]) => string;
}

/** 道具圖還沒畫好前，用素色底加一個字（補、籤、學、職、壽）；之後有圖再換 */
export function itemGlyph(itemId: string): string {
    if (itemId === ITEM_ORACLE_TOKEN) return '籤';
    if (itemId === ITEM_ADMISSION_TOKEN) return '學';
    if (itemId === ITEM_JOB_CHANGE_ORDER) return '職';
    if (itemId === ITEM_LONGEVITY_PILL) return '壽';
    return '補';
}

/** shopChoose.jade.* 譯好前：非繁中先用舊鍵的譯文，繁中用內建的「靈玉」 */
export function shopChooseTranslator(i18n: { t(key: string): string; readonly currentLocale: string }): (key: string, fallback: string) => string {
    return (key, fallback) => {
        const text = i18n.t(key);
        if (text && text !== key) return text;
        const old = key.replace('.jade.', '.');
        const prior = old !== key && i18n.currentLocale !== 'zh-TW' ? i18n.t(old) : old;
        return prior && prior !== old ? prior : fallback;
    };
}

export class ShopChooseController {
    private readonly _offers: readonly Readonly<ShopOffer>[];
    private _selected = 0;
    private _confirming = false;
    private _busy = false;
    private _notice = '';
    private _tab: ShopTab = SHOP_DEFAULT_TAB;

    constructor(private readonly _deps: ShopChooseDeps) {
        this._offers = (_deps.offers ?? ITEM_SHOP_OFFERS).slice(0, SHOP_TILE_SLOTS);
    }

    get selected(): number { return this._selected; }
    get confirming(): boolean { return this._confirming; }
    get tab(): ShopTab { return this._tab; }

    open(): void {
        this._selected = 0;
        this._confirming = false;
        this._notice = '';
        this._tab = SHOP_DEFAULT_TAB;
    }

    /** 切分頁只換顯示的商品，選中格歸零；確認中或扣款中不能切 */
    selectTab(tab: ShopTab): boolean {
        if (this._busy || this._confirming || !SHOP_TABS.includes(tab)) return false;
        this._tab = tab;
        this._selected = 0;
        this._notice = '';
        return true;
    }

    /** 目前分頁顯示的商品；只有道具頁有商品，其餘分頁尚無上架 */
    private _visible(): readonly Readonly<ShopOffer>[] {
        return this._tab === 'item' ? this._offers : [];
    }

    select(index: number): boolean {
        if (this._busy || this._confirming || !this._visible()[index]) return false;
        this._selected = index;
        this._notice = '';
        return true;
    }

    /** 按「買 1 個」：夠錢才跳確認；不夠沒反應 */
    askBuy(): boolean {
        const offer = this._visible()[this._selected];
        if (!offer || this._busy || !canAffordOffer(offer, this._deps.gems())) return false;
        this._confirming = true;
        return true;
    }

    /** 確認視窗「不買了」 */
    cancel(): void {
        this._confirming = false;
    }

    /** 確認視窗「買下來」：真的成交才回 true */
    async confirmBuy(): Promise<boolean> {
        const offer = this._visible()[this._selected];
        if (!this._confirming || !offer || this._busy) return false;
        this._confirming = false;
        this._busy = true;
        const name = this._nameOf(offer);
        try {
            const wallet = { spend: (n: number) => this._deps.spendGems(n) };
            const bought = await purchaseShopOffer(offer, 1, wallet, async (id, q) => { await this._deps.grant(id, q); });
            this._notice = bought
                ? this._t('shopChoose.bought', '買了{0}，手上有 {1} 個', name, this._deps.owned(offer.itemId))
                : this._t('shopChoose.jade.short', '靈玉不夠，沒有買成');
            return bought;
        } catch {
            this._notice = this._t('shopChoose.jade.error', '買{0}時出了問題，請看背包和靈玉', name);
            return false;
        } finally {
            this._busy = false;
        }
    }

    getView(): ShopChooseView {
        const gems = this._deps.gems();
        const list = this._visible();
        const offer = list[this._selected];
        const texts: Record<string, string> = {
            shopTitle: this._t('ui.lobby.shop', '商城'),
            btnShopBackLabel: this._t('life.panel.backToLobby', '回大廳'),
            shopGem: this._t('shopChoose.jade.price', '靈玉 {0}', gems),
            shopNotice: this._notice,
            shopDetailName: '',
            shopDetailOwned: '',
            shopDetailEffect: '',
            shopShortage: '',
            shopBuyLabel: this._t('shopChoose.buy', '買 1 個'),
            shopBuyPrice: '',
            shopDetailIconGlyph: '',
            shopConfirmIconGlyph: '',
            shopConfirmTitle: '',
            shopConfirmText: '',
            btnShopNoLabel: this._t('shopChoose.no', '不買了'),
            btnShopYesLabel: this._t('shopChoose.yes', '買下來'),
        };
        const actives: Record<string, boolean> = { shopConfirm: this._confirming, shopShortage: false };
        const enabled: Record<string, boolean> = { btnShopBack: !this._confirming, btnShopBuy: false, btnShopNo: this._confirming, btnShopYes: this._confirming };
        SHOP_TABS.forEach((tab, i) => {
            texts[`shopTabLabel${i}`] = this._t(SHOP_TAB_TEXT[tab][0], SHOP_TAB_TEXT[tab][1]);
            actives[`shopTabSel${i}`] = tab === this._tab;
            enabled[`btnShopTab${i}`] = !this._confirming && !this._busy;
        });
        for (let i = 0; i < SHOP_TILE_SLOTS; i++) {
            const o = list[i];
            actives[`btnShopTile${i}`] = !!o;
            actives[`shopTileSel${i}`] = !!o && i === this._selected;
            enabled[`btnShopTile${i}`] = !!o && !this._confirming && !this._busy;
            texts[`shopTileIcon${i}Glyph`] = o ? itemGlyph(o.itemId) : '';
            texts[`shopTileName${i}`] = o ? this._nameOf(o) : '';
            texts[`shopTilePrice${i}`] = o ? this._t('shopChoose.jade.price', '靈玉 {0}', o.price) : '';
        }
        if (!offer) texts.shopNotice = this._t('shopChoose.tab.empty', '這一頁還沒有商品');
        if (offer) {
            const affordable = canAffordOffer(offer, gems);
            const name = this._nameOf(offer);
            texts.shopDetailName = name;
            texts.shopDetailIconGlyph = itemGlyph(offer.itemId);
            texts.shopConfirmIconGlyph = itemGlyph(offer.itemId);
            texts.shopDetailOwned = this._t('shopChoose.owned', '手上有 {0} 個', this._deps.owned(offer.itemId));
            texts.shopDetailEffect = offerEffectText(offer.itemId, (k, f) => this._t(k, f));
            texts.shopBuyPrice = this._t('shopChoose.jade.price', '靈玉 {0}', offer.price);
            enabled.btnShopBuy = affordable && !this._confirming && !this._busy;
            if (!affordable) {
                texts.shopBuyLabel = this._t('shopChoose.jade.cant', '靈玉不夠');
                texts.shopShortage = this._t('shopChoose.jade.lack', '還差靈玉 {0}', offer.price - gems);
                actives.shopShortage = true;
            }
            if (this._confirming) {
                texts.shopConfirmTitle = this._t('shopChoose.ask', '買 1 個{0}？', name);
                texts.shopConfirmText = this._t('shopChoose.jade.after', '花掉靈玉 {0}，買完剩 {1}。', offer.price, gems - offer.price);
            }
        }
        return { selected: this._selected, confirming: this._confirming, texts, actives, enabled };
    }

    private _nameOf(offer: Readonly<ShopOffer>): string {
        return ITEM_DISPLAY_NAMES[offer.itemId] ?? offer.itemId;
    }

    private _t(key: string, fallback: string, ...args: (string | number)[]): string {
        const base = this._deps.translate ? this._deps.translate(key, fallback, ...args) : fallback;
        return base.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));
    }
}

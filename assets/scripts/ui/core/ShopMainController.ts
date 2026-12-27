// @spec-source → 經濟系統 §道具定價（ECO-04）；PROG-2-2120
/**
 * ShopMainController — 百寶閣的靈玉購買流程（純邏輯，不依賴 cc）。
 *
 * 價格只讀 ITEM_SHOP_OFFERS，不在畫面寫死。靈玉會直接扣，所以同一列要按兩次才成交。
 * 暫定：黃金、印記、積分三個分頁規格沒有商品，只剩一頁時分頁列沒有意義，整列先隱藏。
 * Unity 對照：像 ShopPresenter，只組 ViewModel 與處理點擊，扣款與發貨交給注入的服務。
 */
import { ConfirmGate } from '../../core/systems/ConfirmGate';
import { canAffordOffer, ITEM_SHOP_OFFERS, purchaseShopOffer, type ShopOffer } from '../../core/systems/ItemShopPricing';
import {
    ITEM_ADMISSION_TOKEN, ITEM_JOB_CHANGE_ORDER, ITEM_LONGEVITY_PILL, ITEM_ORACLE_TOKEN,
    ITEM_PREMIUM_VITALITY_PILL, ITEM_VITALITY_PILL,
} from '../../core/systems/ItemDef';
import { ITEM_DISPLAY_NAMES } from '../../core/systems/PlayerInventory';

export interface ShopMainView {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    enabled: Record<string, boolean>;
}

export interface ShopMainDeps {
    /** 確認防穿過用的時鐘；只有測試需要換 */
    now?(): number;
    gems(): number;
    owned(itemId: string): number;
    /** 餘額不足回 false 且不扣 */
    spendGems(amount: number): boolean;
    grant(itemId: string, quantity: number): Promise<unknown> | unknown;
    offers?: readonly Readonly<ShopOffer>[];
    /** 畫面文字的翻譯（缺省用繁中原文）；{0}… 由呼叫端代入 */
    translate?: (key: string, fallback: string, ...args: (string | number)[]) => string;
}

/** 經濟系統 §道具定價的「功能」欄：翻譯鍵與繁中原文 */
const OFFER_EFFECT_KEYS: Readonly<Record<string, readonly [string, string]>> = Object.freeze({
    [ITEM_VITALITY_PILL]: ['shopMain.effect.vitality', '精力 +50'],
    [ITEM_PREMIUM_VITALITY_PILL]: ['shopMain.effect.premiumVitality', '精力 +100'],
    [ITEM_ORACLE_TOKEN]: ['shopMain.effect.oracle', '名士占卜 ×1'],
    [ITEM_ADMISSION_TOKEN]: ['shopMain.effect.admission', '培育名額 ×1'],
    [ITEM_JOB_CHANGE_ORDER]: ['shopMain.effect.jobChange', '20 歲轉職 ×1'],
    [ITEM_LONGEVITY_PILL]: ['shopMain.effect.longevity', '壽命 +3 歲'],
});

/** 繁中原文表（不走翻譯時的功能欄文字） */
export const OFFER_EFFECT_TEXT: Readonly<Record<string, string>> = Object.freeze(
    Object.fromEntries(Object.entries(OFFER_EFFECT_KEYS).map(([id, [, zh]]) => [id, zh])),
);

/** 道具的功能欄文字；沒有功能的道具回空字串 */
export function offerEffectText(itemId: string, t?: (key: string, fallback: string) => string): string {
    const hit = OFFER_EFFECT_KEYS[itemId];
    if (!hit) return '';
    return t ? t(hit[0], hit[1]) : hit[1];
}

export class ShopMainController {
    private readonly _offers: readonly Readonly<ShopOffer>[];
    private readonly _gate: ConfirmGate;
    private _busy = false;
    private _notice = '';

    public constructor(private readonly _deps: ShopMainDeps) {
        this._offers = _deps.offers ?? ITEM_SHOP_OFFERS;
        this._gate = new ConfirmGate({ now: _deps.now ? () => _deps.now!() : undefined });
    }

    public get rowCount(): number {
        return this._offers.length;
    }

    /** 每次打開都清掉上次的確認狀態，避免隔一陣子再按一下就成交 */
    public open(): void {
        this._gate.cancel();
        this._notice = '';
    }

    /** 點某一列；真的成交才回 true */
    public async tapOffer(index: number): Promise<boolean> {
        const offer = this._offers[index];
        if (!offer || this._busy) return false;
        const name = this._nameOf(offer);
        const gems = this._deps.gems();
        if (!canAffordOffer(offer, gems)) {
            this._gate.cancel();
            this._notice = this._t('shopMain.notice.short', '靈玉不足：{0}要 {1}，目前有 {2}', name, offer.price, gems);
            return false;
        }
        const press = this._gate.press(String(index));
        if (press === 'ignored') return false;
        if (press === 'armed') {
            this._notice = this._t('shopMain.notice.armed', '再按一次，以靈玉 {0} 購買{1}', offer.price, name);
            return false;
        }
        this._busy = true;
        try {
            const wallet = { spend: (amount: number) => this._deps.spendGems(amount) };
            const bought = await purchaseShopOffer(offer, 1, wallet, async (itemId, quantity) => {
                await this._deps.grant(itemId, quantity);
            });
            this._notice = bought
                ? this._t('shopMain.notice.bought', '購得{0}，現有 {1}', name, this._deps.owned(offer.itemId))
                : this._t('shopMain.notice.short', '靈玉不足：{0}要 {1}，目前有 {2}', name, offer.price, this._deps.gems());
            return bought;
        } catch {
            this._notice = this._t('shopMain.notice.error', '購買{0}時發生錯誤，請檢查背包與靈玉', name);
            return false;
        } finally {
            this._busy = false;
        }
    }

    public getView(): ShopMainView {
        const texts: Record<string, string> = {
            shopGemCount: this._t('shopChoose.jade.price', '靈玉 {0}', this._deps.gems()),
            shopNotice: this._notice,
        };
        const enabled: Record<string, boolean> = {};
        this._offers.forEach((offer, i) => {
            const effect = offerEffectText(offer.itemId, (k, f) => this._t(k, f));
            const head = effect ? `${this._nameOf(offer)}（${effect}）` : this._nameOf(offer);
            texts[`shopRow${i}Name`] = this._t('shopMain.row.owned', '{0}　持有 {1}', head, this._deps.owned(offer.itemId));
            texts[`shopRow${i}Price`] = this._gate.isArmed(String(i))
                ? this._t('shopMain.row.confirm', '確認購買')
                : this._t('shopChoose.jade.price', '靈玉 {0}', offer.price);
            enabled[`shopRow${i}`] = !this._busy;
        });
        return { texts, actives: { shopTabRow: false }, enabled };
    }

    private _nameOf(offer: Readonly<ShopOffer>): string {
        return ITEM_DISPLAY_NAMES[offer.itemId] ?? offer.itemId;
    }

    /** 查翻譯、缺省用繁中原文，再把 {0}… 代入（呼叫端沒給翻譯時也能代入） */
    private _t(key: string, fallback: string, ...args: (string | number)[]): string {
        const base = this._deps.translate ? this._deps.translate(key, fallback, ...args) : fallback;
        return base.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));
    }
}

// @spec-source → 生活經濟循環第一刀（12/06）：雜貨鋪出售面板的文字與列資料（純邏輯，不依賴 cc）；PROG-2-10823／PROG-2-10834
/**
 * LifeMarketSellPanelModel — 出售面板的列資料與文字組裝（純函式，tests 直接跑）。
 *
 * Cocos 面板（cocos/LifeMarketSellPanel.ts）只把這裡的 view 填進節點；價格、行情與銀兩都來自權威端，
 * 這裡不算錢，只決定能不能按（持有量 > 0 才能賣）與要顯示哪一句 i18n。
 * 文字全走 i18n key（t 由外部注入），玩家可見字不寫死中文。
 */
import { silverGoldHint } from '../../shared/economy/CurrencyExchange';
import type { MarketSellRow } from './LifeMarketSellController';

export type MarketSellTranslate = (key: string, ...args: string[]) => string;

/** 收購表最多幾列（目前六種；超過的列不畫，避免爆版） */
export const MARKET_SELL_MAX_ROWS = 6;

export interface MarketSellLineView {
    readonly itemId: string;
    readonly nameKey: string;
    readonly priceText: string;
    readonly holdText: string;
    readonly bandText: string;
    readonly totalText: string;
    readonly canSellOne: boolean;
    readonly canSellAll: boolean;
    /** 全部賣掉要送的數量（= 持有量） */
    readonly sellAllQty: number;
}

export function bandTextKey(band: MarketSellRow['band']): string {
    return `life.market_sell.band.${band}`;
}

/** 列資料轉畫面文字；持有量 ≤ 0 的列不會進來（controller 已過濾），這裡仍防守一次。 */
export function buildMarketSellLines(rows: readonly MarketSellRow[], t: MarketSellTranslate): MarketSellLineView[] {
    return rows.slice(0, MARKET_SELL_MAX_ROWS).map((row) => {
        const canSell = row.qty > 0;
        return {
            itemId: row.itemId,
            nameKey: row.nameKey,
            priceText: t('life.market_sell.price_line', String(row.unitSilver)),
            holdText: t('life.market_sell.hold_line', String(row.qty)),
            bandText: t(bandTextKey(row.band)),
            totalText: t('life.market_sell.total_line', String(row.totalSilver)),
            canSellOne: canSell,
            canSellAll: canSell,
            sellAllQty: canSell ? row.qty : 0,
        };
    });
}

/** 清單為空時的提示；有列時回空字串。 */
export function marketSellEmptyText(rows: readonly MarketSellRow[], t: MarketSellTranslate): string {
    return rows.length === 0 ? t('life.market_sell.empty') : '';
}

/** 目前銀兩；夠換 1 黃金以上時後面補「（≈ 黃金 N）」，比率讀 CurrencyExchange 生效設定（不存檔）。 */
export function marketSellSilverText(balance: number, t: MarketSellTranslate): string {
    const base = t('life.market_sell.silver_now', String(balance));
    const hint = silverGoldHint(balance);
    return hint ? `${base}（≈ ${t('UI_SHOP_TAB_GOLD')} ${String(hint.gold)}）` : base;
}

/** 賣出成功的一句話（賣了幾個、入帳多少）。 */
export function marketSellSoldText(sold: number, silver: number, t: MarketSellTranslate): string {
    return t('life.market_sell.sold', String(sold), String(silver));
}

/** 失敗訊息：controller 回 i18n key，這裡轉成文字。 */
export function marketSellFailText(messageKey: string, t: MarketSellTranslate): string {
    return t(messageKey);
}

/** 空狀態文字鍵（庫房沒有可賣成品時顯示的白話引導）與引導按鈕鍵 */
export const MARKET_SELL_EMPTY_KEY = 'life.market_sell.empty';
export const MARKET_SELL_EMPTY_BTN_KEY = 'life.market_sell.empty_btn';

export interface MarketSellEmptyView {
    /** 是否顯示空狀態區（rows 為空才顯示） */
    readonly visible: boolean;
    readonly text: string;
    /** 是否顯示「去看生活技能」按鈕（需有入口回呼才顯示） */
    readonly showSkillButton: boolean;
    readonly buttonText: string;
}

/**
 * 空狀態內容：庫房沒有可賣成品（rows 為空）時給出引導文字與按鈕；有列時整段隱藏。
 * hasSkillEntry 為 false（畫面沒接生活技能入口）時不顯示按鈕，只顯示文字。
 */
export function marketSellEmptyView(
    rows: readonly MarketSellRow[], t: MarketSellTranslate, hasSkillEntry: boolean,
): MarketSellEmptyView {
    const empty = rows.length === 0;
    const showSkillButton = empty && hasSkillEntry;
    return {
        visible: empty,
        text: empty ? t(MARKET_SELL_EMPTY_KEY) : '',
        showSkillButton,
        buttonText: showSkillButton ? t(MARKET_SELL_EMPTY_BTN_KEY) : '',
    };
}

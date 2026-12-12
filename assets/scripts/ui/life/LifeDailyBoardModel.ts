/**
 * LifeDailyBoardModel — 生活圈左上角「今日大街告示板」的純邏輯（不依賴 cc，不做畫面）
 *
 * 職責：
 *   1. 日期列：第幾年、季節、本季第幾日（由生活時鐘算）。
 *   2. 今日看點最多 BOARD_MAX_LINES 條，依序：市集漲幅最多的貨品、大街今日名將、美女大會倒數。
 *      沒有可說的（例如沒有貨品上漲）就不產生該條；每條帶跳轉目標 sceneId，沒有對應面板或場景則為 null。
 *
 * 資料全部來自既有系統：雜貨鋪季價（GroceryShopModel.quoteSeasonal）、作息名單（呼叫端傳入）、
 * 美女大會排程（BeautyContestSchedule.nextHoldSeason）。本檔只做彙整，不寫存檔。
 */
import { quoteSeasonal } from '../../core/economy/GroceryShopModel';
import type { GroceryMarketSave, GroceryShopConfig } from '../../core/economy/GroceryShopModel';
import { stockForSeason } from '../../core/economy/GroceryStock';
import type { SeasonalPriceConfig } from '../../core/economy/SeasonalPriceDrift';
import { dayOfSeq, seasonOfQuarter } from '../../core/life/LifeClock';
import { isHoldSeason, nextHoldSeason, yearOfSeason } from '../../core/systems/world/BeautyContestSchedule';

/** 告示板最多顯示幾條看點 */
export const BOARD_MAX_LINES = 3;
/** 市集漲幅條跳轉的場景（雜貨鋪所在的街區） */
export const BOARD_MARKET_SCENE_ID = 'mkt_grocery';
/** 大街名將條跳轉的場景（市井大街） */
export const BOARD_STREET_SCENE_ID = 'mkt_street';

export type BoardLineId = 'market' | 'general' | 'beauty';

/** 單一貨品的報價列：price 為本季價，prevPrice 為上一季價（沒有紀錄則 null） */
export interface BoardMarketRow {
    readonly itemId: string;
    readonly nameKey: string;
    readonly price: number;
    readonly prevPrice: number | null;
}

/** 作息名單中的一位武將（呼叫端已解析好顯示名） */
export interface BoardRosterEntry {
    readonly name: string;
    readonly sceneId: string;
}

export interface DailyBoardInput {
    /** 生活層季度序號（1 起算，1 = 第 1 年春） */
    readonly quarter: number;
    /** 生活層時段序號（每 7 個時段為一日） */
    readonly slotSeq: number;
    readonly market: readonly BoardMarketRow[];
    readonly roster: readonly BoardRosterEntry[];
}

export interface DailyBoardLine {
    readonly id: BoardLineId;
    readonly text: string;
    /** 點擊後跳轉的場景；null 表示只顯示、不可跳 */
    readonly sceneId: string | null;
}

export interface DailyBoardView {
    readonly year: number;
    /** 1 春 2 夏 3 秋 4 冬 */
    readonly seasonNo: number;
    /** 本季第幾日（從 1 起算） */
    readonly day: number;
    /** 日期列文字（已組好） */
    readonly dateText: string;
    readonly lines: readonly DailyBoardLine[];
}

/** 與 Translate 同型：key 加上依序代入 {0}、{1}… 的字串參數 */
export type BoardTranslate = (key: string, ...args: string[]) => string;

const SEASON_ORDER = ['spring', 'summer', 'autumn', 'winter'] as const;

/**
 * 由雜貨鋪資料組出當季報價列（只含當季上架品項）。
 * 價格與 GroceryShopController.buyRows 同一套季價計算；不含節慶特價，告示板顯示的是原價。
 */
export function buildMarketRows(
    cfg: GroceryShopConfig, seasonCfg: SeasonalPriceConfig, save: GroceryMarketSave, season: number,
): BoardMarketRow[] {
    const stock = new Set(stockForSeason(cfg, season));
    return cfg.items.filter((i) => stock.has(i.itemId)).map((i) => {
        const q = quoteSeasonal(i.itemId, i.basePrice, season, save, seasonCfg, cfg);
        const prev = save.prevPrice[i.itemId];
        return {
            itemId: i.itemId,
            nameKey: i.nameKey,
            price: q.price,
            prevPrice: typeof prev === 'number' && prev > 0 ? prev : null,
        };
    });
}

/** 漲幅（相對上一季）；沒有上一季價或沒漲回 null。 */
export function riseRatio(row: BoardMarketRow): number | null {
    if (row.prevPrice === null || row.prevPrice <= 0) return null;
    if (row.price <= row.prevPrice) return null;
    return (row.price - row.prevPrice) / row.prevPrice;
}

/** 漲幅最多的貨品（同漲幅取品項表中先出現者）；沒有任何上漲回 null。 */
export function topRisingGood(rows: readonly BoardMarketRow[]): { row: BoardMarketRow; ratio: number } | null {
    let best: { row: BoardMarketRow; ratio: number } | null = null;
    for (const row of rows) {
        const ratio = riseRatio(row);
        if (ratio === null) continue;
        if (!best || ratio > best.ratio) best = { row, ratio };
    }
    return best;
}

/** 距離下一次美女大會開辦還有幾季；本季即開辦回 0。 */
export function seasonsUntilContest(quarter: number): number {
    return nextHoldSeason(quarter) - quarter;
}

/** 組出告示板內容。t 負責把 key 翻成文字（含 {0} 代入）。 */
export function buildDailyBoard(input: DailyBoardInput, t: BoardTranslate): DailyBoardView {
    const year = yearOfSeason(input.quarter);
    const seasonNo = SEASON_ORDER.indexOf(seasonOfQuarter(input.quarter)) + 1;
    const day = dayOfSeq(input.slotSeq) + 1;
    const dateText = t('life.board.date', String(year), t(`life.panel.season.${seasonNo}`), String(day));

    const lines: DailyBoardLine[] = [];

    const top = topRisingGood(input.market);
    if (top) {
        const pct = Math.max(1, Math.round(top.ratio * 100));
        lines.push({
            id: 'market',
            text: t('life.board.market', t(top.row.nameKey), String(pct)),
            sceneId: BOARD_MARKET_SCENE_ID,
        });
    }

    const onStreet = input.roster.filter((r) => r.sceneId === BOARD_STREET_SCENE_ID);
    if (onStreet.length > 0) {
        lines.push({
            id: 'general',
            text: t('life.board.general', String(onStreet.length), onStreet[0].name),
            sceneId: BOARD_STREET_SCENE_ID,
        });
    }

    const remain = seasonsUntilContest(input.quarter);
    lines.push({
        id: 'beauty',
        text: isHoldSeason(input.quarter)
            ? t('life.board.beauty_now')
            : t('life.board.beauty', String(remain)),
        sceneId: null,
    });

    return { year, seasonNo, day, dateText, lines: lines.slice(0, BOARD_MAX_LINES) };
}

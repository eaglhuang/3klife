// @spec-source → 生活經濟循環（使用者 12/03 口述）：生活圈「市集行情」面板（只顯示）；行情來源 seasonal-price-drift 與 MarketPriceFluctuation
/**
 * LifeMarketBoardPanel — 生活圈「市集行情」面板（只顯示，走 ui/kit 彈窗）
 *
 * 列資料與文字在 ui/life/LifeMarketBoardModel.ts（純邏輯）。本面板不買不賣、不改任何價格。
 * 外框、底板、右上角關閉由 kit 的 mountUiPopup 負責；本檔只把文字寫進 content。
 */
import { Label, Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { isApiFail } from '../../../shared/api/ApiProtocol';
import type { WalletBalanceResult } from '../../../shared/api/ApiCommands';
import type { GroceryBuyRow } from '../../../core/economy/GroceryShopController';
import { marketSellSilverText, type MarketSellTranslate } from '../LifeMarketSellPanelModel';
import {
    buildMarketBoardLines, loadMarketBoardRows, marketBoardEmptyText, MARKET_BOARD_MAX_ROWS,
    type MarketBoardLineView, type MarketBoardRow,
} from '../LifeMarketBoardModel';
import { mountUiPopup, type UiPopupHandle } from '../../kit/UiPopup';
import { uiInk, uiLabel, uiMaterial, uiWrite } from '../../kit/UiKitNodes';
import type { UiPopupView } from '../../kit/UiKitTypes';
import { MARKET_BOARD_ZH } from './LifeMarketBoardZh';

export interface MarketBoardOpenOpts {
    readonly t: MarketSellTranslate;
    /** 本季上架的買價清單（與雜貨鋪買入同一個 GroceryShopController.buyRows()） */
    readonly buyRows: () => GroceryBuyRow[];
    readonly onClose: () => void;
}

const BODY_CSS = 14;
const LINE_MIN_CSS = 22;

/** 開啟市集行情彈窗；本季價與庫房持有量都從權威端重讀。同鍵已開著時回傳原本那個。 */
export function openLifeMarketBoard(parent: Node, opts: MarketBoardOpenOpts): UiPopupHandle {
    const t = opts.t;
    let alive = true;
    let handle: UiPopupHandle | null = null;
    let silver = 0;
    let rows: MarketBoardRow[] = [];
    let lines: MarketBoardLineView[] = [];
    let built: { silver: Label; empty: Label; rows: Label[] } | null = null;

    const view: UiPopupView = {
        key: 'life.market_board',
        size: 'medium',
        title: { key: 'life.market_board.title', zhTW: MARKET_BOARD_ZH['life.market_board.title'] },
        close: { corner: true, mask: true },
    };

    const build = (content: Node): void => {
        const make = (name: string): Label => {
            const lb = uiLabel(content, name);
            uiInk(lb, uiMaterial(lb.node), false);
            return lb;
        };
        built = { silver: make('Silver'), empty: make('Empty'), rows: Array.from({ length: MARKET_BOARD_MAX_ROWS }, (_, i) => make(`Row${i}`)) };
    };

    const layout = (): void => {
        if (!alive || !handle) return;
        if (!built) build(handle.content);
        const { width: w, height: h } = handle.contentSize();
        if (w <= 0 || h <= 0) return;
        const ui = built!;
        const lineH = Math.max(LINE_MIN_CSS, h / (MARKET_BOARD_MAX_ROWS + 3));
        const yOf = (i: number): number => h / 2 - lineH * (i + 0.5);
        uiWrite(ui.silver, marketSellSilverText(silver, t), { x: 0, y: yOf(0), w, h: lineH }, BODY_CSS);
        ui.empty.node.active = rows.length === 0;
        uiWrite(ui.empty, marketBoardEmptyText(rows, t), { x: 0, y: yOf(2), w, h: lineH * 2 }, BODY_CSS, true);
        ui.rows.forEach((lb, i) => {
            const line = lines[i];
            lb.node.active = line !== undefined;
            if (!line) return;
            const parts = [t(line.nameKey), `${line.arrow} ${line.buyText}`, line.trendText, line.sellText, line.holdText, line.bandText];
            uiWrite(lb, parts.filter((s) => s !== '').join('　'), { x: 0, y: yOf(i + 1), w, h: lineH }, BODY_CSS, true);
        });
    };

    handle = mountUiPopup(parent, view, (event) => {
        if (event.type === 'close') {
            alive = false;
            handle?.destroy();
            opts.onClose();
            return;
        }
        if (event.type === 'relayout') layout();
    });
    layout();

    /** 本季價與持有量重讀；讀完才重排 */
    const refresh = async (): Promise<void> => {
        const api = services().api;
        const balance = await api.cmd<WalletBalanceResult>('wallet.balance', { currency: 'silver' });
        if (!isApiFail(balance)) silver = balance.result.silver ?? 0;
        rows = await loadMarketBoardRows(api, opts.buyRows());
        lines = buildMarketBoardLines(rows, t);
        layout();
    };
    void refresh();
    return handle;
}

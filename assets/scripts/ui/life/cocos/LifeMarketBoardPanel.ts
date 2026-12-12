// @spec-source → 生活經濟循環（使用者 12/03 口述）：雜貨鋪「市集行情」面板（Cocos 畫面端）；行情來源 seasonal-price-drift 與 MarketPriceFluctuation
/**
 * LifeMarketBoardPanel — 雜貨鋪「市集行情」面板（Cocos 畫面端）
 *
 * 列資料與文字在 ui/life/LifeMarketBoardModel.ts（純邏輯）；買賣動作不自己算錢：
 *  - 買：走 GroceryShopController.buy（錢包扣款、入庫 item.grant，入庫失敗自動退銀兩）；
 *  - 賣：走 LifeMarketSellController.sellMarketItem（權威端 shop.sell）。
 * 列：品名、今日買價＋漲跌箭頭（▲ 紅、▼ 綠、– 灰）、收購價、持有、行情字樣；按鈕「買 1」「賣 1」。
 * 版面沿用出售面板的比例版位（sellPanelLayout），文字全走 i18n key（t 由 open() 注入）。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import type { GroceryShopController } from '../../../core/economy/GroceryShopController';
import { isApiFail } from '../../../shared/api/ApiProtocol';
import type { WalletBalanceResult } from '../../../shared/api/ApiCommands';
import { sellMarketItem } from '../LifeMarketSellController';
import { marketSellSilverText, marketSellSoldText, marketSellFailText, type MarketSellTranslate } from '../LifeMarketSellPanelModel';
import {
    buildMarketBoardLines, loadMarketBoardRows, marketBoardBoughtText, marketBoardBuyFailKey, marketBoardEmptyText,
    MARKET_BOARD_MAX_ROWS, type MarketBoardLineView, type MarketBoardRow, type MarketTrend,
} from '../LifeMarketBoardModel';
import {
    MIN_READABLE_FONT_PX, sellPanelLayout, SELL_PANEL_RATIO, touchAreaRect,
} from '../LifeLayoutMetrics';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox, setBoxColor } from './LifeUiKit';

const C_SCRIM = new Color(0, 0, 0, 150);
const C_CARD = new Color(28, 32, 44, 250);
const C_ROW = new Color(44, 50, 66, 255);
const C_BTN = new Color(70, 110, 170, 255);
const C_BTN_OFF = new Color(70, 74, 84, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);
const C_UP = new Color(255, 120, 100, 255);
const C_DOWN = new Color(120, 220, 140, 255);
const C_FLAT = new Color(190, 200, 220, 255);

const INFO_FONT = Math.max(MIN_READABLE_FONT_PX, 13);

const TREND_COLOR: Record<MarketTrend, Color> = { up: C_UP, down: C_DOWN, flat: C_FLAT };

interface RowSlot {
    root: Node;
    name: Label;
    price: Label;
    info: Label;
    buy: Node;
    buyLb: Label;
    sell: Node;
    sellLb: Label;
    buyHit: Node;
    sellHit: Node;
}

export interface MarketBoardOpenOpts {
    readonly t: MarketSellTranslate;
    /** 取得與雜貨鋪同一份設定的買賣控制器（由畫面建立，避免兩處各接一套） */
    readonly controller: GroceryShopController;
    /** 今日上架的買價清單（controller.buyRows()） */
    readonly buyRows: () => ReturnType<GroceryShopController['buyRows']>;
    readonly onClose: () => void;
    /** 買或賣成交後呼叫，讓畫面刷新右上角錢包 */
    readonly onChanged?: () => void;
}

const { ccclass } = _decorator;

@ccclass('LifeMarketBoardPanel')
export class LifeMarketBoardPanel extends Component {
    private t: MarketSellTranslate = (k) => k;
    private onClose: () => void = () => undefined;
    private onChanged?: () => void;
    private controller!: GroceryShopController;
    private buyRowsFn: MarketBoardOpenOpts['buyRows'] = () => [];
    private built = false;
    private busy = false;
    private silver = 0;
    private rows: MarketBoardRow[] = [];
    private lines: MarketBoardLineView[] = [];
    private slots: RowSlot[] = [];
    private titleLb!: Label;
    private silverLb!: Label;
    private emptyLb!: Label;
    private msgLb!: Label;

    /** 開啟面板：今日價與庫房持有量都從權威端重讀。 */
    public open(opts: MarketBoardOpenOpts): void {
        this.t = opts.t;
        this.onClose = opts.onClose;
        this.onChanged = opts.onChanged;
        this.controller = opts.controller;
        this.buyRowsFn = opts.buyRows;
        this.node.active = true;
        if (!this.built) this.build();
        this.msgLb.string = '';
        void this.refresh();
    }

    public close(): void {
        this.node.active = false;
        this.onClose();
    }

    private async refresh(): Promise<void> {
        const api = services().api;
        const balance = await api.cmd<WalletBalanceResult>('wallet.balance', { currency: 'silver' });
        if (!isApiFail(balance)) this.silver = balance.result.silver ?? 0;
        this.rows = await loadMarketBoardRows(api, this.buyRowsFn());
        this.lines = buildMarketBoardLines(this.rows, this.t);
        this.render();
    }

    private build(): void {
        this.built = true;
        const ui = this.node.getComponent(UITransform);
        const W = ui?.width ?? 812;
        const H = ui?.height ?? 375;
        const scrim = makeBox(this.node, 'Scrim', C_SCRIM);
        placeBox(scrim, 0, 0, W, H);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);

        const L = sellPanelLayout(W, H, MARKET_BOARD_MAX_ROWS);
        const cw = L.cardW;
        const ch = L.cardH;
        const card = makeBox(this.node, 'Card', C_CARD);
        placeBox(card, L.cardX, L.cardY, cw, ch);
        card.on(Node.EventType.TOUCH_END, () => undefined);

        const titleY = ch - L.titleH;
        this.titleLb = makeLabel(card, 'Title', 20, C_TEXT, 'left');
        placeBox(this.titleLb.node, cw * 0.03, titleY, cw * 0.45, L.titleH);
        this.silverLb = makeLabel(card, 'Silver', 18, C_GOLD, 'right');
        placeBox(this.silverLb.node, cw * 0.5, titleY, cw * 0.47, L.titleH);

        this.emptyLb = makeLabel(card, 'Empty', 18, C_SUB, 'center');
        this.emptyLb.enableWrapText = true;
        this.emptyLb.overflow = Label.Overflow.CLAMP;
        placeBox(this.emptyLb.node, cw * 0.1, ch * 0.4, cw * 0.8, ch * 0.3);

        for (let i = 0; i < MARKET_BOARD_MAX_ROWS; i++) {
            const rowY = L.listTop - (i + 1) * L.rowPitch + (L.rowPitch - L.rowH) / 2;
            const root = makeBox(card, `Row${i}`, C_ROW);
            placeBox(root, cw * 0.02, rowY, cw * 0.96, L.rowH);
            const rh = L.rowH;
            const name = makeLabel(root, 'Name', 17, C_TEXT, 'left');
            placeBox(name.node, cw * 0.01, 0, cw * 0.17, rh);
            // 今日買價與漲跌箭頭：箭頭用趨勢色，數字白色
            const price = makeLabel(root, 'Price', 17, C_TEXT, 'left');
            placeBox(price.node, cw * 0.19, 0, cw * 0.17, rh);
            const info = makeLabel(root, 'Info', INFO_FONT, C_SUB, 'left');
            info.enableWrapText = true;
            info.overflow = Label.Overflow.CLAMP;
            placeBox(info.node, cw * 0.37, 0, cw * 0.30, rh);

            const btnH = rh * SELL_PANEL_RATIO.btnFill;
            const btnY = (rh - btnH) / 2;
            const buyVis = { x: cw * 0.70, y: btnY, w: cw * 0.11, h: btnH };
            const buy = makeBox(root, 'Buy', C_BTN);
            placeBox(buy, buyVis.x, buyVis.y, buyVis.w, buyVis.h);
            const buyLb = makeLabel(buy, 'Label', 16, C_TEXT);
            const sellVis = { x: cw * 0.83, y: btnY, w: cw * 0.12, h: btnH };
            const sell = makeBox(root, 'Sell', C_BTN);
            placeBox(sell, sellVis.x, sellVis.y, sellVis.w, sellVis.h);
            const sellLb = makeLabel(sell, 'Label', 16, C_TEXT);
            const buyHit = newUiNode('BuyHit', root);
            const buyR = touchAreaRect(buyVis);
            placeBox(buyHit, buyR.x, buyR.y, buyR.w, buyR.h);
            const sellHit = newUiNode('SellHit', root);
            const sellR = touchAreaRect(sellVis);
            placeBox(sellHit, sellR.x, sellR.y, sellR.w, sellR.h);
            const idx = i;
            buyHit.on(Node.EventType.TOUCH_END, () => void this.buy(idx));
            sellHit.on(Node.EventType.TOUCH_END, () => void this.sell(idx));
            this.slots.push({ root, name, price, info, buy, buyLb, sell, sellLb, buyHit, sellHit });
        }

        this.msgLb = makeLabel(card, 'Message', 16, C_GOLD, 'left');
        placeBox(this.msgLb.node, cw * 0.03, L.footH * 0.1, cw * 0.70, L.footH * 0.8);

        const closeVis = { x: cw * 0.80, y: L.footH * (1 - SELL_PANEL_RATIO.closeFill) / 2, w: cw * 0.17, h: L.footH * SELL_PANEL_RATIO.closeFill };
        const closeBtn = makeBox(card, 'Close', C_CLOSE);
        placeBox(closeBtn, closeVis.x, closeVis.y, closeVis.w, closeVis.h);
        const closeLb = makeLabel(closeBtn, 'Label', 18, C_TEXT);
        closeLb.string = this.t('life.market_board.close');
        const closeHit = newUiNode('CloseHit', card);
        const closeR = touchAreaRect(closeVis);
        placeBox(closeHit, closeR.x, closeR.y, closeR.w, closeR.h);
        closeHit.on(Node.EventType.TOUCH_END, () => this.close());
        this.titleLb.string = this.t('life.market_board.title');
    }

    private render(): void {
        this.silverLb.string = marketSellSilverText(this.silver, this.t);
        this.emptyLb.node.active = this.rows.length === 0;
        this.emptyLb.string = marketBoardEmptyText(this.rows, this.t);
        for (let i = 0; i < this.slots.length; i++) {
            const slot = this.slots[i];
            const line = this.lines[i];
            const row = this.rows[i];
            slot.root.active = line !== undefined;
            if (!line || !row) continue;
            slot.name.string = this.t(line.nameKey);
            slot.price.string = `${line.arrow} ${line.buyText}`;
            slot.price.color = TREND_COLOR[line.trend];
            slot.info.string = [line.trendText, line.sellText, line.holdText, line.bandText].filter((s) => s !== '').join('　');
            slot.buyLb.string = this.t('life.market_board.buy');
            slot.sellLb.string = this.t('life.market_board.sell');
            setBoxColor(slot.buy, line.canBuy ? C_BTN : C_BTN_OFF);
            setBoxColor(slot.sell, line.canSell ? C_BTN : C_BTN_OFF);
            fitLabel(slot.name, slot.name.node.getComponent(UITransform)!.width, slot.name.node.getComponent(UITransform)!.height);
            fitLabel(slot.price, slot.price.node.getComponent(UITransform)!.width, slot.price.node.getComponent(UITransform)!.height);
            fitLabel(slot.info, slot.info.node.getComponent(UITransform)!.width, slot.info.node.getComponent(UITransform)!.height);
        }
    }

    private async buy(index: number): Promise<void> {
        const line = this.lines[index];
        if (!line || !line.canBuy || this.busy) return;
        this.busy = true;
        try {
            const out = await this.controller.buy(line.itemId, 1);
            this.msgLb.string = out.ok
                ? marketBoardBoughtText(1, out.amount, this.t)
                : this.t(marketBoardBuyFailKey(out.reason));
            if (out.ok) this.onChanged?.();
            await this.refresh();
        } finally {
            this.busy = false;
        }
    }

    private async sell(index: number): Promise<void> {
        const line = this.lines[index];
        if (!line || !line.canSell || this.busy) return;
        this.busy = true;
        try {
            const out = await sellMarketItem(services().api, line.itemId, 1);
            this.msgLb.string = out.ok
                ? marketSellSoldText(out.sold, out.silver, this.t)
                : marketSellFailText(out.messageKey, this.t);
            if (out.ok) this.onChanged?.();
            await this.refresh();
        } finally {
            this.busy = false;
        }
    }
}

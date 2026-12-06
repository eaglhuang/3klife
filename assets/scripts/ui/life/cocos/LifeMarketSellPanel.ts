// @spec-source → 生活經濟循環第一刀（12/06）：雜貨鋪出售面板的 Cocos 畫面端；PROG-2-10823／PROG-2-10834
/**
 * LifeMarketSellPanel — 雜貨鋪「出售庫房成品」面板（Cocos 畫面端）
 *
 * 清單與文字組裝在 ui/life/LifeMarketSellController.ts 與 LifeMarketSellPanelModel.ts（純邏輯）；
 * 單價、行情與入帳都由權威端 shop.sell／shop.sell.prices 決定，這裡只畫與送命令。
 *  - 列：品名、單價·持有·行情·全賣銀兩；按鈕「賣 1」「全賣」；持有 0 不會出現在清單。
 *  - 版面用父節點寬高比例定位（LifeUiKit.placeBox），不寫死像素；手機橫式 812x375 不爆版。
 *  - 文字全走 i18n key（t 由 open() 注入）。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { isApiFail } from '../../../shared/api/ApiProtocol';
import type { WalletBalanceResult } from '../../../shared/api/ApiCommands';
import { loadMarketSellRows, sellMarketItem, type MarketSellRow } from '../LifeMarketSellController';
import {
    buildMarketSellLines, marketSellEmptyText, marketSellFailText, marketSellSilverText, marketSellSoldText,
    MARKET_SELL_MAX_ROWS, type MarketSellLineView, type MarketSellTranslate,
} from '../LifeMarketSellPanelModel';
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

/** 版面比例（相對於面板根節點的寬高；原點在左下） */
const CARD_W = 0.92;
const CARD_H = 0.9;
const TITLE_H = 0.13;
const LIST_TOP = 0.80;      // 列區上緣（相對卡片高）
const ROW_H = 0.105;
const FOOT_H = 0.12;

interface RowSlot {
    root: Node;
    name: Label;
    info: Label;
    one: Node;
    oneLb: Label;
    all: Node;
    allLb: Label;
}

const { ccclass } = _decorator;

@ccclass('LifeMarketSellPanel')
export class LifeMarketSellPanel extends Component {
    private t: MarketSellTranslate = (k) => k;
    private onClose: () => void = () => undefined;
    private built = false;
    private busy = false;
    private silver = 0;
    private lines: MarketSellLineView[] = [];
    private rows: MarketSellRow[] = [];
    private slots: RowSlot[] = [];
    private titleLb!: Label;
    private silverLb!: Label;
    private emptyLb!: Label;
    private msgLb!: Label;

    /** 開啟面板：清單與銀兩都從權威端重讀。 */
    public open(opts: { t: MarketSellTranslate; onClose: () => void }): void {
        this.t = opts.t;
        this.onClose = opts.onClose;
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
        this.rows = await loadMarketSellRows(api);
        this.lines = buildMarketSellLines(this.rows, this.t);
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

        const cw = W * CARD_W;
        const ch = H * CARD_H;
        const cx = (W - cw) / 2;
        const cy = (H - ch) / 2;
        const card = makeBox(this.node, 'Card', C_CARD);
        placeBox(card, cx, cy, cw, ch);
        card.on(Node.EventType.TOUCH_END, () => undefined);

        const titleY = ch * (1 - TITLE_H);
        this.titleLb = makeLabel(card, 'Title', 20, C_TEXT, 'left');
        placeBox(this.titleLb.node, cw * 0.03, titleY, cw * 0.45, ch * TITLE_H);
        this.silverLb = makeLabel(card, 'Silver', 18, C_GOLD, 'right');
        placeBox(this.silverLb.node, cw * 0.5, titleY, cw * 0.47, ch * TITLE_H);

        this.emptyLb = makeLabel(card, 'Empty', 18, C_SUB, 'center');
        placeBox(this.emptyLb.node, cw * 0.05, ch * 0.4, cw * 0.9, ch * 0.12);

        for (let i = 0; i < MARKET_SELL_MAX_ROWS; i++) {
            const rowTop = ch * LIST_TOP;
            const y = rowTop - (i + 1) * ch * ROW_H;
            const root = makeBox(card, `Row${i}`, C_ROW);
            placeBox(root, cw * 0.02, y + ch * ROW_H * 0.08, cw * 0.96, ch * ROW_H * 0.84);
            const rh = ch * ROW_H * 0.84;
            const name = makeLabel(root, 'Name', 17, C_TEXT, 'left');
            placeBox(name.node, cw * 0.01, 0, cw * 0.22, rh);
            const info = makeLabel(root, 'Info', 14, C_SUB, 'left');
            placeBox(info.node, cw * 0.24, 0, cw * 0.44, rh);
            const one = makeBox(root, 'SellOne', C_BTN);
            placeBox(one, cw * 0.70, rh * 0.15, cw * 0.11, rh * 0.7);
            const oneLb = makeLabel(one, 'Label', 16, C_TEXT);
            const all = makeBox(root, 'SellAll', C_BTN);
            placeBox(all, cw * 0.83, rh * 0.15, cw * 0.12, rh * 0.7);
            const allLb = makeLabel(all, 'Label', 16, C_TEXT);
            const idx = i;
            one.on(Node.EventType.TOUCH_END, () => void this.sell(idx, 1));
            all.on(Node.EventType.TOUCH_END, () => void this.sell(idx, this.lines[idx]?.sellAllQty ?? 0));
            this.slots.push({ root, name, info, one, oneLb, all, allLb });
        }

        this.msgLb = makeLabel(card, 'Message', 16, C_GOLD, 'left');
        placeBox(this.msgLb.node, cw * 0.03, ch * FOOT_H * 0.5, cw * 0.70, ch * FOOT_H * 0.9);

        const closeBtn = makeBox(card, 'Close', C_CLOSE);
        placeBox(closeBtn, cw * 0.80, ch * FOOT_H * 0.15, cw * 0.17, ch * FOOT_H * 0.7);
        const closeLb = makeLabel(closeBtn, 'Label', 18, C_TEXT);
        closeLb.string = this.t('life.market_sell.close');
        closeBtn.on(Node.EventType.TOUCH_END, () => this.close());
        this.titleLb.string = this.t('life.market_sell.title');
    }

    private render(): void {
        this.silverLb.string = marketSellSilverText(this.silver, this.t);
        this.emptyLb.string = marketSellEmptyText(this.rows, this.t);
        for (let i = 0; i < this.slots.length; i++) {
            const slot = this.slots[i];
            const line = this.lines[i];
            slot.root.active = line !== undefined;
            if (!line) continue;
            slot.name.string = this.t(line.nameKey);
            slot.info.string = this.t('life.market.rowFormat', line.priceText, line.holdText, line.bandText, line.totalText);
            slot.oneLb.string = this.t('life.market_sell.sell_one');
            slot.allLb.string = this.t('life.market_sell.sell_all');
            setBoxColor(slot.one, line.canSellOne ? C_BTN : C_BTN_OFF);
            setBoxColor(slot.all, line.canSellAll ? C_BTN : C_BTN_OFF);
            fitLabel(slot.name, slot.name.node.getComponent(UITransform)!.width, slot.name.node.getComponent(UITransform)!.height);
            fitLabel(slot.info, slot.info.node.getComponent(UITransform)!.width, slot.info.node.getComponent(UITransform)!.height);
        }
    }

    private async sell(index: number, qty: number): Promise<void> {
        const line = this.lines[index];
        if (!line || qty <= 0 || this.busy) return;
        this.busy = true;
        try {
            const out = await sellMarketItem(services().api, line.itemId, qty);
            this.msgLb.string = out.ok
                ? marketSellSoldText(out.sold, out.silver, this.t)
                : marketSellFailText(out.messageKey, this.t);
            if (out.ok) this.silver = out.balance;
            await this.refresh();
        } finally {
            this.busy = false;
        }
    }
}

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
    buildMarketSellLines, marketSellEmptyView, marketSellFailText, marketSellSilverText, marketSellSoldText,
    MARKET_SELL_MAX_ROWS, type MarketSellLineView, type MarketSellTranslate,
} from '../LifeMarketSellPanelModel';
import {
    MIN_READABLE_FONT_PX, sellEmptyGuideLayout, sellPanelLayout, SELL_PANEL_RATIO, touchAreaRect,
} from '../LifeLayoutMetrics';
import { PHONE_MIN_FONT, fitLabel, makeBox, makeLabel, newUiNode, placeBox, setBoxColor } from './LifeUiKit';

const C_SCRIM = new Color(0, 0, 0, 150);
const C_CARD = new Color(28, 32, 44, 250);
const C_ROW = new Color(44, 50, 66, 255);
const C_BTN = new Color(70, 110, 170, 255);
const C_BTN_OFF = new Color(70, 74, 84, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);

/** 資訊字級：比原本小，但允許換行；不低於可讀字級 */
const INFO_FONT = PHONE_MIN_FONT;

interface RowSlot {
    root: Node;
    name: Label;
    info: Label;
    one: Node;
    oneLb: Label;
    all: Node;
    allLb: Label;
    oneHit: Node;
    allHit: Node;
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
    private guideBtn!: Node;
    private guideLb!: Label;
    private msgLb!: Label;
    /** 生活技能入口（由畫面傳入）；沒有就不顯示「去看生活技能」按鈕 */
    private onGoSkills?: () => void;

    /** 開啟面板：清單與銀兩都從權威端重讀。 */
    public open(opts: { t: MarketSellTranslate; onClose: () => void; onGoSkills?: () => void }): void {
        this.t = opts.t;
        this.onClose = opts.onClose;
        this.onGoSkills = opts.onGoSkills;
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

        const L = sellPanelLayout(W, H, MARKET_SELL_MAX_ROWS);
        const cw = L.cardW;
        const ch = L.cardH;
        const card = makeBox(this.node, 'Card', C_CARD);
        placeBox(card, L.cardX, L.cardY, cw, ch);
        card.on(Node.EventType.TOUCH_END, () => undefined);

        const titleY = ch - L.titleH;
        this.titleLb = makeLabel(card, 'Title', PHONE_MIN_FONT, C_TEXT, 'left');
        placeBox(this.titleLb.node, cw * 0.03, titleY, cw * 0.45, L.titleH);
        this.silverLb = makeLabel(card, 'Silver', PHONE_MIN_FONT, C_GOLD, 'right');
        placeBox(this.silverLb.node, cw * 0.5, titleY, cw * 0.47, L.titleH);

        // 空狀態引導（庫房無成品）：白話文字＋可選的「去看生活技能」按鈕，比例版位、可換行
        const guide = sellEmptyGuideLayout(cw, ch);
        this.emptyLb = makeLabel(card, 'Empty', PHONE_MIN_FONT, C_SUB, 'center');
        this.emptyLb.enableWrapText = true;
        this.emptyLb.overflow = Label.Overflow.CLAMP;
        placeBox(this.emptyLb.node, guide.text.x, guide.text.y, guide.text.w, guide.text.h);
        this.guideBtn = makeBox(card, 'GuideBtn', C_BTN);
        placeBox(this.guideBtn, guide.btn.x, guide.btn.y, guide.btn.w, guide.btn.h);
        this.guideLb = makeLabel(this.guideBtn, 'Label', PHONE_MIN_FONT, C_TEXT);
        const guideHit = newUiNode('GuideHit', card);
        const guideR = touchAreaRect(guide.btn);
        placeBox(guideHit, guideR.x, guideR.y, guideR.w, guideR.h);
        guideHit.on(Node.EventType.TOUCH_END, () => this.goSkills());

        for (let i = 0; i < MARKET_SELL_MAX_ROWS; i++) {
            // 列距由列區平分，保證相鄰熱區不重疊；列高略小於列距
            const rowY = L.listTop - (i + 1) * L.rowPitch + (L.rowPitch - L.rowH) / 2;
            const root = makeBox(card, `Row${i}`, C_ROW);
            placeBox(root, cw * 0.02, rowY, cw * 0.96, L.rowH);
            const rh = L.rowH;
            const name = makeLabel(root, 'Name', PHONE_MIN_FONT, C_TEXT, 'left');
            placeBox(name.node, cw * 0.01, 0, cw * 0.22, rh);
            // 資訊列允許換行（不再靠縮字），字級不低於可讀下限
            const info = makeLabel(root, 'Info', INFO_FONT, C_SUB, 'left');
            info.enableWrapText = true;
            info.overflow = Label.Overflow.CLAMP;
            placeBox(info.node, cw * 0.24, 0, cw * 0.44, rh);

            // 視覺按鈕維持小尺寸；點擊熱區另外放透明節點，至少 MIN_TOUCH_PX
            const btnH = rh * SELL_PANEL_RATIO.btnFill;
            const btnY = (rh - btnH) / 2;
            const one = makeBox(root, 'SellOne', C_BTN);
            const oneVis = { x: cw * 0.70, y: btnY, w: cw * 0.11, h: btnH };
            placeBox(one, oneVis.x, oneVis.y, oneVis.w, oneVis.h);
            const oneLb = makeLabel(one, 'Label', PHONE_MIN_FONT, C_TEXT);
            const all = makeBox(root, 'SellAll', C_BTN);
            const allVis = { x: cw * 0.83, y: btnY, w: cw * 0.12, h: btnH };
            placeBox(all, allVis.x, allVis.y, allVis.w, allVis.h);
            const allLb = makeLabel(all, 'Label', PHONE_MIN_FONT, C_TEXT);
            const oneHit = newUiNode('SellOneHit', root);
            const oneR = touchAreaRect(oneVis);
            placeBox(oneHit, oneR.x, oneR.y, oneR.w, oneR.h);
            const allHit = newUiNode('SellAllHit', root);
            const allR = touchAreaRect(allVis);
            placeBox(allHit, allR.x, allR.y, allR.w, allR.h);
            const idx = i;
            oneHit.on(Node.EventType.TOUCH_END, () => void this.sell(idx, 1));
            allHit.on(Node.EventType.TOUCH_END, () => void this.sell(idx, this.lines[idx]?.sellAllQty ?? 0));
            this.slots.push({ root, name, info, one, oneLb, all, allLb, oneHit, allHit });
        }

        this.msgLb = makeLabel(card, 'Message', PHONE_MIN_FONT, C_GOLD, 'left');
        placeBox(this.msgLb.node, cw * 0.03, L.footH * 0.1, cw * 0.70, L.footH * 0.8);

        const closeVis = { x: cw * 0.80, y: L.footH * (1 - SELL_PANEL_RATIO.closeFill) / 2, w: cw * 0.17, h: L.footH * SELL_PANEL_RATIO.closeFill };
        const closeBtn = makeBox(card, 'Close', C_CLOSE);
        placeBox(closeBtn, closeVis.x, closeVis.y, closeVis.w, closeVis.h);
        const closeLb = makeLabel(closeBtn, 'Label', PHONE_MIN_FONT, C_TEXT);
        closeLb.string = this.t('life.market_sell.close');
        const closeHit = newUiNode('CloseHit', card);
        const closeR = touchAreaRect(closeVis);
        placeBox(closeHit, closeR.x, closeR.y, closeR.w, closeR.h);
        closeHit.on(Node.EventType.TOUCH_END, () => this.close());
        this.titleLb.string = this.t('life.market_sell.title');
    }

    private render(): void {
        this.silverLb.string = marketSellSilverText(this.silver, this.t);
        const empty = marketSellEmptyView(this.rows, this.t, this.onGoSkills !== undefined);
        this.emptyLb.node.active = empty.visible;
        this.emptyLb.string = empty.text;
        this.guideBtn.active = empty.showSkillButton;
        this.guideLb.string = empty.buttonText;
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

    /** 空狀態按鈕：先關面板，再交給畫面開生活技能入口。 */
    private goSkills(): void {
        const go = this.onGoSkills;
        if (!go) return;
        this.close();
        go();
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

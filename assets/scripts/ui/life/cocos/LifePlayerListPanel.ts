// @spec-source → 生活經濟落差表第 6 項：玩家掛單上架（PROG-2-12510）
/**
 * LifePlayerListPanel — 玩家上架選品面板（最簡版，先求有）
 *
 * 列出庫房內持有的生活成品；每列可用「−／+」選數量，按「上架」以基準單價掛到市集看板。
 *  - 單價暫用成品表的 basePrice（PM 裁決先求有；之後可再接行情）。
 *  - 扣貨與掛單寫入都在 GameSession.listPlayerGoods；這裡只畫與送命令。
 *  - 文字走 i18n 鍵，未補的鍵用白話 fallback（新鍵交翻譯管理員）。
 */
import { consignSilverOf } from '../../../core/economy/PlayerMarketListing';
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { marketSeasonUnitCap, parseNpcMarketBuyParams } from '../../../core/economy/NpcMarketBuyer';
import rawNpcBuy from '../../../../resources/data/npc-market-buyer.provisional.json';
import { PHONE_MIN_FONT, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import { makePager, tapButton, type Pager } from './LifeListingBoardPanel';
import { pageRange } from '../LifeListingBoardModel';
import { touchAreaRect } from '../LifeLayoutMetrics';

const C_SCRIM = new Color(0, 0, 0, 150);
const C_CARD = new Color(28, 32, 44, 250);
const C_ROW = new Color(44, 50, 66, 255);
const C_BTN = new Color(70, 110, 170, 255);
const C_BUY = new Color(70, 120, 90, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);

/** 一頁列數；列高 48，按鈕熱區才能 ≥44。 */
const ROWS_PER_PAGE = 5;
/** 一筆掛單件數上限＝市集每季需求件數；超過會永遠賣不掉。 */
const MAX_LOT = marketSeasonUnitCap(parseNpcMarketBuyParams(rawNpcBuy));
/** 上架失敗原因 → [i18n 鍵, 中文後備] */
const REASON_ZH: Record<string, [string, string]> = {
    'no-stock': ['life.player_list.reason.no_stock', '庫房數量不足'],
    'bad-count': ['life.player_list.reason.bad_count', '數量不對'],
    'bad-price': ['life.player_list.reason.bad_price', '單價不對'],
    'bad-good': ['life.player_list.reason.bad_good', '找不到這個成品'],
    'bad-season': ['life.player_list.reason.bad_season', '季數不對'],
    'missing-field': ['life.player_list.reason.missing_field', '資料不完整'],
    'no-api': ['life.player_list.reason.no_api', '目前無法上架'],
};

interface GoodRow { goodId: string; count: number; basePrice: number; name: string }

const { ccclass } = _decorator;

@ccclass('LifePlayerListPanel')
export class LifePlayerListPanel extends Component {
    private onClose: () => void = () => undefined;
    private built = false;
    private goods: GoodRow[] = [];
    private page = 0;
    private pager!: Pager;
    private qty: Map<string, number> = new Map();
    private rowRoots: Node[] = [];
    private rowLbs: Label[] = [];
    private qtyLbs: Label[] = [];
    private statusLb!: Label;
    private emptyLb!: Label;
    private leftLb!: Label;
    private t: (key: string, ...args: string[]) => string = (k) => k;
    private statusMsg = '';

    public open(opts: { onClose: () => void; t?: (key: string, ...args: string[]) => string }): void {
        if (opts.t) this.t = opts.t;
        this.onClose = opts.onClose;
        this.node.active = true;
        if (!this.built) this.build();
        void this.refresh();
    }

    public close(): void {
        this.node.active = false;
        this.onClose();
    }

    private async refresh(): Promise<void> {
        const all = await services().session.playerStockedGoods();
        const range = pageRange(all.length, ROWS_PER_PAGE, this.page);
        this.page = range.page;
        this.pager.show(range.page, range.pageCount);
        this.goods = all.slice(range.start, range.end);
        for (const g of this.goods) {
            const cur = this.qty.get(g.goodId) ?? 1;
            this.qty.set(g.goodId, Math.max(1, Math.min(cur, g.count)));
        }
        this.emptyLb.string = this.goods.length === 0 ? services().i18n.tr('life.player_list.empty', '庫房裡沒有可上架的成品') : '';
        this.statusLb.string = this.statusMsg;
        const left = String(services().session.playerSeasonSellLeft);
        const text = this.t('life.listing_board.season_left', left);
        this.leftLb.string = text === 'life.listing_board.season_left' ? `本季還能賣 ${left} 件` : text;
        for (let i = 0; i < this.rowRoots.length; i++) {
            const g = this.goods[i];
            this.rowRoots[i].active = g !== undefined;
            if (!g) continue;
            this.rowLbs[i].string = services().i18n.tr('life.player_list.row', '{0}　單價 {1} 銀兩　庫房 {2}', g.name, String(consignSilverOf(g.basePrice)), String(g.count));
            this.qtyLbs[i].string = String(this.qty.get(g.goodId) ?? 1);
        }
    }

    private step(index: number, delta: number): void {
        const g = this.goods[index];
        if (!g) return;
        const next = Math.max(1, Math.min((this.qty.get(g.goodId) ?? 1) + delta, g.count, MAX_LOT));
        this.qty.set(g.goodId, next);
        this.qtyLbs[index].string = String(next);
    }

    private async list(index: number): Promise<void> {
        const g = this.goods[index];
        if (!g) return;
        const count = this.qty.get(g.goodId) ?? 1;
        const res = await services().session.listPlayerGoods(g.goodId, count, g.basePrice);
        if (res.ok === false && res.reason === 'busy') return;
        const [failKey, failZh] = REASON_ZH[(res as { reason: string }).reason] ?? ['life.player_list.fail', '上架失敗'];
        this.statusMsg = res.ok === true ? services().i18n.tr('life.player_list.listed', '已上架 {0} × {1}', g.name, String(count)) : services().i18n.tr(failKey, failZh);
        await this.refresh();
    }

    private build(): void {
        this.built = true;
        const ui = this.node.getComponent(UITransform);
        const W = ui?.width ?? 812;
        const H = ui?.height ?? 375;
        const scrim = makeBox(this.node, 'Scrim', C_SCRIM);
        placeBox(scrim, 0, 0, W, H);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);

        const cw = W * 0.92;
        const ch = H * 0.9;
        const card = makeBox(this.node, 'Card', C_CARD);
        placeBox(card, (W - cw) / 2, (H - ch) / 2, cw, ch);
        card.on(Node.EventType.TOUCH_END, () => undefined);

        const title = makeLabel(card, 'Title', PHONE_MIN_FONT, C_TEXT, 'left');
        title.string = services().i18n.tr('life.player_list.title', '上架成品');
        placeBox(title.node, cw * 0.03, ch * 0.86, cw * 0.44, ch * 0.13);
        this.leftLb = makeLabel(card, 'SeasonLeft', PHONE_MIN_FONT, C_SUB, 'right');
        placeBox(this.leftLb.node, cw * 0.49, ch * 0.86, cw * 0.48, ch * 0.13);

        this.emptyLb = makeLabel(card, 'Empty', PHONE_MIN_FONT, C_SUB, 'center');
        placeBox(this.emptyLb.node, cw * 0.05, ch * 0.45, cw * 0.9, ch * 0.12);

        const rowH = ch * 0.142;
        for (let i = 0; i < ROWS_PER_PAGE; i++) {
            const y = ch * 0.86 - (i + 1) * rowH;
            const root = makeBox(card, `Row${i}`, C_ROW);
            placeBox(root, cw * 0.02, y + rowH * 0.08, cw * 0.96, rowH * 0.84);
            const lb = makeLabel(root, 'Text', PHONE_MIN_FONT, C_TEXT, 'left');
            placeBox(lb.node, cw * 0.01, 0, cw * 0.52, rowH * 0.84);

            const minus = makeBox(root, 'Minus', C_BTN);
            placeBox(minus, cw * 0.55, rowH * 0.12, cw * 0.07, rowH * 0.6);
            const minusLb = makeLabel(minus, 'L', PHONE_MIN_FONT, C_TEXT);
            minusLb.string = '−';
            const qtyLb = makeLabel(root, 'Qty', PHONE_MIN_FONT, C_TEXT, 'center');
            placeBox(qtyLb.node, cw * 0.63, rowH * 0.12, cw * 0.06, rowH * 0.6);
            const plus = makeBox(root, 'Plus', C_BTN);
            placeBox(plus, cw * 0.70, rowH * 0.12, cw * 0.07, rowH * 0.6);
            const plusLb = makeLabel(plus, 'L', PHONE_MIN_FONT, C_TEXT);
            plusLb.string = '+';
            const listBtn = makeBox(root, 'List', C_BUY);
            placeBox(listBtn, cw * 0.79, rowH * 0.12, cw * 0.15, rowH * 0.6);
            const listLb = makeLabel(listBtn, 'L', PHONE_MIN_FONT, C_TEXT);
            listLb.string = services().i18n.tr('life.player_list.list_btn', '上架');

            const idx = i;
            const hit = (name: string, x: number, w: number, onTap: () => void): void => {
                const area = newUiNode(name, root);
                const r = touchAreaRect({ x: cw * x, y: rowH * 0.12, w: cw * w, h: rowH * 0.6 });
                placeBox(area, r.x, r.y, r.w, r.h);
                tapButton(area, onTap);
            };
            hit('MinusHit', 0.55, 0.07, () => this.step(idx, -1));
            hit('PlusHit', 0.70, 0.07, () => this.step(idx, 1));
            hit('ListHit', 0.79, 0.15, () => void this.list(idx));
            this.rowRoots.push(root);
            this.rowLbs.push(lb);
            this.qtyLbs.push(qtyLb);
        }

        this.statusLb = makeLabel(card, 'Status', PHONE_MIN_FONT, C_SUB, 'left');
        placeBox(this.statusLb.node, cw * 0.03, ch * 0.01, cw * 0.40, ch * 0.13);
        this.pager = makePager(card, cw * 0.45, ch * 0.01, cw * 0.32, ch * 0.13, (delta) => {
            this.page += delta;
            this.statusMsg = '';
            void this.refresh();
        });

        const closeBtn = makeBox(card, 'Close', C_CLOSE);
        placeBox(closeBtn, cw * 0.80, ch * 0.01, cw * 0.17, ch * 0.135);
        const closeLb = makeLabel(closeBtn, 'Label', PHONE_MIN_FONT, C_TEXT);
        closeLb.string = services().i18n.tr('life.listing_board.close', '關閉');
        tapButton(closeBtn, () => this.close());
    }
}

/** 建立上架面板並開啟（節點寬高對齊父節點）。 */
export function openPlayerListNode(parent: Node, name: string, onClose: () => void, t?: (key: string, ...args: string[]) => string): Node {
    const root = newUiNode(name, parent);
    root.getComponent(UITransform)!.setContentSize(parent.getComponent(UITransform)!.width, parent.getComponent(UITransform)!.height);
    // 場景根節點原點在中心，面板自己以左下為原點（同城市地圖面板的擺法）
    const pui = parent.getComponent(UITransform)!;
    root.setPosition(-pui.width * pui.anchorX, -pui.height * pui.anchorY, 0);
    const panel = root.addComponent(LifePlayerListPanel);
    panel.open({ t, onClose: () => { if (root.isValid) root.destroy(); onClose(); } });
    return root;
}

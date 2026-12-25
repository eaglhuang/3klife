// @spec-source → 生活經濟落差表第 8 項：市集掛單看板（唯讀，PROG-2-10945）
/**
 * LifeListingBoardPanel — 市集掛單看板（唯讀 Cocos 畫面端）
 *
 * 文字組裝在 ui/life/LifeListingBoardModel.ts，列排序與上限在 core/economy/MarketListingBoard.ts（純邏輯）；
 * 資料只經 market.list.query 讀取，不碰存檔。本面板沒有任何寫入命令。
 *  - 顯示：標題、當季成交摘要一行、掛單列（賣家、品名、數量、單價）、空狀態「市集今天很安靜」。
 *  - 版面用父節點寬高比例定位（placeBox），不寫死像素；812x375 橫式不爆版。
 *  - 單頁最多顯示 LISTING_VISIBLE_ROWS 列，其餘以「另有 N 筆」一行帶過（尚未做捲動）。
 *  - 文字全走 i18n 鍵（t 由 open() 注入）。
 */
import { tapGuard } from '../../../core/systems/TapGuardCore';
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { isApiFail } from '../../../shared/api/ApiProtocol';
import { DEFAULT_LIFE_GOODS } from '../../../core/economy/LifeProductStock';
import { buildListingBoardLabels, buildListingBoardScreen, formatListingRowText, type ListingBoardQueryResult, type ListingBoardTranslate } from '../LifeListingBoardModel';
import { parseMarketListingBoardParams } from '../../../core/economy/MarketListingBoard';
import { PLAYER_SELLER_ID } from '../../../core/economy/PlayerMarketListing';
import boardJson from '../../../../resources/data/market-listing-board.provisional.json';
import { makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import { openPlayerListNode } from './LifePlayerListPanel';

const C_SCRIM = new Color(0, 0, 0, 150);
const C_CARD = new Color(28, 32, 44, 250);
const C_ROW = new Color(44, 50, 66, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);
const C_BUY = new Color(70, 120, 90, 255);
const C_BUY_OFF = new Color(80, 84, 96, 255);

/** 買進結果的白話文（i18n 鍵未補前用 fallback；新鍵交翻譯管理員）。 */
const BUY_REASON_ZH: Record<string, string> = {
    'not-found': '找不到這筆掛單',
    'already-settled': '這筆已經成交',
    'self-listing': '不能買自己的掛單',
    'no-treasury': '府庫還沒蓋，先到內政蓋一間',
    'insufficient-gold': '府庫黃金不足',
    'grant-failed': '買進失敗，請再試一次',
    'no-api': '目前無法交易',
};

/** 點擊按鈕：TOUCH_START 先吃掉，避免點擊穿到遮罩而關閉面板；TOUCH_END 才執行。 */
export function tapButton(node: Node, onTap: () => void): void {
    node.on(Node.EventType.TOUCH_START, () => undefined);
    node.on(Node.EventType.TOUCH_END, onTap);
}

/** 版面比例（相對於面板根節點；原點在左下） */
const CARD_W = 0.92;
const CARD_H = 0.9;
const TITLE_H = 0.13;
const SUMMARY_H = 0.09;
const LIST_TOP = 0.78;
const ROW_H = 0.105;
const FOOT_H = 0.12;
const LISTING_VISIBLE_ROWS = 6;

const { ccclass } = _decorator;

/** 成品道具 id（ITEM_GOOD_SMITHING）→ 成品表內建 zh-TW 名；i18n 沒有品名時的退回（PROG-2-12510 後續） */
function productNameOfItem(itemId: string): string | undefined {
    const good = DEFAULT_LIFE_GOODS.get(itemId.replace(/^ITEM_/, '').toLowerCase());
    return good?.name?.['zh-TW'];
}

@ccclass('LifeListingBoardPanel')
export class LifeListingBoardPanel extends Component {
    private t: ListingBoardTranslate = (k) => k;
    private onClose: () => void = () => undefined;
    private built = false;
    private rowLbs: Label[] = [];
    private rowNodes: Node[] = [];
    private buyNodes: Node[] = [];
    private buyLbs: Label[] = [];
    private rowListingIds: string[] = [];
    private statusMsg = '';
    private titleLb!: Label;
    private summaryLb!: Label;
    private emptyLb!: Label;
    private moreLb!: Label;

    /** 開啟看板：每次開啟都重讀 market.list.query。 */
    public open(opts: { t: ListingBoardTranslate; onClose: () => void }): void {
        this.t = opts.t;
        this.onClose = opts.onClose;
        this.node.active = true;
        if (!this.built) this.build();
        void this.refresh();
    }

    public close(): void {
        this.node.active = false;
        this.statusMsg = '';
        this.onClose();
    }

    /** 買進鈕文字：i18n 鍵未補時用 fallback「買」。 */
    private buyText(): string {
        const v = this.t('life.listing_board.buy');
        return v === 'life.listing_board.buy' ? '買' : v;
    }

    private async refresh(): Promise<void> {
        const res = await services().api.cmd<ListingBoardQueryResult>('market.list.query', {});
        const data: ListingBoardQueryResult = isApiFail(res) ? { listings: [], settled: [], season: 0 } : res.result;
        const params = parseMarketListingBoardParams(boardJson);
        const t = this.t;
        // 武將名由名冊（session.roster）查；查無時模型改用通用稱呼，不露出內部 id
        const labels = buildListingBoardLabels(services().session.roster, t, productNameOfItem);
        const screen = buildListingBoardScreen(data, labels, params, t, LISTING_VISIBLE_ROWS);

        this.summaryLb.string = screen.summaryText;
        this.emptyLb.string = screen.emptyText;
        this.moreLb.string = [screen.moreText, this.statusMsg].filter((s) => s.length > 0).join('　');
        const shown = screen.view.rows;
        // 玩家自己的掛單不顯示買進鈕（核心也會拒絕）
        const playerIds = new Set((data.listings ?? []).filter((l) => l.sellerId === PLAYER_SELLER_ID).map((l) => l.id));
        this.rowListingIds = [];
        for (let i = 0; i < this.rowNodes.length; i++) {
            const row = shown[i];
            this.rowNodes[i].active = row !== undefined;
            if (row) {
                this.rowLbs[i].string = formatListingRowText(row, t);
                this.rowListingIds[i] = row.listingId;
                this.buyNodes[i].active = !playerIds.has(row.listingId);
            }
        }
    }

    /** 買進一筆掛單：府庫黃金付款（核心扣款，失敗不改狀態）。 */
    private async buy(index: number): Promise<void> {
        const listingId = this.rowListingIds[index];
        if (!listingId) return;
        const res = await services().session.buyMarketListing(listingId);
        if (res.ok === false && res.reason === 'busy') return;
        if (res.ok === true) this.statusMsg = `已買進，付出 ${res.price} 黃金`;
        else this.statusMsg = BUY_REASON_ZH[(res as { reason: string }).reason] ?? '買進失敗';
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

        const cw = W * CARD_W;
        const ch = H * CARD_H;
        const cx = (W - cw) / 2;
        const cy = (H - ch) / 2;
        const card = makeBox(this.node, 'Card', C_CARD);
        placeBox(card, cx, cy, cw, ch);
        card.on(Node.EventType.TOUCH_END, () => undefined);

        const titleY = ch * (1 - TITLE_H);
        this.titleLb = makeLabel(card, 'Title', 20, C_TEXT, 'left');
        placeBox(this.titleLb.node, cw * 0.03, titleY, cw * 0.94, ch * TITLE_H);

        const summaryY = ch * (1 - TITLE_H - SUMMARY_H);
        this.summaryLb = makeLabel(card, 'Summary', 16, C_GOLD, 'left');
        placeBox(this.summaryLb.node, cw * 0.03, summaryY, cw * 0.94, ch * SUMMARY_H);

        this.emptyLb = makeLabel(card, 'Empty', 18, C_SUB, 'center');
        placeBox(this.emptyLb.node, cw * 0.05, ch * 0.4, cw * 0.9, ch * 0.12);

        for (let i = 0; i < LISTING_VISIBLE_ROWS; i++) {
            const y = ch * LIST_TOP - (i + 1) * ch * ROW_H;
            const rh = ch * ROW_H * 0.84;
            const root = makeBox(card, `Row${i}`, C_ROW);
            placeBox(root, cw * 0.02, y + ch * ROW_H * 0.08, cw * 0.96, rh);
            const lb = makeLabel(root, 'Text', 16, C_TEXT, 'left');
            placeBox(lb.node, cw * 0.01, 0, cw * 0.74, rh);
            const buyBtn = makeBox(root, 'Buy', C_BUY);
            placeBox(buyBtn, cw * 0.78, rh * 0.12, cw * 0.17, rh * 0.76);
            const buyLb = makeLabel(buyBtn, 'Label', 15, C_TEXT);
            buyLb.string = this.buyText();
            const idx = i;
            tapButton(buyBtn, () => void tapGuard.runExclusive(() => this.buy(idx)));
            this.rowNodes.push(root);
            this.rowLbs.push(lb);
            this.buyNodes.push(buyBtn);
            this.buyLbs.push(buyLb);
        }

        this.moreLb = makeLabel(card, 'More', 14, C_SUB, 'left');
        placeBox(this.moreLb.node, cw * 0.03, ch * FOOT_H * 0.5, cw * 0.62, ch * FOOT_H * 0.9);

        const listBtn = makeBox(card, 'PlayerList', C_BUY);
        placeBox(listBtn, cw * 0.60, ch * FOOT_H * 0.15, cw * 0.17, ch * FOOT_H * 0.7);
        const listLb = makeLabel(listBtn, 'Label', 18, C_TEXT);
        listLb.string = this.t('life.listing_board.sell') === 'life.listing_board.sell' ? '上架' : this.t('life.listing_board.sell');
        tapButton(listBtn, () => { openPlayerListNode(this.node.parent ?? this.node, 'PlayerListPanel', () => void this.refresh(), this.t); });

        const closeBtn = makeBox(card, 'Close', C_CLOSE);
        placeBox(closeBtn, cw * 0.80, ch * FOOT_H * 0.15, cw * 0.17, ch * FOOT_H * 0.7);
        const closeLb = makeLabel(closeBtn, 'Label', 18, C_TEXT);
        closeLb.string = this.t('life.listing_board.close');
        tapButton(closeBtn, () => this.close());
        this.titleLb.string = this.t('life.listing_board.title');
    }
}

/** 建立看板節點並開啟（由畫面端呼叫；節點寬高對齊父節點）。 */
export function openListingBoardNode(parent: Node, name: string, t: ListingBoardTranslate): Node {
    const root = newUiNode(name, parent);
    root.getComponent(UITransform)!.setContentSize(parent.getComponent(UITransform)!.width, parent.getComponent(UITransform)!.height);
    // 場景根節點原點在中心，面板自己以左下為原點（同城市地圖面板的擺法）
    const pui = parent.getComponent(UITransform)!;
    root.setPosition(-pui.width * pui.anchorX, -pui.height * pui.anchorY, 0);
    const panel = root.addComponent(LifeListingBoardPanel);
    panel.open({ t, onClose: () => { if (root.isValid) root.destroy(); } });
    return root;
}

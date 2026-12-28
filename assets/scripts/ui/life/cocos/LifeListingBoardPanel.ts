// @spec-source → 生活經濟落差表第 8 項：市集掛單看板（唯讀，PROG-2-10945）
/**
 * LifeListingBoardPanel — 市集掛單看板（Cocos 畫面端）
 *
 * 文字組裝在 ui/life/LifeListingBoardModel.ts，列排序與上限在 core/economy/MarketListingBoard.ts（純邏輯）；
 * 資料只經 market.list.query 讀取，不碰存檔。寫入只有買進與自己掛單的下架（都經 GameSession）。
 *  - 顯示：標題、當季成交摘要一行、掛單列（賣家、品名、數量、單價）、空狀態「市集今天很安靜」。
 *  - 版面用父節點寬高比例定位（placeBox），不寫死像素；812x375 橫式不爆版。
 *  - 單頁 LISTING_VISIBLE_ROWS 列，其餘用標題列右側的翻頁鈕看。
 *  - 文字全走 i18n 鍵（t 由 open() 注入）。
 */
import { CONSIGN_SOLD_ZH, SILVER_BOARD_ZH } from './LifeSilverZh';
import { tapGuard } from '../../../core/systems/TapGuardCore';
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { isApiFail } from '../../../shared/api/ApiProtocol';
import { DEFAULT_LIFE_GOODS } from '../../../core/economy/LifeProductStock';
import { buildListingBoardLabels, buildListingBoardScreen, formatListingRowText, type ListingBoardQueryResult, type ListingBoardTranslate } from '../LifeListingBoardModel';
import { parseMarketListingBoardParams } from '../../../core/economy/MarketListingBoard';
import { listingRootId, playerSaleSilver, PLAYER_SELLER_ID } from '../../../core/economy/PlayerMarketListing';
import { GachaSpendConfirmGate } from '../../../core/gacha/GachaSpendConfirmGate';
import { touchAreaRect } from '../LifeLayoutMetrics';
import walletJson from '../../../../resources/data/economy-wallet.provisional.json';
import boardJson from '../../../../resources/data/market-listing-board.provisional.json';
import { MaterialPlate } from '../../components/MaterialPlate';
import { PHONE_MIN_FONT, makeBox, makeLabel, newUiNode, placeBox, setBoxColor } from './LifeUiKit';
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
const C_DELIST = new Color(150, 100, 50, 255);

/** 買進結果的白話文（i18n 鍵未補前用 fallback；新鍵交翻譯管理員）。 */
/** 買進失敗原因 → [i18n 鍵, 中文後備] */
const BUY_REASON_ZH: Record<string, [string, string]> = {
    'not-found': ['life.listing_board.reason.not_found', '找不到這筆掛單'],
    'already-settled': ['life.listing_board.reason.already_settled', '這筆已經成交'],
    'self-listing': ['life.listing_board.reason.self_listing', '不能買自己的掛單'],
    'no-treasury': ['ui.treasury.not_built', '府庫還沒蓋，先到內政蓋一間'],
    'insufficient-silver': ['life.listing_board.reason.insufficient_silver', '銀兩不足'],
    'grant-failed': ['life.listing_board.reason.grant_failed', '買進失敗，請再試一次'],
    'no-api': ['life.listing_board.reason.no_api', '目前無法交易'],
};

/** 下架與買進同義、可沿用同一句的原因（grant-failed 那句講「買進」，不沿用） */
const DELIST_REASONS = ['not-found', 'already-settled', 'no-api'];

/** 點擊按鈕：TOUCH_START 先吃掉，避免點擊穿到遮罩而關閉面板；TOUCH_END 才執行。 */
export function tapButton(node: Node, onTap: () => void): void {
    node.on(Node.EventType.TOUCH_START, () => undefined);
    node.on(Node.EventType.TOUCH_END, onTap);
}

export interface Pager { show(page: number, pageCount: number): void }

/** 翻頁列（上一頁／頁碼／下一頁，白瓷鈕）；只有一頁就整列藏起來。熱區高寬都 ≥44。 */
export function makePager(parent: Node, x: number, y: number, w: number, h: number, onStep: (delta: number) => void): Pager {
    const root = newUiNode('Pager', parent);
    placeBox(root, x, y, w, h);
    const hh = Math.max(44, h);
    const bw = Math.max(44, w * 0.3);
    const button = (name: string, bx: number, text: string, delta: number): void => {
        const btn = makeBox(root, name, C_ROW);
        placeBox(btn, bx, (h - hh) / 2, bw, hh);
        const lb = makeLabel(btn, 'Label', PHONE_MIN_FONT, C_TEXT);
        lb.string = text;
        tapButton(btn, () => onStep(delta));
        MaterialPlate.attach(btn, { material: 'porcelain', kind: 'sub' });
    };
    button('Prev', 0, '‹', -1);
    button('Next', w - bw, '›', 1);
    const pageLb = makeLabel(root, 'Page', PHONE_MIN_FONT, C_TEXT, 'center');
    placeBox(pageLb.node, bw, 0, w - bw * 2, h);
    root.active = false;
    return {
        show(page: number, pageCount: number): void {
            root.active = pageCount > 1;
            pageLb.string = `${page + 1}/${pageCount}`;
        },
    };
}

/** 版面比例（相對於面板根節點；原點在左下） */
const CARD_W = 0.92;
const CARD_H = 0.9;
const TITLE_H = 0.13;
const SUMMARY_H = 0.09;
const LIST_TOP = 0.78;
/** 列距在 375 高時 ≥44，按鈕熱區不互相重疊 */
const ROW_H = 0.132;
const FOOT_H = 0.12;
const LISTING_VISIBLE_ROWS = 5;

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
    private rowOwn: boolean[] = [];
    private rowCounts: Map<string, number> = new Map();
    /** 下架二次確認（沿用扣款確認閘：連按不算第二下） */
    private delistGate = new GachaSpendConfirmGate();
    private statusMsg = '';
    private titleLb!: Label;
    private summaryLb!: Label;
    private emptyLb!: Label;
    private moreLb!: Label;
    private page = 0;
    private pager!: Pager;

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
        this.page = 0;
        this.delistGate = new GachaSpendConfirmGate();
        this.onClose();
    }

    /** 買進鈕文字：i18n 鍵未補時用 fallback「買」。 */
    private buyText(): string {
        const v = this.t('life.listing_board.buy');
        return v === 'life.listing_board.buy' ? '買' : v;
    }

    /** i18n 鍵未補時用白話 fallback。 */
    /** 銀兩列與摘要的新鍵併進總檔前，用中文後備（鍵見 i18n-requests/1228-a-life-silver.json） */
    private readonly boardText: ListingBoardTranslate = (key, ...args) => {
        const v = this.t(key, ...args);
        const zh = SILVER_BOARD_ZH[key];
        return v === key && zh ? zh.replace(/\{(\d+)\}/g, (_m, n: string) => args[Number(n)] ?? '') : v;
    };

    private text(key: string, fallback: string, arg?: string): string {
        const v = arg === undefined ? this.t(key) : this.t(key, arg);
        return v === key ? fallback : v;
    }

    private consignText(silver: number): string {
        const key = 'life.market.consign_sold_silver';
        const v = this.t(key, String(silver));
        return v === key ? CONSIGN_SOLD_ZH.replace('{0}', String(silver)) : v;
    }

    private async refresh(): Promise<void> {
        const res = await services().api.cmd<ListingBoardQueryResult>('market.list.query', {});
        const data: ListingBoardQueryResult = isApiFail(res) ? { listings: [], settled: [], season: 0 } : res.result;
        const params = parseMarketListingBoardParams(boardJson);
        const t = this.boardText;
        // 武將名由名冊（session.roster）查；查無時模型改用通用稱呼，不露出內部 id
        const labels = buildListingBoardLabels(services().session.roster, t, productNameOfItem);
        const screen = buildListingBoardScreen(data, labels, params, t, LISTING_VISIBLE_ROWS, PLAYER_SELLER_ID, this.page);
        this.page = screen.page;
        this.pager.show(screen.page, screen.pageCount);

        // 本季寄售成交實得的家族銀兩
        const sale = playerSaleSilver(
            (data.settled ?? []).filter((l) => l.sellerId === PLAYER_SELLER_ID && l.settledAt === data.season)
                .map((l) => ({ price: l.count * l.unitPriceGold, buyerId: l.buyerId })),
            walletJson.marketTaxRate,
        );
        const saleText = sale.count === 0 ? '' : this.consignText(sale.silver);
        this.summaryLb.string = [screen.summaryText, saleText].filter((s) => s.length > 0).join('　');
        this.emptyLb.string = screen.emptyText;
        this.moreLb.string = [screen.moreText, this.statusMsg].filter((s) => s.length > 0).join('　');
        const shown = screen.view.rows;
        // 玩家自己的掛單顯示「下架」而不是買進；件數以整次上架（含分季拆筆）合計
        this.rowCounts = new Map();
        for (const l of data.listings ?? []) {
            if (l.sellerId !== PLAYER_SELLER_ID) continue;
            const root = listingRootId(l.id);
            this.rowCounts.set(root, (this.rowCounts.get(root) ?? 0) + l.count);
        }
        const playerIds = new Set((data.listings ?? []).filter((l) => l.sellerId === PLAYER_SELLER_ID).map((l) => l.id));
        this.rowListingIds = [];
        for (let i = 0; i < this.rowNodes.length; i++) {
            const row = shown[i];
            this.rowNodes[i].active = row !== undefined;
            if (row) {
                const own = playerIds.has(row.listingId);
                this.rowLbs[i].string = formatListingRowText(row, t);
                this.rowListingIds[i] = row.listingId;
                this.rowOwn[i] = own;
                this.buyLbs[i].string = own ? this.text('life.listing_board.delist', '下架') : this.buyText();
                setBoxColor(this.buyNodes[i], own ? C_DELIST : C_BUY);
            }
        }
    }

    /** 買進一筆掛單：家族銀兩付款（核心扣款，失敗不改狀態）。 */
    private async buy(index: number): Promise<void> {
        const listingId = this.rowListingIds[index];
        if (!listingId) return;
        const res = await services().session.buyMarketListing(listingId);
        if (res.ok === false && res.reason === 'busy') return;
        if (res.ok === true) this.statusMsg = this.text('life.listing_board.bought_silver', `已買進，付出 ${res.price} 銀兩`, String(res.price));
        else { const [k, zh] = BUY_REASON_ZH[(res as { reason: string }).reason] ?? ['life.listing_board.buy_fail', '買進失敗']; this.statusMsg = services().i18n.tr(k, zh); }
        await this.refresh();
    }

    /** 下架自己的掛單：按兩次才執行，貨退回庫房、不收費。 */
    private async delist(index: number): Promise<void> {
        const listingId = this.rowListingIds[index];
        if (!listingId) return;
        const root = listingRootId(listingId);
        const tap = this.delistGate.tap(root);
        if (tap === 'ignore') return;
        if (tap === 'prompt') {
            const n = String(this.rowCounts.get(root) ?? 0);
            this.statusMsg = this.text('life.listing_board.delist_confirm', `再按一次下架，退回 ${n} 件`, n);
        } else {
            const res = await services().session.delistPlayerGoods(listingId);
            this.statusMsg = res.ok === true
                ? this.text('life.listing_board.delisted', `已下架，退回 ${res.count} 件`, String(res.count))
                : DELIST_REASONS.indexOf((res as { reason: string }).reason) >= 0
                    ? services().i18n.tr(...BUY_REASON_ZH[(res as { reason: string }).reason])
                    : this.text('life.listing_board.delist_fail', '下架失敗');
        }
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
        this.titleLb = makeLabel(card, 'Title', PHONE_MIN_FONT, C_TEXT, 'left');
        placeBox(this.titleLb.node, cw * 0.03, titleY, cw * 0.55, ch * TITLE_H);
        this.pager = makePager(card, cw * 0.65, titleY, cw * 0.32, ch * TITLE_H, (delta) => {
            this.page += delta;
            this.statusMsg = '';
            void this.refresh();
        });

        const summaryY = ch * (1 - TITLE_H - SUMMARY_H);
        this.summaryLb = makeLabel(card, 'Summary', PHONE_MIN_FONT, C_GOLD, 'left');
        placeBox(this.summaryLb.node, cw * 0.03, summaryY, cw * 0.94, ch * SUMMARY_H);

        this.emptyLb = makeLabel(card, 'Empty', PHONE_MIN_FONT, C_SUB, 'center');
        placeBox(this.emptyLb.node, cw * 0.05, ch * 0.4, cw * 0.9, ch * 0.12);

        for (let i = 0; i < LISTING_VISIBLE_ROWS; i++) {
            const y = ch * LIST_TOP - (i + 1) * ch * ROW_H;
            const rh = ch * ROW_H * 0.84;
            const root = makeBox(card, `Row${i}`, C_ROW);
            placeBox(root, cw * 0.02, y + ch * ROW_H * 0.08, cw * 0.96, rh);
            const lb = makeLabel(root, 'Text', PHONE_MIN_FONT, C_TEXT, 'left');
            placeBox(lb.node, cw * 0.01, 0, cw * 0.74, rh);
            const buyBtn = makeBox(root, 'Buy', C_BUY);
            placeBox(buyBtn, cw * 0.78, rh * 0.12, cw * 0.17, rh * 0.76);
            const buyLb = makeLabel(buyBtn, 'Label', PHONE_MIN_FONT, C_TEXT);
            buyLb.string = this.buyText();
            const idx = i;
            const hit = newUiNode('BuyHit', root);
            const hr = touchAreaRect({ x: cw * 0.78, y: rh * 0.12, w: cw * 0.17, h: rh * 0.76 });
            placeBox(hit, hr.x, hr.y, hr.w, hr.h);
            tapButton(hit, () => void tapGuard.runExclusive(() => (this.rowOwn[idx] ? this.delist(idx) : this.buy(idx))));
            this.rowNodes.push(root);
            this.rowLbs.push(lb);
            this.buyNodes.push(buyBtn);
            this.buyLbs.push(buyLb);
        }

        this.moreLb = makeLabel(card, 'More', PHONE_MIN_FONT, C_SUB, 'left');
        placeBox(this.moreLb.node, cw * 0.03, ch * FOOT_H * 0.1, cw * 0.55, ch * FOOT_H * 0.9);

        const listBtn = makeBox(card, 'PlayerList', C_BUY);
        placeBox(listBtn, cw * 0.60, ch * FOOT_H * 0.15, cw * 0.17, ch * FOOT_H * 0.7);
        const listLb = makeLabel(listBtn, 'Label', PHONE_MIN_FONT, C_TEXT);
        listLb.string = this.t('life.listing_board.sell') === 'life.listing_board.sell' ? '上架' : this.t('life.listing_board.sell');
        tapButton(listBtn, () => { openPlayerListNode(this.node.parent ?? this.node, 'PlayerListPanel', () => void this.refresh(), this.t); });

        const closeBtn = makeBox(card, 'Close', C_CLOSE);
        placeBox(closeBtn, cw * 0.80, ch * FOOT_H * 0.15, cw * 0.17, ch * FOOT_H * 0.7);
        const closeLb = makeLabel(closeBtn, 'Label', PHONE_MIN_FONT, C_TEXT);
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

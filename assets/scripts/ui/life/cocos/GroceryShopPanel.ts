// @spec-source → 雜貨鋪買賣（PROG-2-11275）；練手藝沿用生活技能練習面板的做豆腐（timing）
/**
 * GroceryShopPanel — 雜貨鋪三分頁面板（買、賣、練手藝）
 *
 * 交易邏輯全在 core/economy/GroceryShopController（純邏輯）；這裡只負責畫面：
 *  - 三個分頁：買（品項＋季價＋買一份）、賣（作品＋季價＋賣掉，傳家寶不可賣）、練手藝（開做豆腐）；
 *  - 列表節點重用：列的節點池只增不減，切頁只改內容與 active；
 *  - 版面以父節點比例（0～1）定位，文字全走 i18n key（t 由外部注入）；
 *  - 結果訊息用一行字，不彈窗。
 */
import { tapGuard } from '../../../core/systems/TapGuardCore';
import { services } from '../../../core/managers/ServiceLoader';
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import type { GroceryShopController, GroceryShopOutcome, GroceryBuyRow, GroceryWorkRow } from '../../../core/economy/GroceryShopController';
import type { GroceryBuyFilter } from '../../../core/economy/GroceryShopModel';
import { PHONE_MIN_FONT, makeBox, makeLabel, newUiNode, onTapButton, placeBox, setBoxColor } from './LifeUiKit';
import { makePager, type Pager } from './LifeListingBoardPanel';
import { pageRange } from '../LifeListingBoardModel';
import type { Translate } from './LifePanelView';
import { zhTrOf } from '../../../shared/ZhTr';
import { GROCERY_SHOP_ZH } from './LifeGroceryShopZh';

const C_SCRIM = new Color(0, 0, 0, 150);
const C_PANEL = new Color(28, 32, 44, 250);
const C_ROW = new Color(40, 48, 66, 255);
const C_TAB = new Color(60, 80, 116, 255);
const C_TAB_ON = new Color(214, 160, 60, 255);
const C_BTN = new Color(70, 110, 170, 255);
const C_BTN_OFF = new Color(90, 90, 96, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(245, 240, 225, 255);
const C_SUB = new Color(190, 200, 220, 255);

export type GroceryTabId = 'buy' | 'sell' | 'practice';
const TABS: readonly GroceryTabId[] = ['buy', 'sell', 'practice'];

export interface GroceryShopPanelDeps {
    readonly t: Translate;
    readonly controller: GroceryShopController;
    /** 買的品項篩選（例如茶館只給 tea 標籤）；未給＝全部上架品項 */
    readonly buyFilter?: GroceryBuyFilter;
    /** 作品顯示名（呼叫端用 workDisplayName 算） */
    readonly workName: (uid: string, recipeId: string, quality: string) => string;
    /** 練手藝：呼叫端開 LifeSkillPracticePanel（game: 'timing', skillId: 'tofu'） */
    readonly onPractice: () => void;
    readonly onClose: () => void;
    /** 每筆成交後呼叫，讓錢包 HUD 等同步刷新 */
    readonly onChanged?: () => void;
}

/** 點不可賣的傳家物列的說明鍵（缺譯時用 LifeGroceryShopZh 的中文） */
const UNSELLABLE_HEIRLOOM_KEY = 'life.grocery.unsellable_heirloom';

interface RowNodes { root: Node; name: Label; info: Label; btn: Node; btnLabel: Label }

const ROW_H = 64;
const ROW_GAP = 8;
const PAGER_H = 60;

/** 以父節點中心為原點擺放（cx、cy 是子節點中心）；節點錨點都在左下 */
function placeAt(n: Node, cx: number, cy: number, w: number, h: number): void {
    const p = n.parent!.getComponent(UITransform)!;
    placeBox(n, p.width / 2 + cx - w / 2, p.height / 2 + cy - h / 2, w, h);
}

const { ccclass } = _decorator;

@ccclass('GroceryShopPanel')
export class GroceryShopPanel extends Component {
    private deps!: GroceryShopPanelDeps;
    private tab: GroceryTabId = 'buy';
    private tabBtns: Node[] = [];
    private tabLabels: Label[] = [];
    private rows: RowNodes[] = [];
    private listRoot!: Node;
    private practiceRoot!: Node;
    private msg!: Label;
    private silverLabel!: Label;
    private pager!: Pager;
    private page = 0;
    private perPage = 1;

    /** 建立面板（掛在 parent 底下，全螢幕遮罩＋中央面板） */
    public static open(parent: Node, deps: GroceryShopPanelDeps): GroceryShopPanel {
        const node = newUiNode('GroceryShopPanel', parent);
        const panel = node.addComponent(GroceryShopPanel);
        panel.init(deps);
        return panel;
    }

    public init(deps: GroceryShopPanelDeps): void {
        this.deps = deps;
        this.build();
        this.showTab('buy');
    }

    private build(): void {
        const root = this.node;
        const pt = root.parent?.getComponent(UITransform);
        const W = pt ? pt.width : 1280;
        const H = pt ? pt.height : 720;
        placeBox(root, -W * (pt ? pt.anchorX : 0), -H * (pt ? pt.anchorY : 0), W, H);
        const scrim = makeBox(root, 'Scrim', C_SCRIM);
        placeBox(scrim, 0, 0, W, H);
        onTapButton(scrim, () => undefined); // 吃掉點擊，不穿到後面大街
        const pw = W * 0.6;
        const ph = H * 0.8;
        const panel = makeBox(root, 'Panel', C_PANEL);
        placeAt(panel, 0, 0, pw, ph);
        const t = this.deps.t;

        const title = makeLabel(panel, 'Title', 36, C_TEXT);
        placeAt(title.node, 0, ph * 0.42, pw * 0.9, 56);
        title.string = t('life.grocery.title');

        this.silverLabel = makeLabel(panel, 'Silver', PHONE_MIN_FONT, C_SUB, 'right');
        placeAt(this.silverLabel.node, pw * 0.2, ph * 0.42, pw * 0.4, 40);

        TABS.forEach((id, i) => {
            const btn = makeBox(panel, `Tab_${id}`, C_TAB);
            const lb = makeLabel(btn, 'Text', PHONE_MIN_FONT, C_TEXT);
            lb.string = t(`life.grocery.tab.${id}`);
            const x = -pw * 0.3 + i * pw * 0.3;
            placeAt(btn, x, ph * 0.32, pw * 0.27, 60);
            placeBox(lb.node, 0, 0, pw * 0.27, 60);
            btn.on(Node.EventType.TOUCH_END, () => this.showTab(id));
            this.tabBtns.push(btn);
            this.tabLabels.push(lb);
        });

        this.listRoot = newUiNode('List', panel);
        placeAt(this.listRoot, 0, -ph * 0.06, pw * 0.9, ph * 0.66);

        this.practiceRoot = newUiNode('Practice', panel);
        placeAt(this.practiceRoot, 0, -ph * 0.06, pw * 0.9, ph * 0.66);
        const hint = makeLabel(this.practiceRoot, 'Hint', PHONE_MIN_FONT, C_SUB);
        placeAt(hint.node, 0, ph * 0.12, pw * 0.8, 60);
        hint.string = t('life.grocery.practice_hint');
        const pbtn = makeBox(this.practiceRoot, 'PracticeBtn', C_BTN);
        const plb = makeLabel(pbtn, 'Text', PHONE_MIN_FONT, C_TEXT);
        plb.string = t('life.grocery.practice_btn');
        placeAt(pbtn, 0, -ph * 0.05, pw * 0.4, 68);
        placeBox(plb.node, 0, 0, pw * 0.4, 68);
        pbtn.on(Node.EventType.TOUCH_END, () => this.deps.onPractice());

        this.msg = makeLabel(panel, 'Msg', PHONE_MIN_FONT, C_SUB);
        placeAt(this.msg.node, 0, -ph * 0.4, pw * 0.9, 44);

        const close = makeBox(panel, 'Close', C_CLOSE);
        const cl = makeLabel(close, 'Text', PHONE_MIN_FONT, C_TEXT);
        cl.string = t('life.grocery.close');
        placeAt(close, 0, -ph * 0.46, pw * 0.25, 60);
        placeBox(cl.node, 0, 0, pw * 0.25, 60);
        close.on(Node.EventType.TOUCH_END, () => this.deps.onClose());

        // 翻頁列放在訊息列上方；列表放不下的品項與作品分頁看
        const pagerBottom = -ph * 0.4 + 26;
        this.pager = makePager(panel, pw * 0.25, ph / 2 + pagerBottom, pw * 0.5, PAGER_H, (delta) => {
            this.page += delta;
            this.refresh();
        });
        const room = ph * (-0.06 + 0.33) - (pagerBottom + PAGER_H); // 列表上緣到翻頁列上緣
        this.perPage = Math.max(1, Math.floor((room + ROW_GAP) / (ROW_H + ROW_GAP)));
    }

    /** 這一頁要畫的那幾件；順便更新翻頁列 */
    private pageOf<T>(all: readonly T[]): T[] {
        const range = pageRange(all.length, this.perPage, this.page);
        this.page = range.page;
        this.pager.show(range.page, range.pageCount);
        return all.slice(range.start, range.end);
    }

    public showTab(id: GroceryTabId): void {
        this.tab = id;
        this.page = 0;
        TABS.forEach((tid, i) => {
            setBoxColor(this.tabBtns[i], tid === id ? C_TAB_ON : C_TAB);
        });
        this.listRoot.active = id !== 'practice';
        this.practiceRoot.active = id === 'practice';
        this.refresh();
    }

    /** 依目前分頁重畫列表與錢包數字 */
    public refresh(): void {
        const t = this.deps.t;
        this.silverLabel.string = `${t('life.wallet.silver')}：${this.deps.controller.silver}`;
        if (this.tab === 'buy') this.renderBuy();
        else if (this.tab === 'sell') this.renderSell();
        else this.pager.show(0, 1);
    }

    private renderBuy(): void {
        const t = this.deps.t;
        const rows: GroceryBuyRow[] = this.pageOf(this.deps.controller.buyRows(this.deps.buyFilter));
        rows.forEach((r, i) => {
            const row = this.rowAt(i);
            row.name.string = r.special ? `${t(r.nameKey)}  【${t('life.grocery.tag.special')}】` : t(r.nameKey);
            row.info.string = `${r.price} ${r.arrow}`;
            row.btnLabel.string = t('life.grocery.buy_btn');
            setBoxColor(row.btn, C_BTN);
            row.btn.off(Node.EventType.TOUCH_END);
            row.btn.on(Node.EventType.TOUCH_END, () => void tapGuard.runExclusive(() => this.deps.controller.buy(r.itemId, 1).then((o) => this.report(o))));
        });
        this.hideRowsFrom(rows.length);
    }

    private renderSell(): void {
        const t = this.deps.t;
        const rows: GroceryWorkRow[] = this.pageOf(this.deps.controller.sellRows());
        if (rows.length === 0) {
            this.hideRowsFrom(0);
            this.msg.string = t('life.grocery.sell_empty');
            return;
        }
        rows.forEach((r, i) => {
            const row = this.rowAt(i);
            row.name.string = this.deps.workName(r.uid, r.recipeId, r.quality);
            row.info.string = r.sellable ? `${r.price} ${r.arrow}` : t('life.grocery.sell_heirloom');
            row.btnLabel.string = t('life.grocery.sell_btn');
            setBoxColor(row.btn, r.sellable ? C_BTN : C_BTN_OFF);
            row.btn.off(Node.EventType.TOUCH_END);
            // 可賣就賣；不可賣的傳家物給一句說明（同一個點擊處理）
            row.btn.on(Node.EventType.TOUCH_END, () => {
                if (r.sellable) { this.report(this.deps.controller.sell(r.uid)); return; }
                services().event.emit('SHOW_TOAST', { message: zhTrOf(t)(UNSELLABLE_HEIRLOOM_KEY, GROCERY_SHOP_ZH[UNSELLABLE_HEIRLOOM_KEY]), duration: 2.5 });
            });
        });
        this.hideRowsFrom(rows.length);
    }

    private report(r: GroceryShopOutcome): void {
        const t = this.deps.t;
        if (r.ok) {
            this.msg.string = t(this.tab === 'buy' ? 'life.grocery.msg.bought' : 'life.grocery.msg.sold');
            this.deps.onChanged?.();
        } else {
            const key = r.reason === 'insufficient' ? 'life.grocery.msg.insufficient'
                : r.reason === 'grant-failed' ? 'life.grocery.msg.bag_full'
                    : r.reason === 'out-of-stock' ? 'life.grocery.msg.out_of_stock'
                        : r.reason === 'heirloom' ? 'life.grocery.msg.heirloom' : 'life.grocery.msg.failed';
            this.msg.string = t(key);
        }
        this.refresh();
    }

    /** 列的節點池：需要幾列就補幾列，只增不減 */
    private rowAt(i: number): RowNodes {
        while (this.rows.length <= i) this.rows.push(this.newRow(this.rows.length));
        const row = this.rows[i];
        row.root.active = true;
        return row;
    }

    private hideRowsFrom(n: number): void {
        for (let i = n; i < this.rows.length; i++) this.rows[i].root.active = false;
    }

    private newRow(i: number): RowNodes {
        const root = newUiNode(`Row_${i}`, this.listRoot);
        const pt = this.listRoot.getComponent(UITransform);
        const W = pt ? pt.width : 600;
        const H = pt ? pt.height : 400;
        const rh = ROW_H;
        const y = H / 2 - rh / 2 - i * (rh + ROW_GAP);
        placeAt(root, 0, y, W, rh);
        const bg = makeBox(root, 'Bg', C_ROW);
        placeBox(bg, 0, 0, W, rh);
        const name = makeLabel(root, 'Name', PHONE_MIN_FONT, C_TEXT, 'left');
        placeAt(name.node, -W * 0.3, 0, W * 0.4, rh);
        const info = makeLabel(root, 'Info', PHONE_MIN_FONT, C_SUB, 'right');
        placeAt(info.node, W * 0.12, 0, W * 0.3, rh);
        const btn = makeBox(root, 'Btn', C_BTN);
        const btnLabel = makeLabel(btn, 'Text', PHONE_MIN_FONT, C_TEXT);
        placeAt(btn, W * 0.36, 0, W * 0.18, rh - 12);
        placeBox(btnLabel.node, 0, 0, W * 0.18, rh - 12);
        return { root, name, info, btn, btnLabel };
    }
}


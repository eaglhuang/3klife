/**
 * CityLedgerPanel — 各城總表版面（v66，假資料，開關 cityPagesOn 預設關）。
 *
 * 直式 390×844：
 *   上方：固定總計列（金、糧、兵、人口；箭頭為比上季；小字為下季預估）
 *   中間：本季季節標＋三個排序鈕＋可捲動城列（節點池重用）
 *   底部：拇指區「全部自動任命」大鈕；已在總表頁，故只有「返回」，沒有總表圓鈕
 *
 * 本輪不掛入口：只提供 openCityLedger()；入口由之後的整合任務接。
 * 文字一律走 tr()（zh-TW 申請檔在 i18n-requests/city-ledger-layout-v66.json）。
 * 數字與箭頭只示意；資料來源是 core/economy/CityLedgerFake.ts。
 */
import { Color, Label, Mask, Node, ScrollView, UITransform } from 'cc';
import { cityPagesOn } from '../../core/economy/CityPagesFlag';
import {
    arrowOf,
    buildFakeLedger,
    formatLedgerNum,
    hasTrouble,
    LEDGER_CITY_ROW_H,
    ledgerDelta,
    ledgerPoolSize,
    ledgerTotals,
    LEDGER_SORT_MODES,
    sortLedgerRows,
    type CityLedgerRow,
    type CityLedgerSnapshot,
    type LedgerArrow,
    type LedgerSortMode,
} from '../../core/economy/CityLedgerFake';
import { tr } from '../world/anim/WorldMapI18n';

/** ScrollView.EventType.SCROLLING 的值（測試替身沒有這個列舉，直接用字串，行為相同） */
const SCROLLING_EVENT = 'scrolling';

const W = 390;
const H = 844;
const TOP_H = 150;
const SORT_H = 52;
const BOTTOM_H = 120;
const VIEW_H = H - TOP_H - SORT_H - BOTTOM_H;
const PAD = 14;
const FONT = 13;
const COLOR_UP = new Color(46, 150, 70, 255);
const COLOR_DOWN = new Color(200, 55, 45, 255);
const COLOR_TEXT = new Color(40, 34, 28, 255);
const COLOR_SUB = new Color(120, 110, 96, 255);
const COLOR_WARN = new Color(190, 60, 40, 255);

const SEASON_FALLBACK: Record<string, string> = { spring: '春耕', summer: '夏長', autumn: '秋收', winter: '冬藏' };
const SORT_FALLBACK: Record<LedgerSortMode, string> = { income: '收入高', growth: '成長快', trouble: '有狀況' };

function makeNode(parent: Node, name: string, x: number, y: number, w: number, h: number): Node {
    const n = new Node(name);
    n.addComponent(UITransform).setContentSize(w, h);
    n.setPosition(x, y, 0);
    parent.addChild(n);
    return n;
}

/** 文字節點：side 'l' 左對齊、'r' 右對齊、'c' 置中；x,y 為錨點位置 */
function makeLabel(parent: Node, text: string, x: number, y: number, side: 'l' | 'r' | 'c', size: number, color: Color): Label {
    const n = makeNode(parent, 'label', x, y, 160, size + 6);
    n.getComponent(UITransform)!.setAnchorPoint(side === 'l' ? 0 : side === 'r' ? 1 : 0.5, 0.5);
    const label = n.addComponent(Label);
    label.string = text;
    label.fontSize = size;
    label.lineHeight = size + 4;
    label.color = color;
    return label;
}

function arrowText(a: LedgerArrow, delta: number): { text: string; color: Color } | null {
    if (a === null) return null;
    return { text: `${a === 'up' ? '↑' : '↓'}${formatLedgerNum(Math.abs(delta))}`, color: a === 'up' ? COLOR_UP : COLOR_DOWN };
}

interface RowSlot {
    root: Node;
    name: Label;
    pop: Label;
    popArrow: Label;
    gold: Label;
    goldArrow: Label;
    grain: Label;
    grainArrow: Label;
    badge: Label;
    troops: Label;
}

export class CityLedgerPanel {
    readonly root: Node;
    private readonly snapshot: CityLedgerSnapshot;
    private readonly onAutoAppoint: () => void;
    private readonly onBack: () => void;
    private sortMode: LedgerSortMode = 'trouble';
    private sorted: CityLedgerRow[] = [];
    private readonly expanded = new Set<string>();
    private readonly rowCity = new Map<Node, string>();
    private scroll!: ScrollView;
    private content!: Node;
    private readonly pool: RowSlot[] = [];
    private readonly sortLabels = new Map<LedgerSortMode, Label>();

    constructor(parent: Node, snapshot: CityLedgerSnapshot, handlers: { onAutoAppoint?: () => void; onBack?: () => void } = {}) {
        this.snapshot = snapshot;
        // TODO(cloud-calc)：自動任命的實際邏輯之後接；本輪只是按鈕
        this.onAutoAppoint = handlers.onAutoAppoint ?? (() => undefined);
        this.onBack = handlers.onBack ?? (() => undefined);
        this.root = makeNode(parent, 'CityLedgerPanel', 0, 0, W, H);
        this.buildTop();
        this.buildSortBar();
        this.buildList();
        this.buildBottom();
        this.resort();
        this.relayout();
    }

    /** 換排序（三個鈕之一）；有狀況的城一律在前 */
    setSortMode(mode: LedgerSortMode): void {
        this.sortMode = mode;
        this.resort();
        this.scroll.scrollToTop(0);
        this.relayout();
    }

    /** 點城列：展開或收合「兵」 */
    toggleTroops(cityId: string): void {
        if (this.expanded.has(cityId)) this.expanded.delete(cityId);
        else this.expanded.add(cityId);
        this.relayout();
    }

    private buildTop(): void {
        const top = makeNode(this.root, 'Top', 0, H / 2 - TOP_H / 2, W, TOP_H);
        makeLabel(top, tr('city_ledger.title', '各城總表'), -W / 2 + PAD, TOP_H / 2 - 18, 'l', 16, COLOR_TEXT);
        const season = this.snapshot.season;
        const seasonName = tr(`city_ledger.season.${season}`, SEASON_FALLBACK[season]);
        makeLabel(top, tr('city_ledger.season_label', '本季：{0}').replace('{0}', seasonName), W / 2 - PAD, TOP_H / 2 - 18, 'r', FONT, COLOR_SUB);
        const t = ledgerTotals(this.snapshot.rows);
        const cols = [
            { label: tr('ui.resource.gold', '金'), now: t.now.gold, delta: t.vsLastSeason.gold, next: t.nextEstimate.gold },
            { label: tr('battle.glyph.food', '糧'), now: t.now.grain, delta: t.vsLastSeason.grain, next: t.nextEstimate.grain },
            { label: tr('battle.glyph.troops', '兵'), now: t.now.troops, delta: t.vsLastSeason.troops, next: t.nextEstimate.troops },
            { label: tr('city_ledger.col.pop', '人口'), now: t.now.pop, delta: t.vsLastSeason.pop, next: t.nextEstimate.pop },
        ];
        const colW = (W - PAD * 2) / cols.length;
        cols.forEach((c, i) => {
            const x = -W / 2 + PAD + colW * i + colW / 2;
            makeLabel(top, c.label, x, 30, 'c', FONT, COLOR_SUB);
            makeLabel(top, formatLedgerNum(c.now), x, 6, 'c', 16, COLOR_TEXT);
            const a = arrowText(arrowOf(c.delta), c.delta);
            if (a) makeLabel(top, a.text, x, -16, 'c', FONT, a.color);
        });
        makeLabel(top, tr('city_ledger.next_estimate', '下季預估（若無天災）'), -W / 2 + PAD, -TOP_H / 2 + 14, 'l', FONT, COLOR_SUB);
        cols.forEach((c, i) => {
            const x = -W / 2 + PAD + colW * i + colW / 2;
            makeLabel(top, formatLedgerNum(c.next), x, -TOP_H / 2 + 14, 'c', FONT, COLOR_SUB);
        });
    }

    private buildSortBar(): void {
        const bar = makeNode(this.root, 'SortBar', 0, H / 2 - TOP_H - SORT_H / 2, W, SORT_H);
        const bw = (W - PAD * 2) / LEDGER_SORT_MODES.length;
        LEDGER_SORT_MODES.forEach((mode, i) => {
            const x = -W / 2 + PAD + bw * i + bw / 2;
            const btn = makeNode(bar, `Sort_${mode}`, x, 0, bw - 6, 36);
            const label = makeLabel(btn, tr(`city_ledger.sort.${mode}`, SORT_FALLBACK[mode]), 0, 0, 'c', FONT, COLOR_SUB);
            this.sortLabels.set(mode, label);
            btn.on(Node.EventType.TOUCH_END, () => this.setSortMode(mode));
        });
    }

    private buildList(): void {
        const viewY = H / 2 - TOP_H - SORT_H - VIEW_H / 2;
        const listNode = makeNode(this.root, 'CityList', 0, viewY, W, VIEW_H);
        listNode.addComponent(Mask);
        this.scroll = listNode.addComponent(ScrollView);
        this.scroll.vertical = true;
        this.scroll.horizontal = false;
        // 內容錨點在頂端；城列用 y 往下排
        this.content = makeNode(listNode, 'Content', 0, VIEW_H / 2, W, 0);
        this.content.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
        this.scroll.content = this.content;
        this.scroll.node.on(SCROLLING_EVENT, () => this.relayout());

        // 節點池：可見列數＋緩衝，不隨城數增加（34 城以上靠捲動重用）
        const count = ledgerPoolSize(this.snapshot.rows.length, VIEW_H, LEDGER_CITY_ROW_H);
        for (let i = 0; i < count; i++) this.pool.push(this.makeSlot(this.content, i));
    }

    private makeSlot(parent: Node, i: number): RowSlot {
        const h = LEDGER_CITY_ROW_H;
        const root = makeNode(parent, `Row_${i}`, 0, 0, W, h);
        const xl = -W / 2 + PAD;
        const xr = W / 2 - PAD;
        // 右側三欄數字：人口、金、糧（每欄 88 寬），數字在上、比上年箭頭在下
        const colX = (k: number): number => xr - 88 * k;
        const name = makeLabel(root, '', xl, 14, 'l', 15, COLOR_TEXT);
        const badge = makeLabel(root, '', xl, -10, 'l', FONT, COLOR_WARN);
        const troops = makeLabel(root, '', xl, -22, 'l', FONT, COLOR_SUB);
        const pop = makeLabel(root, '', colX(2), 10, 'r', 15, COLOR_TEXT);
        const popArrow = makeLabel(root, '', colX(2), -10, 'r', FONT, COLOR_UP);
        const gold = makeLabel(root, '', colX(1), 10, 'r', 15, COLOR_TEXT);
        const goldArrow = makeLabel(root, '', colX(1), -10, 'r', FONT, COLOR_UP);
        const grain = makeLabel(root, '', colX(0), 10, 'r', 15, COLOR_TEXT);
        const grainArrow = makeLabel(root, '', colX(0), -10, 'r', FONT, COLOR_UP);
        root.on(Node.EventType.TOUCH_END, () => {
            const id = this.rowCity.get(root);
            if (id) this.toggleTroops(id);
        });
        return { root, name, pop, popArrow, gold, goldArrow, grain, grainArrow, badge, troops };
    }

    private resort(): void {
        this.sorted = sortLedgerRows(this.snapshot.rows, this.sortMode);
        this.content.getComponent(UITransform)!.setContentSize(W, this.sorted.length * LEDGER_CITY_ROW_H);
        this.sortLabels.forEach((label, mode) => {
            label.color = mode === this.sortMode ? COLOR_TEXT : COLOR_SUB;
        });
    }

    /** 依捲動位置把節點池重新綁到對應的城列 */
    relayout(): void {
        const off = Math.max(0, this.scroll.getScrollOffset().y);
        const first = Math.floor(off / LEDGER_CITY_ROW_H);
        this.pool.forEach((slot, k) => {
            const idx = first + k;
            if (idx >= this.sorted.length) {
                slot.root.active = false;
                return;
            }
            slot.root.active = true;
            slot.root.setPosition(0, -idx * LEDGER_CITY_ROW_H - LEDGER_CITY_ROW_H / 2, 0);
            this.bindRow(slot, this.sorted[idx]);
        });
    }

    private bindRow(slot: RowSlot, row: CityLedgerRow): void {
        this.rowCity.set(slot.root, row.id);
        slot.name.string = row.name;
        const d = ledgerDelta(row.now, row.lastYear);
        this.setNum(slot.pop, slot.popArrow, row.now.pop, d.pop);
        this.setNum(slot.gold, slot.goldArrow, row.now.gold, d.gold);
        this.setNum(slot.grain, slot.grainArrow, row.now.grain, d.grain);
        const badges: string[] = [];
        if (row.trouble.besieged) badges.push(tr('city_ledger.badge.besieged', '被圍'));
        if (row.trouble.justTaken) badges.push(tr('city_ledger.badge.just_taken', '剛打下'));
        if (row.trouble.noGovernor) badges.push(tr('city_ledger.badge.no_governor', '沒太守'));
        slot.badge.string = hasTrouble(row) ? `● ${badges.join(' ')}` : '';
        slot.troops.string = this.expanded.has(row.id)
            ? tr('city_ledger.troops_value', '兵 {0}').replace('{0}', formatLedgerNum(row.now.troops))
            : '';
    }

    private setNum(num: Label, arrow: Label, value: number, delta: number): void {
        num.string = formatLedgerNum(value);
        const a = arrowText(arrowOf(delta), delta);
        arrow.string = a ? a.text : '';
        if (a) arrow.color = a.color;
    }

    private buildBottom(): void {
        const bottom = makeNode(this.root, 'Bottom', 0, -H / 2 + BOTTOM_H / 2, W, BOTTOM_H);
        const back = makeNode(bottom, 'Back', W / 2 - 60, BOTTOM_H / 2 - 20, 100, 36);
        makeLabel(back, tr('city_ledger.btn.back', '返回'), 0, 0, 'c', FONT, COLOR_TEXT);
        back.on(Node.EventType.TOUCH_END, () => this.onBack());
        const big = makeNode(bottom, 'AutoAppoint', 0, -8, W - PAD * 2, 56);
        makeLabel(big, tr('city_ledger.btn.auto_appoint', '全部自動任命'), 0, 0, 'c', 17, COLOR_TEXT);
        big.on(Node.EventType.TOUCH_END, () => this.onAutoAppoint());
    }
}

/**
 * 開啟總表（本輪只提供函式，入口未掛）。開關關著（cityPagesOn 為假）時回傳 null，不建任何節點。
 */
export function openCityLedger(parent: Node, snapshot: CityLedgerSnapshot = buildFakeLedger(), handlers: { onBack?: () => void } = {}): CityLedgerPanel | null {
    if (!cityPagesOn()) return null;
    return new CityLedgerPanel(parent, snapshot, handlers);
}

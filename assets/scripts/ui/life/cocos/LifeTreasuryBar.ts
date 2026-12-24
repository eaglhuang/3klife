/**
 * LifeTreasuryBar — 生活圈右上角府庫條（精簡版）：黃金、銀兩兩個數字；有欠薪時在左側同一列補小紅點與季數。
 *
 * - 數值來源與大廳府庫條相同：黃金讀 session.treasuryGold，銀兩讀 session.silverLedger；欠薪判定沿用 PayrollStatusView 的 rosterArrearsBadgeView。不另存一份。
 * - 版面：LifeLayoutMetrics.treasuryBarLayout 純函式；位置貼在時段徽章（ResolvedLifeLayout.slotBadge）正下方、右緣對齊，不蓋徽章。
 * - 數字變動：每幀比對上一次的值；變動時短暫放大並變色（增＝綠黃、減＝紅），不影響其他邏輯。
 * - 只顯示，不算數。讀取設定失敗（season-payroll／payroll-status-ui）就不掛，不靜默補值。
 * - 文字全走 i18n（沿用既有鍵 UI_SHOP_TAB_GOLD、ui.resource.silver、ui.payroll.badge.owed）。
 */
import { _decorator, Color, Component, Graphics, Label, Layers, Node, UITransform } from 'cc';
import { type ArrearsBadgeView, parsePayrollStatusUiParams, rosterArrearsBadgeView, type PayrollStatusUiParams } from '../../../core/economy/PayrollStatusView';
import { parseSeasonPayrollConfig, type SeasonPayrollConfig } from '../../../core/economy/SeasonPayrollRule';
import { silverGoldHint } from '../../../shared/economy/CurrencyExchange';
import { services } from '../../../core/managers/ServiceLoader';
import {
    treasuryBarLayout, treasuryChangeKind, treasuryPulseScale, type Rect,
} from '../LifeLayoutMetrics';
import { makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';

const { ccclass } = _decorator;

const NODE_NAME = 'LifeTreasuryBar';
const PULSE_SECONDS = 0.5;
const PULSE_PEAK = 1.25;
const ARREARS_REFRESH_SECONDS = 0.5;
const PAD_X = 12;
const TEXT_FONT_DEFAULT = 16;
const BG_COLOR = new Color(20, 24, 32, 200);
const NORMAL_COLOR = new Color(255, 240, 200, 255);
const UP_COLOR = new Color(170, 255, 150, 255);
const DOWN_COLOR = new Color(255, 120, 110, 255);
const OWED_DOT_COLOR = new Color(200, 40, 40, 255);
const OWED_TEXT_COLOR = new Color(255, 170, 160, 255);

@ccclass('LifeTreasuryBar')
export class LifeTreasuryBar extends Component {
    private barBox: Node | null = null;
    private barLabel: Label | null = null;
    private arrearsBox: Node | null = null;
    private arrearsDot: Graphics | null = null;
    private arrearsLabel: Label | null = null;
    private config: SeasonPayrollConfig | null = null;
    private params: PayrollStatusUiParams | null = null;

    private prevGold: number | null = null;
    private prevSilver: number | null = null;
    private pulseElapsed = PULSE_SECONDS;
    private pulseColor = NORMAL_COLOR;
    private arrearsTimer = ARREARS_REFRESH_SECONDS;
    private arrears: ArrearsBadgeView | null = null;

    private frame: { viewW: number; viewH: number; badge: Rect } | null = null;
    private laidOutText = '';
    private laidOutRects: { bar: Rect; arrears: Rect | null } | null = null;
    private laidOutOwed: string | null = null;

    /** 掛在 host 下（重複掛載回傳既有元件）；設定讀取失敗回傳 null。 */
    public static async mount(host: Node): Promise<LifeTreasuryBar | null> {
        const existing = host.getChildByName(NODE_NAME);
        if (existing) return existing.getComponent(LifeTreasuryBar);
        const config = parseSeasonPayrollConfig(await services().resource.loadJson<unknown>('data/season-payroll.provisional'));
        const params = parsePayrollStatusUiParams(await services().resource.loadJson<unknown>('data/payroll-status-ui.provisional'));
        if (!config || !params) return null;
        const node = new Node(NODE_NAME);
        host.addChild(node);
        node.addComponent(UITransform);
        const comp = node.addComponent(LifeTreasuryBar);
        comp.build(config, params);
        return comp;
    }

    private build(config: SeasonPayrollConfig, params: PayrollStatusUiParams): void {
        this.config = config;
        this.params = params;
        const host = this.node;
        this.barBox = makeBox(host, 'TreasuryBg', BG_COLOR);
        this.barLabel = makeLabel(this.barBox, 'Text', TEXT_FONT_DEFAULT, NORMAL_COLOR, 'center');
        this.arrearsBox = newUiNode('Arrears', host);
        this.arrearsDot = this.arrearsBox.addComponent(Graphics);
        const arrearsText = newUiNode('Text', this.arrearsBox);
        this.arrearsLabel = arrearsText.addComponent(Label);
        this.arrearsLabel.color = OWED_TEXT_COLOR;
        this.arrearsLabel.overflow = Label.Overflow.SHRINK;
        this.arrearsLabel.enableWrapText = false;
        this.arrearsBox.active = false;
        // 只顯示、不掛觸控；整棵節點設 UI_2D 層（UI 相機只畫這層）
        setLayerRecursive(host, Layers.Enum.UI_2D);
        this.refreshArrears();
    }

    /** 最近一次排好的府庫條與欠薪矩形（原點左下）；供旁邊的按鈕避開 */
    public get rects(): { bar: Rect; arrears: Rect | null } | null { return this.laidOutRects; }

    /** 每次版面變動（畫面大小或時段徽章位置）呼叫；純計算結果交給 LifeLayoutMetrics。 */
    public layout(viewW: number, viewH: number, badge: Rect): void {
        this.frame = { viewW, viewH, badge };
        this.applyLayout();
    }

    private barText(gold: number | null, silver: number): string {
        const t = (key: string): string => services().i18n.t(key);
        // 銀兩夠換 1 黃金以上才補「約合」：比率讀 CurrencyExchange 生效設定（企劃可改），存檔不存比率
        const hint = silverGoldHint(silver);
        const approx = hint ? `（≈ ${t('UI_SHOP_TAB_GOLD')} ${String(hint.gold)}）` : '';
        return `${t('UI_SHOP_TAB_GOLD')} ${gold === null ? '—' : String(gold)}  ${t('ui.resource.silver')} ${String(silver)}${approx}`;
    }

    private readValues(): { gold: number | null; silver: number } {
        const session = services().session;
        // 府庫未建（null）時回退到大廳同一來源：gacha 錢包黃金（LobbyScene 頂列 wallet.gold）
        return { gold: session.treasuryGold ?? session.gachaWalletSave?.gold ?? 0, silver: session.silverLedger.silverBalance() };
    }

    /** 欠薪文字（沒有欠薪回傳 null）：沿用既有鍵 ui.payroll.badge.owed */
    private owedText(): string | null {
        if (this.arrears?.visible !== true) return null;
        return services().i18n.t('ui.payroll.badge.owed', String(this.arrears.arrears));
    }

    private applyLayout(): void {
        if (!this.frame || !this.barBox || !this.barLabel || !this.arrearsBox || !this.arrearsDot || !this.arrearsLabel) return;
        const { viewW, viewH, badge } = this.frame;
        const { gold, silver } = this.readValues();
        const text = this.barText(gold, silver);
        const owed = this.owedText();
        const L = treasuryBarLayout(badge, viewW, viewH, text, owed);
        this.laidOutRects = { bar: L.bar, arrears: owed !== null ? L.arrears : null };
        // 生活層根節點以中心為原點：座標減半個畫面
        const ox = -viewW / 2;
        const oy = -viewH / 2;
        // 底條以中心為錨點，脈衝放大才會往四周長；文字節點同為中心錨點、填滿底條（左右內縮）
        const barUi = this.barBox.getComponent(UITransform)!;
        barUi.setContentSize(L.bar.w, L.bar.h);
        barUi.setAnchorPoint(0.5, 0.5);
        this.barBox.setPosition(L.bar.x + ox + L.bar.w / 2, L.bar.y + oy + L.bar.h / 2, 0);
        this.barLabel.fontSize = L.fontSize;
        this.barLabel.lineHeight = Math.round(L.fontSize * 1.2);
        this.barLabel.string = text;
        const textUi = this.barLabel.node.getComponent(UITransform)!;
        textUi.setAnchorPoint(0.5, 0.5);
        textUi.setContentSize(Math.max(0, L.bar.w - PAD_X * 2), L.bar.h);
        this.barLabel.node.setPosition(0, 0, 0);

        this.arrearsBox.active = owed !== null && L.arrears !== null;
        if (owed !== null && L.arrears) {
            const a = L.arrears;
            placeBox(this.arrearsBox, a.x + ox, a.y + oy, a.w, a.h);
            const r = a.h * 0.16;
            const dotX = PAD_X / 2 + r;
            this.arrearsDot.clear();
            this.arrearsDot.fillColor = OWED_DOT_COLOR;
            this.arrearsDot.circle(dotX, a.h / 2, r);
            this.arrearsDot.fill();
            const labelUi = this.arrearsLabel.node.getComponent(UITransform)!;
            labelUi.setAnchorPoint(0, 0.5);
            this.arrearsLabel.node.setPosition(dotX + r + 4, a.h / 2, 0);
            labelUi.setContentSize(Math.max(0, a.w - (dotX + r + 4) - PAD_X / 2), a.h);
            this.arrearsLabel.fontSize = L.fontSize;
            this.arrearsLabel.lineHeight = Math.round(L.fontSize * 1.2);
            this.arrearsLabel.string = owed;
        }
        this.laidOutText = text;
        this.laidOutOwed = owed;
    }

    private refreshArrears(): void {
        if (!this.config || !this.params) return;
        const session = services().session;
        this.arrears = rosterArrearsBadgeView(session.payrollPayees, this.config, this.params);
    }

    /** 每幀只比對數字；欠薪每 0.5 秒重算一次。數字或欠薪狀態變了才重排版。 */
    protected update(dt: number): void {
        if (!this.frame) return;
        this.arrearsTimer += dt;
        if (this.arrearsTimer >= ARREARS_REFRESH_SECONDS) {
            this.arrearsTimer = 0;
            this.refreshArrears();
        }
        const { gold, silver } = this.readValues();
        const goldKind = treasuryChangeKind(this.prevGold, gold);
        const silverKind = treasuryChangeKind(this.prevSilver, silver);
        if (goldKind !== 'none' || silverKind !== 'none') {
            const kind = goldKind !== 'none' ? goldKind : silverKind;
            this.pulseColor = kind === 'up' ? UP_COLOR : DOWN_COLOR;
            this.pulseElapsed = 0;
        }
        this.prevGold = gold;
        this.prevSilver = silver;

        if (this.pulseElapsed < PULSE_SECONDS) {
            this.pulseElapsed += dt;
            const s = treasuryPulseScale(this.pulseElapsed, PULSE_SECONDS, PULSE_PEAK);
            this.barBox?.setScale(s, s, 1);
            if (this.barLabel) this.barLabel.color = this.pulseColor;
        } else if (this.barBox && this.barLabel && this.barBox.scale.x !== 1) {
            this.barBox.setScale(1, 1, 1);
            this.barLabel.color = NORMAL_COLOR;
        }

        const text = this.barText(gold, silver);
        if (text !== this.laidOutText || this.owedText() !== this.laidOutOwed) this.applyLayout();
    }

    /** 目前是否在變動放大中（除錯用） */
    public get pulsing(): boolean {
        return this.pulseElapsed < PULSE_SECONDS;
    }
}

/** UI 相機只畫 UI_2D 層；new Node 預設是 DEFAULT，子節點都要設（同 TreasuryStatusWidget） */
function setLayerRecursive(node: Node, layer: number): void {
    node.layer = layer;
    for (const child of node.children) setLayerRecursive(child, layer);
}

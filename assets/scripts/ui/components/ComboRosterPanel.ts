// @spec-source → 羈絆戰場效果整併方案規格書 doc_spec_1358 §2.2；奧義系統.md (doc_spec_0030) E-10；PROG-2-11201
/**
 * ComboRosterPanel — 出征編成視窗的「合攻組合」入口鈕與名單頁。判定與文字在 core/systems/ComboRoster。
 *
 * 版面全按編成卡片的尺寸比例擺放；名單固定幾列重用，超過就翻頁。
 * Unity 對照：掛在編成 Canvas 下的子面板，列是固定的 prefab 池。
 */
import { _decorator, BlockInputEvents, Button, Color, Component, Graphics, Label, Node, UITransform } from 'cc';
import { comboRowText, type ComboEntry, type ComboLookup, type ComboNameOf } from '../../core/systems/ComboRoster';
import { currentRealPerDesign, readableScaleFor } from '../core/BattleReadableScale';
import { currentScreenCssScale } from '../core/ReadableText';
import { LOBBY_OVERLAY_NODE_NAMES } from '../core/FullscreenPageGate';

const { ccclass } = _decorator;

const NODE_NAME = 'ComboRosterPanel';
const ROWS = 6;
/** 觸控目標最小高度（設計單位） */
const BUTTON_H = 52;
/** 入口鈕在標題列內的最大高度（設計像素）；標題列下方就是主將列 */
const ENTRY_TITLE_ROW_MAX_H = 60;
/** 入口鈕觸控下限：實際像素 44（比共用的 TOUCH_MIN_REAL_PX 40 嚴，只影響本入口鈕） */
const ENTRY_TOUCH_MIN_REAL_PX = 44;
/** 入口鈕字級基準（設計字高）與實際像素下限：窄螢幕（812x375）字級放大到約 12px 以上 */
const ENTRY_FONT_BASE = 24;
const ENTRY_FONT_REAL_PX = 0.5;
const TEXT = new Color(255, 246, 220, 255);
const READY = new Color(150, 232, 140, 255);
const MISSING = new Color(196, 186, 166, 255);
/** 尊爵寶藍（與戰果頁同一組）；金框與按鈕材質由 PremiumSortieSkin 套上 */
const PLATE = new Color(16, 48, 95, 252);
const ROW_FILL = new Color(31, 74, 148, 255);
const BUTTON_FILL = new Color(31, 74, 148, 255);
/** 名單頁翻頁／返回鈕的觸控下限與字的下限（螢幕 CSS px） */
const SHEET_BUTTON_CSS_PX = 60;
const SHEET_FONT_CSS_PX = 11;
const BORDER = new Color(226, 196, 126, 255);

export interface ComboRosterDeps {
    entries(): ComboEntry[];
    t: ComboLookup;
    nameOf: ComboNameOf;
    multiplier: number;
}

/**
 * 入口鈕版面（純函式，可單元測試）：realPerDesign＝實際像素／設計像素。
 * 高度至少 44 實際像素（觸控下限），字級隨視窗放大；1920x1080 時回到原值 52 與 24。
 */
export function entryButtonMetrics(realPerDesign: number): { height: number; fontSize: number } {
    const k = readableScaleFor(realPerDesign, ENTRY_FONT_REAL_PX);
    const shortSide = realPerDesign > 0 && realPerDesign < 1;
    return {
        height: shortSide ? Math.max(BUTTON_H, Math.ceil(ENTRY_TOUCH_MIN_REAL_PX / realPerDesign)) : BUTTON_H,
        fontSize: Math.round(ENTRY_FONT_BASE * k),
    };
}

/** 入口鈕位置：橫式在標題與關閉鈕之間；直式（卡片高大於寬）靠右、與「完成」鈕同高，免得蓋住標題 */
export function entryButtonBox(width: number, height: number, wanted: number): { width: number; height: number; x: number; y: number } {
    if (height > width) {
        return { width: 300, height: 88, x: width / 2 - 24 - 150, y: height / 2 - 16 - 44 };
    }
    const h = Math.min(wanted, ENTRY_TITLE_ROW_MAX_H);
    return { width: width * 0.4, height: h, x: width * 0.12, y: height / 2 - 12 - h / 2 };
}

/**
 * 名單頁版面（純函式）：cssScale＝螢幕 CSS px／設計像素。底列按鈕至少 60px（卡片太矮時最多佔兩成），
 * 名單列排在標題與底列之間，字至少 11px。
 */
export function comboSheetLayout(height: number, cssScale: number): { buttonH: number; bottomY: number; rowTop: number; rowH: number; headFont: number; statusFont: number } {
    const s = cssScale > 0 ? cssScale : 1;
    const buttonH = Math.min(Math.max(BUTTON_H, Math.ceil(SHEET_BUTTON_CSS_PX / s)), Math.floor(height * 0.2));
    const bottomY = -height / 2 + 16 + buttonH / 2;
    const rowTop = height * 0.39;
    const rowH = (rowTop - (bottomY + buttonH / 2 + 12)) / ROWS;
    const min = Math.ceil(SHEET_FONT_CSS_PX / s);
    return { buttonH, bottomY, rowTop, rowH, headFont: Math.max(24, min + 3), statusFont: Math.max(20, min) };
}

interface Row {
    node: Node;
    title: Label;
    status: Label;
}

@ccclass('ComboRosterPanel')
export class ComboRosterPanel extends Component {
    private deps: ComboRosterDeps | null = null;
    private entry: Label | null = null;
    private sheet: Node | null = null;
    private readonly rows: Row[] = [];
    private pageLabel: Label | null = null;
    private emptyNode: Node | null = null;
    private list: ComboEntry[] = [];
    private page = 0;

    /** 掛在編成卡片上（重掛時先拆舊的），回傳面板 */
    public static mount(card: Node, deps: ComboRosterDeps): ComboRosterPanel {
        card.getChildByName(NODE_NAME)?.destroy();
        const node = new Node(NODE_NAME);
        node.layer = card.layer;
        const frame = card.getComponent(UITransform)!;
        const size = { width: frame.width, height: frame.height };
        node.addComponent(UITransform).setContentSize(size.width, size.height);
        card.addChild(node);
        const panel = node.addComponent(ComboRosterPanel);
        panel.build(deps, size.width, size.height);
        return panel;
    }

    /** 出征編制視窗開著時，大廳的首年目標橫幅與榮譽牆讓位（不蓋標題列與主將），關閉時還原；只還原本面板收起的 */
    private readonly hiddenOverlays: Node[] = [];

    protected onEnable(): void {
        let host: Node | null = this.node;
        while (host && host.name !== 'SortieSetupHost') host = host.parent;
        const lobby = host?.parent;
        if (!lobby) return;
        for (const name of LOBBY_OVERLAY_NODE_NAMES) {
            const overlay = lobby.getChildByName(name);
            if (overlay?.active) {
                overlay.active = false;
                this.hiddenOverlays.push(overlay);
            }
        }
    }

    protected onDisable(): void {
        for (const overlay of this.hiddenOverlays) if (overlay.isValid) overlay.active = true;
        this.hiddenOverlays.length = 0;
    }

    /** 編制改變後重算；同時更新入口鈕上的可用組數 */
    public refresh(): void {
        if (!this.deps) return;
        this.list = this.deps.entries();
        const ready = this.list.filter((e) => e.needs.length === 0).length;
        if (this.entry) this.entry.string = this.deps.t('combo.entry', String(ready));
        if (this.sheet?.active) this.render();
    }

    public close(): void {
        if (this.sheet) this.sheet.active = false;
    }

    private build(deps: ComboRosterDeps, width: number, height: number): void {
        this.deps = deps;
        // 入口鈕放在標題列的標題與關閉鈕之間
        const metrics = entryButtonMetrics(currentRealPerDesign());
        // 上緣固定在標題列位置；高度不超過標題列（卡片上緣 12～72），免得在小螢幕變高後蓋住下方的主將列與更換主將鈕
        const box = entryButtonBox(width, height, metrics.height);
        const entryH = box.height;
        this.entry = this.button(this.node, 'Entry', box.width, box.x, box.y, () => this.open(), { ...metrics, height: entryH });

        const sheet = this.child(this.node, 'Sheet', width, height);
        sheet.addComponent(BlockInputEvents);
        draw(sheet.addComponent(Graphics), width, height, PLATE);
        this.sheet = sheet;
        const titleNode = this.label(sheet, 'Title', width * 0.6, BUTTON_H, 32);
        titleNode.setPosition(0, height * 0.45);
        this.text(titleNode).string = deps.t('combo.title');
        const { buttonH, bottomY, rowTop, rowH, headFont, statusFont } = comboSheetLayout(height, currentScreenCssScale());
        for (let i = 0; i < ROWS; i++) {
            const node = this.child(sheet, `Row${i}`, width * 0.94, rowH * 0.92);
            node.setPosition(0, rowTop - rowH * (i + 0.5));
            draw(node.addComponent(Graphics), width * 0.94, rowH * 0.92, ROW_FILL);
            const head = this.label(node, 'Pair', width * 0.9, rowH * 0.46, headFont);
            head.setPosition(0, rowH * 0.22);
            const status = this.label(node, 'Status', width * 0.9, rowH * 0.42, statusFont);
            status.setPosition(0, -rowH * 0.2);
            this.rows.push({ node, title: this.text(head), status: this.text(status) });
        }
        this.emptyNode = this.label(sheet, 'Empty', width * 0.8, BUTTON_H, 26);
        this.text(this.emptyNode).string = deps.t('combo.empty');
        // 返回固定在右下角
        const plate = { height: buttonH, fontSize: headFont };
        this.button(sheet, 'Prev', width * 0.2, -width * 0.36, bottomY, () => this.turn(-1), plate).string = deps.t('combo.prev');
        this.button(sheet, 'Next', width * 0.2, -width * 0.13, bottomY, () => this.turn(1), plate).string = deps.t('combo.next');
        const pageNode = this.label(sheet, 'Page', width * 0.14, buttonH, headFont);
        pageNode.setPosition(width * 0.08, bottomY);
        this.pageLabel = this.text(pageNode);
        this.button(sheet, 'Close', width * 0.24, width * 0.34, bottomY, () => this.close(), plate).string = deps.t('combo.close');
        sheet.active = false;
        this.refresh();
    }

    /** 入口鈕的文字（含可用組數），給「更多」選單用 */
    public get entryText(): string { return this.entry?.string ?? ''; }

    /** 入口收進別的選單時，把卡片上的入口鈕藏起來 */
    public hideEntry(): void { if (this.entry?.node.parent) this.entry.node.parent.active = false; }

    public open(): void {
        if (!this.sheet) return;
        this.page = 0;
        this.node.setSiblingIndex(this.node.parent!.children.length - 1);
        this.sheet.active = true;
        this.refresh();
    }

    private turn(step: number): void {
        const pages = Math.max(1, Math.ceil(this.list.length / ROWS));
        this.page = (this.page + step + pages) % pages;
        this.render();
    }

    private render(): void {
        const deps = this.deps!;
        const pages = Math.max(1, Math.ceil(this.list.length / ROWS));
        this.page = Math.min(this.page, pages - 1);
        this.rows.forEach((row, i) => {
            const entry = this.list[this.page * ROWS + i];
            row.node.active = !!entry;
            if (!entry) return;
            const text = comboRowText(entry, deps.t, deps.nameOf, deps.multiplier);
            row.title.string = text.title;
            row.status.string = text.status;
            row.status.color = entry.needs.length === 0 ? READY : MISSING;
        });
        if (this.emptyNode) this.emptyNode.active = this.list.length === 0;
        if (this.pageLabel) this.pageLabel.string = `${this.page + 1} / ${pages}`;
    }

    private button(
        parent: Node, name: string, width: number, x: number, y: number, onClick: () => void,
        metrics: { height: number; fontSize: number } = { height: BUTTON_H, fontSize: 24 },
    ): Label {
        const h = metrics.height;
        const node = this.child(parent, name, width, h);
        node.setPosition(x, y);
        draw(node.addComponent(Graphics), width, h, BUTTON_FILL);
        node.addComponent(Button);
        node.on(Button.EventType.CLICK, onClick);
        return this.text(this.label(node, 'Text', width * 0.94, h * 0.8, metrics.fontSize));
    }

    private text(node: Node): Label {
        return node.getComponent(Label)!;
    }

    private label(parent: Node, name: string, width: number, height: number, fontSize: number): Node {
        const node = this.child(parent, name, width, height);
        const label = node.addComponent(Label);
        label.string = '';
        label.fontSize = fontSize;
        label.lineHeight = fontSize + 4;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        label.color = TEXT;
        return node;
    }

    private child(parent: Node, name: string, width: number, height: number): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        parent.addChild(node);
        node.addComponent(UITransform).setContentSize(width, height);
        return node;
    }
}

function draw(graphics: Graphics, width: number, height: number, fill: Color): void {
    graphics.fillColor = fill;
    graphics.roundRect(-width / 2, -height / 2, width, height, 10);
    graphics.fill();
    graphics.strokeColor = BORDER;
    graphics.lineWidth = 2;
    graphics.roundRect(-width / 2, -height / 2, width, height, 10);
    graphics.stroke();
}

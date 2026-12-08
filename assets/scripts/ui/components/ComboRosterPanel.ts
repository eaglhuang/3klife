// @spec-source → 羈絆戰場效果整併方案規格書 doc_spec_1358 §2.2；奧義系統.md (doc_spec_0030) E-10；PROG-2-11201
/**
 * ComboRosterPanel — 出征編成視窗的「合攻組合」入口鈕與名單頁。判定與文字在 core/systems/ComboRoster。
 *
 * 版面全按編成卡片的尺寸比例擺放；名單固定幾列重用，超過就翻頁。
 * Unity 對照：掛在編成 Canvas 下的子面板，列是固定的 prefab 池。
 */
import { _decorator, BlockInputEvents, Button, Color, Component, Graphics, Label, Node, UITransform } from 'cc';
import { comboRowText, type ComboEntry, type ComboLookup, type ComboNameOf } from '../../core/systems/ComboRoster';

const { ccclass } = _decorator;

const NODE_NAME = 'ComboRosterPanel';
const ROWS = 6;
/** 觸控目標最小高度（設計單位） */
const BUTTON_H = 52;
const TEXT = new Color(255, 246, 220, 255);
const READY = new Color(150, 232, 140, 255);
const MISSING = new Color(196, 186, 166, 255);
const PLATE = new Color(38, 32, 24, 252);
const BUTTON_FILL = new Color(112, 72, 28, 255);
const BORDER = new Color(226, 196, 126, 255);

export interface ComboRosterDeps {
    entries(): ComboEntry[];
    t: ComboLookup;
    nameOf: ComboNameOf;
    multiplier: number;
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
    private emptyLabel: Label | null = null;
    private list: ComboEntry[] = [];
    private page = 0;

    /** 掛在編成卡片上（重掛時先拆舊的），回傳面板 */
    public static mount(card: Node, deps: ComboRosterDeps): ComboRosterPanel {
        card.getChildByName(NODE_NAME)?.destroy();
        const node = new Node(NODE_NAME);
        node.layer = card.layer;
        const size = card.getComponent(UITransform)!.contentSize;
        node.addComponent(UITransform).setContentSize(size.width, size.height);
        card.addChild(node);
        const panel = node.addComponent(ComboRosterPanel);
        panel.build(deps, size.width, size.height);
        return panel;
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
        this.entry = this.button(this.node, 'Entry', width * 0.4, width * 0.12, height / 2 - 16 - BUTTON_H / 2, () => this.open());

        const sheet = this.child(this.node, 'Sheet', width, height);
        sheet.addComponent(BlockInputEvents);
        draw(sheet.addComponent(Graphics), width, height, PLATE);
        this.sheet = sheet;
        const title = this.label(sheet, 'Title', width * 0.6, BUTTON_H, 32);
        title.node.setPosition(0, height * 0.45);
        title.string = deps.t('combo.title');
        const rowTop = height * 0.38;
        const rowH = (height * 0.74) / ROWS;
        for (let i = 0; i < ROWS; i++) {
            const node = this.child(sheet, `Row${i}`, width * 0.94, rowH * 0.92);
            node.setPosition(0, rowTop - rowH * (i + 0.5));
            const head = this.label(node, 'Pair', width * 0.92, rowH * 0.46, 24);
            head.node.setPosition(0, rowH * 0.22);
            const status = this.label(node, 'Status', width * 0.92, rowH * 0.42, 20);
            status.node.setPosition(0, -rowH * 0.2);
            this.rows.push({ node, title: head, status });
        }
        this.emptyLabel = this.label(sheet, 'Empty', width * 0.8, BUTTON_H, 26);
        this.emptyLabel.string = deps.t('combo.empty');
        const bottom = -height * 0.45;
        this.button(sheet, 'Prev', width * 0.2, -width * 0.36, bottom, () => this.turn(-1)).string = deps.t('combo.prev');
        this.button(sheet, 'Next', width * 0.2, -width * 0.13, bottom, () => this.turn(1)).string = deps.t('combo.next');
        this.pageLabel = this.label(sheet, 'Page', width * 0.14, BUTTON_H, 24);
        this.pageLabel.node.setPosition(width * 0.08, bottom);
        this.button(sheet, 'Close', width * 0.22, width * 0.33, bottom, () => this.close()).string = deps.t('combo.close');
        sheet.active = false;
        this.refresh();
    }

    private open(): void {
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
        if (this.emptyLabel) this.emptyLabel.node.active = this.list.length === 0;
        if (this.pageLabel) this.pageLabel.string = `${this.page + 1} / ${pages}`;
    }

    private button(parent: Node, name: string, width: number, x: number, y: number, onClick: () => void): Label {
        const node = this.child(parent, name, width, BUTTON_H);
        node.setPosition(x, y);
        draw(node.addComponent(Graphics), width, BUTTON_H, BUTTON_FILL);
        node.addComponent(Button);
        node.on(Button.EventType.CLICK, onClick);
        return this.label(node, 'Text', width * 0.94, BUTTON_H * 0.8, 24);
    }

    private label(parent: Node, name: string, width: number, height: number, fontSize: number): Label {
        const node = this.child(parent, name, width, height);
        const label = node.addComponent(Label);
        label.string = '';
        label.fontSize = fontSize;
        label.lineHeight = fontSize + 4;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        label.color = TEXT;
        return label;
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

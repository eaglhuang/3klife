/**
 * TreatyPanel — 盟約畫面（View 層，獨立元件；本次不接 LobbyScene）。
 *
 * - 資料全由 buildTreatyPanelModel(port) 備好；本檔只負責排版、綁按鈕與文字。
 * - 只透過 TreatyPort 取資料與送出提議／解除，不直接碰 RivalNations。
 * - 全程式建構、只建一次：之後 refresh() 只換文字與按鈕顯示，收起時隱藏不銷毀。
 * - 版面用宿主可視尺寸的比例定位，不寫死座標。
 */
import { Color, Graphics, Label, Node, UITransform, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { buildTreatyPanelModel, type TreatyPort, type TreatyRow } from '../../core/systems/TreatyPanelModel';

type StopEvent = { propagationStopped?: boolean };

const PAPER_RATIO = { width: 0.86, height: 0.78 } as const;
const ROW_HEIGHT = 0.11;
const MAX_ROWS = 6;
const SHADE = new Color(0, 0, 0, 160);
const PAPER_FILL = new Color(30, 26, 20, 255);
const PAPER_BORDER = new Color(200, 160, 80, 255);
const TEXT_TITLE = new Color(240, 214, 140, 255);
const TEXT_BODY = new Color(236, 228, 210, 255);
const BTN_FILL = new Color(70, 52, 30, 255);
const BTN_DISABLED = new Color(50, 46, 42, 255);

interface Slot {
    readonly node: Node;
    readonly label: Label;
    readonly bg: Graphics;
    readonly hit: Node;
}

interface RowSlots {
    readonly name: Slot;
    readonly status: Slot;
    readonly clauses: Slot;
    readonly term: Slot;
    readonly propose: Slot;
    readonly dissolve: Slot;
}

export class TreatyPanel {
    private _root: Node | null = null;
    private _host: Node | null = null;
    private _port: TreatyPort | null = null;
    private _title!: Slot;
    private _summary!: Slot;
    private _notice!: Slot;
    private _rows: RowSlots[] = [];
    private _close!: Slot;
    private _shade!: Graphics;
    private _paper!: Node;
    private _paperGraphics!: Graphics;

    get active(): boolean { return !!this._root?.isValid && this._root.active; }

    /** 掛在 host 最上層顯示；重複呼叫直接換 port 並刷新。 */
    show(host: Node, port: TreatyPort): void {
        const root = this._ensureBuilt(host);
        this._port = port;
        this.refresh();
        root.active = true;
        root.setSiblingIndex(host.children.length - 1);
        this._layout();
    }

    /** 依 port 目前資料重畫列；點按後也呼叫這個。 */
    refresh(): void {
        if (!this._port || !this._root?.isValid) return;
        const i18n = services().i18n;
        const model = buildTreatyPanelModel(this._port);
        this._title.label.string = i18n.t('treaty.panel.title');
        this._summary.label.string = i18n.t('treaty.panel.summary', String(model.alliedCount));
        this._close.label.string = i18n.t('treaty.panel.close');
        for (let i = 0; i < this._rows.length; i++) {
            const slots = this._rows[i];
            const row: TreatyRow | undefined = model.rows[i];
            this._setVisible(slots, !!row);
            if (!row) continue;
            slots.name.label.string = row.name;
            slots.status.label.string = i18n.t(`treaty.status.${row.status}`);
            slots.clauses.label.string = row.clauseKeys.length
                ? row.clauseKeys.map((k) => i18n.t(k)).join('；')
                : i18n.t('treaty.clause.none');
            slots.term.label.string = i18n.t(row.termKey, ...row.termArgs);
            this._setButton(slots.propose, i18n.t('treaty.btn.propose'), row.canPropose, () => this._act(() => this._port!.proposeAlliance(row.id)));
            this._setButton(slots.dissolve, i18n.t('treaty.btn.dissolve'), row.canDissolve, () => this._act(() => this._port!.dissolveAlliance(row.id)));
        }
        if (model.rows.length === 0) this._notice.label.string = i18n.t('treaty.empty');
    }

    /** 收起（不銷毀，下次重用）。 */
    dismiss(): void {
        if (this._root?.isValid) this._root.active = false;
    }

    /** 場景離開時真正銷毀。 */
    dispose(): void {
        if (this._host?.isValid) this._host.off(Node.EventType.SIZE_CHANGED, this._layout, this);
        if (this._root?.isValid) this._root.destroy();
        this._root = null;
        this._host = null;
        this._port = null;
        this._rows = [];
    }

    private _act(run: () => { ok: boolean; message: string }): void {
        const result = run();
        this._notice.label.string = result.message;
        this.refresh();
    }

    private _setVisible(slots: RowSlots, visible: boolean): void {
        for (const s of Object.values(slots) as Slot[]) s.node.active = visible;
    }

    private _setButton(slot: Slot, text: string, enabled: boolean, onTap: () => void): void {
        slot.label.string = text;
        slot.label.color = enabled ? TEXT_BODY : new Color(120, 112, 100, 255);
        this._paintBox(slot, enabled ? BTN_FILL : BTN_DISABLED);
        slot.hit.off(Node.EventType.TOUCH_END);
        slot.hit.active = enabled;
        if (enabled) {
            slot.hit.on(Node.EventType.TOUCH_END, (event?: StopEvent) => {
                if (event) event.propagationStopped = true;
                onTap();
            });
        }
    }

    private _ensureBuilt(host: Node): Node {
        if (this._root?.isValid && this._host === host) return this._root;
        if (this._root) this.dispose();
        const root = new Node('TreatyPanel');
        root.layer = host.layer;
        root.addComponent(UITransform);
        const widget = root.addComponent(Widget);
        widget.isAlignLeft = widget.isAlignRight = widget.isAlignTop = widget.isAlignBottom = true;
        widget.left = widget.right = widget.top = widget.bottom = 0;

        this._shade = this._child(root, 'Shade').addComponent(Graphics);
        this._paper = this._child(root, 'Paper');
        this._paperGraphics = this._paper.addComponent(Graphics);
        this._title = this._slot(this._paper, 'Title', TEXT_TITLE);
        this._summary = this._slot(this._paper, 'Summary', TEXT_BODY);
        this._notice = this._slot(this._paper, 'Notice', TEXT_BODY);
        for (let i = 0; i < MAX_ROWS; i++) {
            const row = this._child(this._paper, `Row${i}`);
            this._rows.push({
                name: this._slot(row, 'Name', TEXT_TITLE),
                status: this._slot(row, 'Status', TEXT_BODY),
                clauses: this._slot(row, 'Clauses', TEXT_BODY),
                term: this._slot(row, 'Term', TEXT_BODY),
                propose: this._button(row, 'Propose'),
                dissolve: this._button(row, 'Dissolve'),
            });
        }
        this._close = this._button(this._paper, 'Close');
        this._close.hit.on(Node.EventType.TOUCH_END, (event?: StopEvent) => {
            if (event) event.propagationStopped = true;
            this.dismiss();
        });
        // 點遮罩不收起，避免誤觸；只有「關閉」鍵收起。吃掉點擊，免得點穿到底下畫面。
        root.on(Node.EventType.TOUCH_END, (event?: StopEvent) => { if (event) event.propagationStopped = true; });

        host.addChild(root);
        this._root = root;
        this._host = host;
        host.on(Node.EventType.SIZE_CHANGED, this._layout, this);
        this._layout();
        return root;
    }

    private _layout(): void {
        if (!this._host?.isValid || !this._root?.isValid) return;
        const hostTf = this._host.getComponent(UITransform);
        if (!hostTf) return;
        const w = hostTf.width;
        const h = hostTf.height;
        const pw = w * PAPER_RATIO.width;
        const ph = h * PAPER_RATIO.height;
        this._shade.clear();
        this._shade.fillColor = SHADE;
        this._shade.rect(-w / 2, -h / 2, w, h);
        this._shade.fill();
        this._paper.getComponent(UITransform)?.setContentSize(pw, ph);
        this._paperGraphics.clear();
        this._paperGraphics.fillColor = PAPER_FILL;
        this._paperGraphics.rect(-pw / 2, -ph / 2, pw, ph);
        this._paperGraphics.fill();
        this._paperGraphics.strokeColor = PAPER_BORDER;
        this._paperGraphics.rect(-pw / 2, -ph / 2, pw, ph);
        this._paperGraphics.stroke();

        const top = ph / 2;
        this._place(this._title, 0, top - ph * 0.06, pw * 0.9, ph * 0.07);
        this._place(this._summary, 0, top - ph * 0.13, pw * 0.9, ph * 0.05);
        for (let i = 0; i < this._rows.length; i++) {
            const y = top - ph * (0.2 + ROW_HEIGHT * i);
            const r = this._rows[i];
            this._place(r.name, -pw * 0.38, y, pw * 0.18, ph * 0.05);
            this._place(r.status, -pw * 0.18, y, pw * 0.14, ph * 0.05);
            this._place(r.clauses, -pw * 0.02, y, pw * 0.28, ph * 0.05);
            this._place(r.term, pw * 0.2, y, pw * 0.14, ph * 0.05);
            this._placeButton(r.propose, pw * 0.33, y, pw * 0.11, ph * 0.06);
            this._placeButton(r.dissolve, pw * 0.44, y, pw * 0.11, ph * 0.06);
        }
        this._place(this._notice, 0, -ph * 0.36, pw * 0.9, ph * 0.06);
        this._placeButton(this._close, 0, -ph * 0.44, pw * 0.3, ph * 0.08);
    }

    private _place(slot: Slot, x: number, y: number, w: number, h: number): void {
        slot.node.setPosition(x, y, 0);
        const tf = slot.node.getComponent(UITransform) ?? slot.node.addComponent(UITransform);
        tf.setContentSize(w, h);
        slot.label.overflow = Label.Overflow.SHRINK;
        slot.label.enableWrapText = false;
        slot.label.fontSize = Math.max(12, Math.round(h * 0.5));
        slot.label.lineHeight = Math.round(h * 0.6);
    }

    private _placeButton(slot: Slot, x: number, y: number, w: number, h: number): void {
        this._place(slot, x, y, w, h);
        slot.hit.getComponent(UITransform)?.setContentSize(w, h);
        this._paintBox(slot, BTN_FILL);
    }

    /** 依節點目前尺寸畫一塊底色（按鈕底）；尺寸由 _placeButton 設定。 */
    private _paintBox(slot: Slot, color: Color): void {
        const tf = slot.node.getComponent(UITransform);
        const w = tf?.width ?? 0;
        const h = tf?.height ?? 0;
        slot.bg.clear();
        slot.bg.fillColor = color;
        slot.bg.rect(-w / 2, -h / 2, w, h);
        slot.bg.fill();
    }

    private _child(parent: Node, name: string): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform);
        parent.addChild(node);
        return node;
    }

    private _slot(parent: Node, name: string, color: Color): Slot {
        const node = this._child(parent, name);
        const label = node.addComponent(Label);
        label.color = color;
        const bg = node.addComponent(Graphics);
        const hit = this._child(node, `${name}Hit`);
        return { node, label, bg, hit };
    }

    private _button(parent: Node, name: string): Slot {
        return this._slot(parent, name, TEXT_BODY);
    }
}

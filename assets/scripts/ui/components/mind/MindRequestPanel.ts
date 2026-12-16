// @spec-source → 武將心智提案 §2.6 主動請求與信箱（PROG-2-9150 MIND-2）
/**
 * 季報信箱（PROG-2-12399 新畫面）：右下角入口＋全螢幕信箱。一次只開一封，武將站在面前說話，回完就地看回話。
 * 順序與文字在 coreux/MailboxModel，排版在 coreux/MailboxLayout，這裡只管開關、點擊與重畫。
 * 資料與動作全由 host 回呼提供，面板不碰 GameSession。
 * Unity 對照：像一個 RuntimePanel（code-first UI），Presenter 是 LobbyScene 傳進來的 host 回呼。
 */
import { BlockInputEvents, Button, Color, Graphics, HorizontalTextAlignment, Label, Node, sys, UITransform, VerticalTextAlignment, Widget } from 'cc';
import type { MindRequest, MindResolveResult } from '../../../core/mind/MindTypes';
import { mindBadgeText } from './MindRequestView';
import type { SeasonDigestNote } from '../../../core/systems/SeasonDigest';
import { computeSafeInsets, type SafeInsets } from '../../../shared/cutin/cutinSupport';
import { mailboxScreen, mailPageOf } from '../../coreux/MailboxLayout';
import { keepMailOrder, letterItem, mailOrder, nextMail, noteItem, type MailItem } from '../../coreux/MailboxModel';
import { mailboxText, type MailboxT } from '../../coreux/MailboxText';
import { UxPainter } from '../../coreux/UxPainter';
import { buildDigestRows, digestText, SEASON_DIGEST_TEXTS, type DigestTextLookup } from './SeasonDigestView';

export interface MindRequestPanelHost {
    mailbox: () => MindRequest[];
    nameOf: (generalId: string) => string;
    markRead: (id: string) => void;
    resolve: (id: string, accept: boolean) => Promise<MindResolveResult>;
    /** 面板建好或重畫後，讓外面把節點拉到最上層 */
    bringToFront?: (node: Node) => void;
    /** 季報紀要（首年前幾季併進信箱的純資訊報表，PROG-2-10068）；沒給就沒有紀要列 */
    digest?: () => SeasonDigestNote[];
    /** 紀要文字查表（i18n）；沒給用 zh-TW 預設 */
    lookup?: DigestTextLookup;
    /** 該紀要對應的市井奇遇是否還能抉擇（決定要不要出「去看看」） */
    encounterOpen?: (note: SeasonDigestNote) => boolean;
    /** 開信箱面板即算看過：紅點熄滅 */
    markDigestRead?: (id: string) => void;
    /** 「知道了」：把紀要移出信箱 */
    dismissDigest?: (id: string) => void;
    /** 「去看看」：宿主開三國季報；回傳後面板會收起，避免疊在季報上 */
    openDigest?: (id: string) => void;
}

function makeLabel(parent: Node, name: string, text: string, size: number, color: Color, w: number, h: number, x: number, y: number, align = HorizontalTextAlignment.LEFT): Label {
    const node = new Node(name);
    parent.addChild(node);
    node.setPosition(x, y, 0);
    node.addComponent(UITransform).setContentSize(w, h);
    const label = node.addComponent(Label);
    label.string = text;
    label.fontSize = size;
    label.lineHeight = size + 6;
    label.color = color;
    label.horizontalAlign = align;
    label.verticalAlign = VerticalTextAlignment.CENTER;
    label.overflow = Label.Overflow.SHRINK;
    label.enableWrapText = true;
    return label;
}

function fillRect(node: Node, w: number, h: number, color: Color): void {
    const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
    g.clear();
    g.fillColor = color;
    g.rect(-w / 2, -h / 2, w, h);
    g.fill();
}

/** 程式碼建的節點預設不在 UI 相機的圖層上，要整串跟著父節點的圖層才畫得出來 */
function applyLayer(node: Node, layer: number): void {
    node.layer = layer;
    for (const child of node.children) applyLayer(child, layer);
}

export class MindRequestPanel {
    public readonly entry: Node;
    public readonly panel: Node;
    private readonly _badge: Label;
    /** 未讀紅點（有待回應請求或未讀紀要時亮） */
    private readonly _dot: Node;
    private readonly _painter: UxPainter;
    private readonly _t: MailboxT;
    private _open = false;
    private _busy = false;
    /** 打開時排好的順序；開著的期間不重排，回完一封其他信不會跳動 */
    private _order: string[] = [];
    private _openKey = '';
    private _page = 0;
    private _answered = false;

    public constructor(private readonly _host: MindRequestPanelHost, parent: Node) {
        this.entry = new Node('BtnMindMailbox');
        parent.addChild(this.entry);
        this.entry.addComponent(UITransform).setContentSize(150, 56);
        fillRect(this.entry, 150, 56, new Color(120, 70, 30, 230));
        this._badge = makeLabel(this.entry, 'Text', digestText(this._host.lookup, SEASON_DIGEST_TEXTS.mailboxEntry), 24, new Color(255, 240, 200, 255), 150, 56, 0, 0, HorizontalTextAlignment.CENTER);
        this._dot = new Node('UnreadDot');
        this.entry.addChild(this._dot);
        this._dot.setPosition(66, 22, 0);
        this._dot.addComponent(UITransform).setContentSize(22, 22);
        const dotGraphics = this._dot.addComponent(Graphics);
        dotGraphics.fillColor = new Color(235, 50, 40, 255);
        dotGraphics.circle(0, 0, 11);
        dotGraphics.fill();
        this._dot.active = false;
        const widget = this.entry.addComponent(Widget);
        // 放右下角空白處（PROG-2-9953）：貼底欄右側、推進一季鈕（右下角 200x84）的左邊，右上角被內政／人脈面板蓋住點不到
        widget.isAlignBottom = true; widget.isAlignRight = true; widget.bottom = 38; widget.right = 250;
        this.entry.addComponent(Button);
        this.entry.on(Button.EventType.CLICK, () => { this.toggle(); });

        this.panel = new Node('MindMailboxPanel');
        parent.addChild(this.panel);
        this.panel.addComponent(UITransform).setContentSize(1920, 1080);
        const full = this.panel.addComponent(Widget);
        full.isAlignLeft = full.isAlignRight = full.isAlignTop = full.isAlignBottom = true;
        full.left = full.right = full.top = full.bottom = 0;
        this.panel.addComponent(BlockInputEvents);
        this.panel.layer = parent.layer;
        this._t = mailboxText(this._host.lookup);
        this._painter = new UxPainter(this.panel, (action) => { this._act(action); });
        this.panel.on(Node.EventType.SIZE_CHANGED, () => { if (this._open) this._render(); });
        this.panel.active = false;
        applyLayer(this.entry, parent.layer);
        this.refresh();
    }

    public get isOpen(): boolean { return this._open; }

    public open(): void {
        this._open = true;
        this._answered = false;
        this._page = 0;
        this._openKey = '';
        const items = this._items();
        this._order = mailOrder(items);
        this.panel.active = true;
        this.panel.getComponent(Widget)?.updateAlignment();
        this._host.bringToFront?.(this.entry);
        this._host.bringToFront?.(this.panel);
        // 橫屏左右並排，一進來就把第一封打開；直屏先看列表
        if (!this._isPortrait() && this._order.length > 0) this._openMail(this._order[0]);
        else this.refresh();
    }

    public close(): void {
        this._open = false;
        this.panel.active = false;
        this._painter.clear();
        this.refresh();
    }

    public toggle(): void {
        if (this._open) this.close(); else this.open();
    }

    /** 入口文字（四語系 i18n，PROG-2-10092：信箱改名季報信箱） */
    private _entryLabel(): string {
        return digestText(this._host.lookup, SEASON_DIGEST_TEXTS.mailboxEntry);
    }

    /** 換季、讀檔、回應之後重畫：徽章數字、紅點與信箱內容 */
    public refresh(): void {
        const requests = this._host.mailbox();
        const notes = this._host.digest?.() ?? [];
        const waiting = requests.filter((r) => r.status === 'PENDING').length + notes.filter((n) => !n.read).length;
        this._badge.string = mindBadgeText(waiting, this._entryLabel());
        this._dot.active = waiting > 0;
        const show = requests.length > 0 || notes.length > 0;
        if (show && !this.entry.active) this._host.bringToFront?.(this.entry);
        this.entry.active = show;
        if (this._open) this._render();
    }

    private _items(): MailItem[] {
        const notes = this._host.digest?.() ?? [];
        const byId = new Map(notes.map((n) => [n.id, n]));
        return [
            ...this._host.mailbox().map((r) => letterItem(r, this._host.nameOf, this._t)),
            ...buildDigestRows(notes, this._host.lookup, this._host.encounterOpen).map((row) => noteItem(byId.get(row.id)!, row, this._t)),
        ];
    }

    private _size(): { w: number; h: number } {
        const t = this.panel.getComponent(UITransform)!;
        return { w: t.width, h: t.height };
    }

    private _insets(): SafeInsets {
        const { w, h } = this._size();
        return computeSafeInsets({ width: w, height: h }, sys.getSafeAreaRect?.() ?? null);
    }

    private _isPortrait(): boolean {
        const { w, h } = this._size();
        return h > w;
    }

    private _render(): void {
        const { w, h } = this._size();
        const items = keepMailOrder(this._items(), this._order);
        const screen = mailboxScreen(w, h, { items, openKey: this._openKey, page: this._page, answered: this._answered }, this._t, this._insets());
        this._painter.render(screen.frame, screen.items);
    }

    /** 打開一封才算看過；列表翻到那一封所在的頁 */
    private _openMail(key: string): void {
        this._openKey = key;
        const items = keepMailOrder(this._items(), this._order);
        const item = items.find((m) => m.key === key);
        if (item?.unread) {
            if (item.type === 'letter') this._host.markRead(item.id);
            else this._host.markDigestRead?.(item.id);
        }
        const { w, h } = this._size();
        this._page = mailPageOf(w, h, this._insets(), items, key);
        this.refresh();
    }

    private _act(action: string): void {
        if (this._busy) return;
        const at = action.indexOf(':');
        const verb = at < 0 ? action : action.slice(0, at);
        const arg = at < 0 ? '' : action.slice(at + 1);
        const items = keepMailOrder(this._items(), this._order);
        const item = items.find((m) => m.key === this._openKey);
        switch (verb) {
            case 'back':
                if (this._isPortrait() && item) { this._openKey = ''; this.refresh(); } else this.close();
                return;
            case 'page': this._page = Math.max(0, this._page + Number(arg)); this.refresh(); return;
            case 'open': this._openMail(arg); return;
            case 'reply': if (item) void this._answer(item.id, arg === '1'); return;
            case 'go': if (item) this._host.openDigest?.(item.id); return;
            case 'ack': {
                if (!item) return;
                // 橫屏接著看下一封；直屏回列表
                const next = this._isPortrait() ? null : nextMail(items, item.key);
                this._host.dismissDigest?.(item.id);
                if (next) this._openMail(next.key);
                else { this._openKey = ''; this.refresh(); }
                return;
            }
        }
    }

    private async _answer(id: string, accept: boolean): Promise<void> {
        if (this._busy) return;
        this._busy = true;
        try {
            const result = await this._host.resolve(id, accept);
            if (result.ok) this._answered = true;
        } finally {
            this._busy = false;
            this.refresh();
        }
    }
}

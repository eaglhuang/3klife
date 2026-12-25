// @spec-source → 武將心智提案 §2.6 主動請求與信箱（PROG-2-9150 MIND-2）
/**
 * 季報信箱（PROG-2-12399 新畫面）：右下角入口＋全螢幕信箱。一次只開一封，武將站在面前說話，回完就地看回話。
 * 順序與文字在 coreux/MailboxModel，排版在 coreux/MailboxLayout，這裡只管開關、點擊與重畫。
 * 資料與動作全由 host 回呼提供，面板不碰 GameSession。
 * Unity 對照：像一個 RuntimePanel（code-first UI），Presenter 是 LobbyScene 傳進來的 host 回呼。
 */
import { Button, Color, Graphics, HorizontalTextAlignment, Label, Node, UITransform, VerticalTextAlignment, Widget } from 'cc';
import type { MindRequest, MindResolveResult } from '../../../core/mind/MindTypes';
import { mailboxEntryAnchor, mailboxEntrySize } from '../../core/LobbyOverlayRules';
import { getHallStreetBottom, getHallStreetInset, getHallStreetScale } from '../../../core/systems/HallLandscapeChrome';
import { peekOrientation } from '../../core/OrientationManager';
import { mindBadgeText, mindMailState, mindWaitingCounts } from './MindRequestView';
import type { SeasonDigestNote } from '../../../core/systems/SeasonDigest';
import { mailboxAlone, mailboxOccupiedRects, mailboxScreen, mailPageOf } from '../../coreux/MailboxLayout';
import { keepMailOrder, letterItem, lifeLetterItem, mailOrder, nextMail, noteItem, type MailItem } from '../../coreux/MailboxModel';
import { unreadLifeLetters, type LifeLetterMail } from '../../../core/life/LifeLetters';
import { mailboxText, type MailboxT } from '../../coreux/MailboxText';
import type { UxFrame, UxItem, UxRect } from '../../coreux/UxDraw';
import { UxPage, type UxPageSize } from '../../coreux/UxPage';
import { OpeningOfferPopupController } from '../../core/OpeningOfferPopupController';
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
    /** 武將來信（生活圈寫給主公的信，PROG-2-12771）；沒給就沒有來信列 */
    lifeLetters?: () => LifeLetterMail[];
    /** 來信整封內文（宿主查表、代入後的文字）；沒給內文為空 */
    lifeLetterText?: (mail: LifeLetterMail) => string;
    /** 打開來信即算看過：紅點熄滅 */
    markLifeLetterRead?: (id: string) => void;
    /** 「去見一面」：面板先關信箱，再呼叫這裡（宿主負責跳到武將所在場所）；沒給就不顯示這顆鈕 */
    onFind?: (generalId: string) => void;
    /** 入口由宿主自己放（例如模擬市民組接線）：為 true 時自帶的入口不顯示，也不拉到最上層；沒給＝照舊 */
    hideEntry?: boolean;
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
    private readonly _page: UxPage;
    private readonly _t: MailboxT;
    private _open = false;
    private _busy = false;
    /** 打開時排好的順序；開著的期間不重排，回完一封其他信不會跳動 */
    private _order: string[] = [];
    private _openKey = '';
    private _listPage = 0;
    private _answered = false;

    public constructor(private readonly _host: MindRequestPanelHost, parent: Node) {
        this.entry = new Node('BtnMindMailbox');
        parent.addChild(this.entry);
        if (this._host.hideEntry) this.entry.active = false;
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
        // 橫屏排在「出去逛逛」左邊同一列，直屏在推進一季那排上面；位置見 mailboxEntryAnchor
        widget.isAlignBottom = true; widget.isAlignRight = true;
        this._applyEntryAnchor(widget);
        // 換手機寬度或轉向時跟著重排，不會又疊回逛逛鈕上
        parent.on(Node.EventType.SIZE_CHANGED, () => { if (this.entry.isValid) this._applyEntryAnchor(); }, this.entry);
        this.entry.addComponent(Button);
        this.entry.on(Button.EventType.CLICK, () => { this.toggle(); });

        this._t = mailboxText(this._host.lookup);
        this._page = new UxPage(parent, 'MindMailboxPanel', (size) => this._draw(size), (action) => { this._act(action); });
        this.panel = this._page.node;
        applyLayer(this.entry, parent.layer);
        this.refresh();
    }

    public get isOpen(): boolean { return this._open; }

    /** 信箱入口狀態（唯讀）：hasMail＝入口的顯示條件（不管 hideEntry）；unread＝紅點的條件 */
    public get mailState(): { hasMail: boolean; unread: number } {
        return mindMailState(this._host.mailbox(), this._host.digest?.() ?? [], this._host.lifeLetters?.() ?? []);
    }

    /** 面板開著時佔住的按鈕矩形（節點座標，畫布中心原點、x／y 為左下角）；關著回空陣列 */
    public occupiedRects(): UxRect[] {
        if (!this._open) return [];
        const { frame, items } = this._draw(this._page.size());
        return mailboxOccupiedRects(frame, items);
    }

    public open(): void {
        this._open = true;
        this._answered = false;
        this._listPage = 0;
        this._openKey = '';
        const items = this._items();
        this._order = mailOrder(items);
        this._page.show();
        if (!this._host.hideEntry) this._host.bringToFront?.(this.entry);
        this._host.bringToFront?.(this.panel);
        // 橫屏左右並排，一進來就把第一封打開；直屏先看列表
        if (!this._page.size().portrait && this._order.length > 0) this._openMail(this._order[0]);
        else this.refresh();
    }

    public close(): void {
        this._open = false;
        this._page.hide();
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
    /** 直屏要抬到底欄與推進一季那排上面，不壓「培育」（第 12 版修錯 9） */
    private _applyEntryAnchor(widget: Widget | null = this.entry.getComponent(Widget)): void {
        if (!widget) return;
        const portrait = peekOrientation() === 'portrait';
        this._resizeEntry(mailboxEntrySize(portrait));
        const canvas = this.entry.parent?.getComponent(UITransform)?.contentSize;
        const anchor = mailboxEntryAnchor(portrait, canvas?.width || undefined, canvas?.height || undefined, getHallStreetScale(), getHallStreetInset(), getHallStreetBottom());
        if (widget.bottom !== anchor.bottom || widget.right !== anchor.right) {
            widget.bottom = anchor.bottom;
            widget.right = anchor.right;
            widget.updateAlignment();
        }
    }

    private _resizeEntry(size: { width: number; height: number }): void {
        const box = this.entry.getComponent(UITransform)!;
        if (box.contentSize.width === size.width && box.contentSize.height === size.height) return;
        fillRect(this.entry, size.width, size.height, new Color(120, 70, 30, 230));
        box.setContentSize(size.width, size.height);
        this._badge.node.getComponent(UITransform)!.setContentSize(size.width, size.height);
        this._dot.setPosition(size.width / 2 - 9, size.height / 2 - 6, 0);
    }

    public refresh(): void {
        this._applyEntryAnchor();
        const requests = this._host.mailbox();
        const notes = this._host.digest?.() ?? [];
        const life = this._host.lifeLetters?.() ?? [];
        const counts = mindWaitingCounts(requests, notes);
        const unreadLife = unreadLifeLetters(life);
        this._badge.string = mindBadgeText(counts.letters + unreadLife, this._entryLabel());
        const state = mindMailState(requests, notes, life);
        this._dot.active = state.unread > 0;
        const show = state.hasMail && !this._host.hideEntry;
        if (show && !this.entry.active) this._host.bringToFront?.(this.entry);
        this.entry.active = show;
        if (this._open) this._page.render();
    }

    private _items(): MailItem[] {
        const notes = this._host.digest?.() ?? [];
        const byId = new Map(notes.map((n) => [n.id, n]));
        return [
            ...this._host.mailbox().map((r) => letterItem(r, this._host.nameOf, this._t)),
            ...(this._host.lifeLetters?.() ?? []).map((m) => lifeLetterItem(m, this._host.nameOf, this._host.lifeLetterText?.(m) ?? '', this._t)),
            ...buildDigestRows(notes, this._host.lookup, this._host.encounterOpen).map((row) => noteItem(byId.get(row.id)!, row, this._t)),
        ];
    }

    private _draw({ width, height, insets }: UxPageSize): { frame: UxFrame; items: UxItem[] } {
        const items = keepMailOrder(this._items(), this._order);
        return mailboxScreen(width, height, { items, openKey: this._openKey, page: this._listPage, answered: this._answered, findable: !!this._host.onFind }, this._t, insets);
    }

    /** 打開一封才算看過；列表翻到那一封所在的頁 */
    private _openMail(key: string): void {
        this._openKey = key;
        const items = keepMailOrder(this._items(), this._order);
        const item = items.find((m) => m.key === key);
        if (item?.unread) {
            if (item.type === 'letter') this._host.markRead(item.id);
            else if (item.type === 'life') this._host.markLifeLetterRead?.(item.id);
            else this._host.markDigestRead?.(item.id);
        }
        const { width, height, insets } = this._page.size();
        this._listPage = mailPageOf(width, height, insets, items, key);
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
            case 'back': {
                // 整頁看信時返回鈕回列表，不直接關信箱
                const s = this._page.size();
                if (mailboxAlone(s.width, s.height, s.insets, item)) { this._openKey = ''; this.refresh(); } else this.close();
                return;
            }
            case 'page': this._listPage = Math.max(0, this._listPage + Number(arg)); this.refresh(); return;
            case 'open': this._openMail(arg); return;
            case 'reply': if (item) void this._answer(item.id, arg === '1'); return;
            case 'go': {
                if (item?.type === 'life') { this.close(); this._host.onFind?.(item.generalId); return; }
                if (item?.id.startsWith('offer-')) OpeningOfferPopupController.requestByPlayer();
                if (item) this._host.openDigest?.(item.id);
                return;
            }
            case 'ack': {
                if (!item) return;
                // 分欄的橫屏接著看下一封；整頁看信（直屏、或來信放不下）回列表
                const s = this._page.size();
                const next = mailboxAlone(s.width, s.height, s.insets, item) ? null : nextMail(items, item.key);
                // 只有紀要「知道了」會移出信箱；來信只是看完，留在列表（已讀）
                if (item.type === 'note') this._host.dismissDigest?.(item.id);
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

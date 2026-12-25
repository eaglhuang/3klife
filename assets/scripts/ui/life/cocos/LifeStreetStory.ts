// @spec-source → 生活圈美術方案-1220 方案 A 劇情模式；大街版（接在 FigureStoryLayout 上）
/**
 * LifeStreetStory — 大街上點武將後的劇情畫面（和店內劇情模式同一套版面）
 *
 * 大街當底（變暗）、方形大頭照欄、下方對話框加選項。外殼是 UxPage，對外的 setLine／setBond／close／root
 * 和 LifeTalkPage 相同，送禮面板可以直接掛在 root 底下。
 * 只負責畫面：字串、底圖路徑、交情字都由呼叫端給（這裡不碰 i18n）。
 */
import { Label, Node, type EventTouch } from 'cc';
import { storyPanelRect, type FigureStoryPerson } from '../../coreux/FigureStoryLayout';
import { streetGiftScreen, streetTalkScreen, talkPlateOf, type StreetGiftView, type StreetTalkView } from '../../coreux/StreetTalkLayout';
import type { UxFrame, UxItem } from '../../coreux/UxDraw';
import { UxPage } from '../../coreux/UxPage';
import { MaterialPlate } from '../../components/MaterialPlate';
import { countUpLabel } from '../../components/PremiumResultPopupSkin';

export interface StreetStoryOptions {
    /** 底圖路徑（UxPainter 格式，不含 /spriteFrame）；每次重畫都問一次，直橫切換時底圖跟著換 */
    bg: () => string;
    shopName: string;
    /** 大街上的人（說話的人一定要在裡面） */
    people: readonly FigureStoryPerson[];
    speakerId: string;
    line: string;
    /** 第一個是主鈕（閒聊），其餘是回話鈕（最多三顆）；點第 i 個送出 action:i */
    actions: readonly string[];
    leaveLabel: string;
    /** 交情 0～1 → 名牌旁的小字；沒給就不顯示 */
    noteOf?: (ratio: number) => string | undefined;
    bond: number;
    /** 點擊回報：'action:i'、'leave'、'who:<id>' */
    onAction: (action: string) => void;
}

export class LifeStreetStory {
    public readonly root: Node;
    private readonly page: UxPage;
    private line: string;
    private bond: number;
    private note: string | undefined;
    private closed = false;

    public constructor(parent: Node, private readonly opts: StreetStoryOptions) {
        this.line = opts.line;
        this.bond = opts.bond;
        this.note = opts.noteOf?.(opts.bond);
        this.page = new UxPage(parent, 'LifeStreetStory', ({ width, height, insets }) => streetTalkScreen(width, height, this.view(), insets), (action) => this.opts.onAction(action));
        this.page.afterRender = dressTalkButtons;
        this.root = this.page.node;
        this.page.show();
        this.page.render();
        this.listenSwipe();
    }

    public setLine(text: string): void {
        if (this.closed) return;
        this.line = text;
        this.page.render();
    }

    public setBond(ratio: number): void {
        if (this.closed) return;
        const before = this.note?.match(/\d+/)?.[0];
        this.bond = Math.max(0, Math.min(1, ratio));
        this.note = this.opts.noteOf?.(this.bond);
        this.page.render();
        // 交情數字變了就從舊值跳到新值
        const after = this.note?.match(/\d+/)?.[0];
        if (before === undefined || after === undefined || before === after) return;
        countUpLabel(this.root.getComponentsInChildren(Label).find((l) => l.string === this.note), 0.8, Number(before));
    }

    public close(): void {
        if (this.closed) return;
        this.closed = true;
        this.page.hide();
        if (this.root.isValid) {
            this.root.removeFromParent();
            this.root.destroy();
        }
    }

    /** 對話框（含選項鈕）佔的位置（畫面中心為原點、左下角座標）；關了回 null */
    public panelRect(): { x: number; y: number; w: number; h: number } | null {
        if (this.closed || !this.root.isValid) return null;
        const { width, height, insets } = this.page.size();
        const { frame, items } = streetTalkScreen(width, height, this.view(), insets);
        return storyPanelRect(items, frame.scale, width, height);
    }

    /** 找人鈕在頂列右側的位置（畫面中心為原點、左下角座標）；關了回 null */
    public findRect(): { x: number; y: number; w: number; h: number } | null {
        if (this.closed || !this.root.isValid) return null;
        const { width, height, insets } = this.page.size();
        const { frame, find } = streetTalkScreen(width, height, this.view(), insets);
        const k = frame.scale;
        return { x: find.x * k - width / 2, y: height / 2 - (find.y + find.h) * k, w: find.w * k, h: find.h * k };
    }

    /** 頭像列可左右滑：換前一位／後一位 */
    private listenSwipe(): void {
        this.root.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            const from = e.getUIStartLocation();
            const to = e.getUILocation();
            const dx = to.x - from.x;
            if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(to.y - from.y) * 2) return;
            const list = this.opts.people;
            const at = list.findIndex((q) => q.id === this.opts.speakerId);
            const next = list[at + (dx < 0 ? 1 : -1)];
            if (at >= 0 && next) this.opts.onAction(`who:${next.id}`);
        }, this, true);
    }

    private view(): StreetTalkView {
        const o = this.opts;
        return {
            bg: o.bg(),
            place: o.shopName,
            people: o.people,
            speakerId: o.speakerId,
            line: this.line,
            actions: o.actions,
            backLabel: o.leaveLabel,
            note: this.note,
        };
    }
}

/** UxPainter 畫完後把按鈕換成既有白瓷／藍釉（節點順序＝清單順序） */
function dressTalkButtons(painter: Node, _frame: UxFrame, items: readonly UxItem[]): void {
    items.forEach((item, i) => {
        const node = painter.children[i];
        if (item.k !== 'button' || !node) return;
        const plate = talkPlateOf(item.name);
        MaterialPlate.attach(node, { material: 'porcelain', ...plate });
    });
}

export interface StreetGiftOptions extends Omit<StreetGiftView, 'selected' | 'page' | 'reason'> {
    needLabel: string;
    onSend: (uid: string) => void;
    onMake: () => void;
    onBack: () => void;
}

/** 送禮小窗：收禮人、作品卡（選中有外框與勾）、返回左下、送出右下 */
export class LifeStreetGift {
    private readonly page: UxPage;
    private selected: string | null = null;
    private index = 0;
    private reason: string | undefined;

    public constructor(parent: Node, private readonly o: StreetGiftOptions) {
        this.page = new UxPage(parent, 'LifeStreetGift', ({ width, height, insets }) => streetGiftScreen(width, height, { ...this.o, selected: this.selected, page: this.index, reason: this.reason }, insets), (action) => this.act(action));
        this.page.afterRender = dressTalkButtons;
        this.page.show();
        this.page.render();
    }

    public close(): void {
        if (!this.page.node.isValid) return;
        this.page.hide();
        this.page.node.removeFromParent();
        this.page.node.destroy();
    }

    private act(action: string): void {
        if (action === 'back') { this.o.onBack(); return; }
        if (action === 'make') { this.o.onMake(); return; }
        if (action === 'send') { if (this.selected) this.o.onSend(this.selected); return; }
        if (action === 'need') this.reason = this.o.needLabel;
        else if (action.startsWith('pick:')) { this.selected = action.slice(5); this.reason = undefined; }
        else if (action.startsWith('page:')) this.index = Math.max(0, this.index + Number(action.slice(5)));
        this.page.render();
    }
}

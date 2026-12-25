// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603) §8 底列、§10 候選與不可出戰原因、§15-13 節點池；實作卡 PROG-2-11488
/**
 * 出征編制底部武將頭像列（節點池，橫向拖曳捲動）。
 *
 * 只負責排版與觸碰；資料由 SortieSetupController.rosterStripCells() 給，窗口計算在 SortieRosterStripWindow（純函式）。
 * 節點數與名冊人數無關：捲動時只換掉池中節點的資料，不新建節點（§15-13）。
 * 不可出戰者頭像灰階；點了回傳 id 與 false，由呼叫端顯示原因（§10.2）。
 */
import { Color, Graphics, Label, Node, Sprite, UITransform, Vec3, EventTouch } from 'cc';
import { loadGeneralAvatar, generalGenderOf } from './GeneralAvatarLoader';
import { computeStripWindow, clampStripScroll, stripFrameRgb } from './SortieRosterStripWindow';
import type { SortieStripCell } from './SortieSetupController';
import { peekOrientation } from './OrientationManager';
import { stripCellMetrics } from './SortieRosterStripMetrics';
import { currentScreenCssScale } from './ReadableText';

const CELL_WIDTH = 120;
const CELL_HEIGHT = 156;
const CELL_GAP = 8;
const AVATAR_SIZE = 72;
const GRAY = new Color(110, 110, 110, 255);
const WHITE = new Color(255, 255, 255, 255);
/** 頭像列墊在白大理石上，名字用深色 */
const NAME_COLOR = new Color(44, 38, 34, 255);
const NEW_COLOR = new Color(229, 71, 47, 255);
/** 拖曳超過這個距離才算捲動，否則視為點擊 */
const TAP_SLOP = 8;
/** 按住超過這個時間（毫秒）開技能說明 */
const LONG_PRESS_MS = 350;
/** 頭像框粗細與外擴（女粉紅、男淺藍） */
const FRAME_WIDTH = 3;
const FRAME_PAD = 2;
/** 「？」鈕半徑 */
const ICON_R = 12;
/** 「奧／戰」字在手機上的最小 css px；圓底半徑跟著字放大 */
const BADGE_MIN_CSS = 14;
/** 由上往下：頭像、奧／戰列、姓名（相對格子中心） */
const AVATAR_Y = CELL_HEIGHT / 2 - AVATAR_SIZE / 2;
const BADGE_Y = -18;
const NAME_Y = -60;
/** 技能提示顏色（奧金、戰藍、？灰） */
const ICON_ULTIMATE = new Color(200, 140, 30, 255);
const ICON_TACTIC = new Color(50, 110, 190, 255);
const ICON_HELP = new Color(90, 90, 90, 255);

interface StripCellNode {
    root: Node;
    avatar: Sprite;
    /** 性別框（單一 Graphics，只在顏色改變時重畫，不為每格建圖） */
    frame: Graphics;
    /** 框目前的顏色鍵（r,g,b），相同就不重畫 */
    frameKey: string;
    name: Label;
    badge: Label;
    reason: Label;
    /** 技能提示圖示（奧／戰）與「？」鈕：單一 Graphics 畫圓，字用 Label */
    ultimateIcon: Node;
    tacticIcon: Node;
    helpIcon: Node;
    /** 目前綁的武將 id；頭像載入完成時用來檢查是否還是同一格（避免捲動後貼錯頭像） */
    boundId: string | null;
}

export class SortieRosterStrip {
    private _pool: StripCellNode[] = [];
    private _cells: SortieStripCell[] = [];
    private _scrollX = 0;
    private _dragStartX = 0;
    private _dragBaseScroll = 0;
    private _dragMoved = 0;
    private _holdTimer: ReturnType<typeof setTimeout> | null = null;
    /** 這次按壓已經開過說明，放開時不再當點擊 */
    private _held = false;

    constructor(
        private readonly _host: Node,
        private readonly _onTap: (cell: SortieStripCell) => void,
        /** 點頭像右上角「？」：開技能詳情（PROG-2-12588）；未給則不顯示「？」 */
        private readonly _onInfo?: (cell: SortieStripCell) => void,
    ) {
        this._host.on(Node.EventType.TOUCH_START, this._onTouchStart, this);
        this._host.on(Node.EventType.TOUCH_MOVE, this._onTouchMove, this);
        this._host.on(Node.EventType.TOUCH_END, this._onTouchEnd, this);
        this._host.on(Node.EventType.TOUCH_CANCEL, this._onTouchEnd, this);
    }

    /** 換整批資料（名冊或狀態改變時）；保留目前捲動位置並夾在合法範圍內 */
    setCells(cells: readonly SortieStripCell[]): void {
        this._cells = [...cells];
        this._scrollX = this._clamp(this._scrollX);
        this._layout();
    }

    /** 橫向捲動（dx 為觸控移動量，往右拖為負的捲動量） */
    scrollBy(dx: number): void {
        this._scrollX = this._clamp(this._scrollX - dx);
        this._layout();
    }

    /** 目前池中節點數（驗收用：不隨名冊人數增加） */
    get poolSize(): number {
        return this._pool.length;
    }

    get scrollX(): number {
        return this._scrollX;
    }

    /** 視窗關閉時釋放頭像引用，避免留著大圖（手機記憶體優先） */
    releaseAvatars(): void {
        this._cancelHold();
        for (const cell of this._pool) {
            cell.avatar.spriteFrame = null;
            cell.frame.clear();
            cell.frameKey = '';
            cell.boundId = null;
        }
    }

    private _viewportWidth(): number {
        return this._host.getComponent(UITransform)?.width ?? 0;
    }

    private _clamp(scroll: number): number {
        return clampStripScroll(scroll, this._cells.length, CELL_WIDTH, CELL_GAP, this._viewportWidth());
    }

    private _layout(): void {
        const viewW = this._viewportWidth();
        const win = computeStripWindow({
            total: this._cells.length,
            cellWidth: CELL_WIDTH,
            gap: CELL_GAP,
            viewportWidth: viewW,
            scrollX: this._scrollX,
        });
        while (this._pool.length < win.poolSize) this._pool.push(this._createCell());
        for (let i = 0; i < this._pool.length; i += 1) {
            const cell = this._pool[i];
            const index = win.first + i;
            if (i >= win.poolSize || index >= win.end) {
                cell.root.active = false;
                continue;
            }
            cell.root.active = true;
            const x = -viewW / 2 + index * (CELL_WIDTH + CELL_GAP) + CELL_WIDTH / 2 - this._scrollX;
            cell.root.setPosition(new Vec3(x, 0, 0));
            this._bind(cell, this._cells[index]);
        }
    }

    private _bind(cell: StripCellNode, data: SortieStripCell): void {
        cell.name.string = data.name;
        cell.badge.node.active = data.isNew;
        cell.badge.string = data.isNew ? 'NEW' : '';
        cell.badge.color = NEW_COLOR;
        cell.reason.node.active = !data.eligible;
        cell.reason.string = data.reasonText ?? '';
        cell.avatar.color = data.eligible ? WHITE : GRAY;
        cell.ultimateIcon.active = data.ultimateCount > 0;
        cell.tacticIcon.active = data.tacticCount > 0;
        cell.helpIcon.active = this._onInfo !== undefined && (data.ultimateCount > 0 || data.tacticCount > 0);
        if (cell.boundId === data.id) return;
        cell.boundId = data.id;
        cell.avatar.spriteFrame = null;
        const id = data.id;
        // 先畫預設（男）框，查到性別再換；性別查詢走快取的索引，不重複讀檔
        this._paintFrame(cell, undefined);
        void generalGenderOf(id).then((gender) => {
            if (cell.boundId === id) this._paintFrame(cell, gender);
        }).catch(() => undefined);
        void loadGeneralAvatar(id).then((frame) => {
            if (frame && cell.boundId === id) cell.avatar.spriteFrame = frame;
        });
    }

    private _paintFrame(cell: StripCellNode, gender: string | undefined): void {
        const rgb = stripFrameRgb(gender);
        const key = `${rgb.r},${rgb.g},${rgb.b}`;
        if (cell.frameKey === key) return;
        cell.frameKey = key;
        const half = AVATAR_SIZE / 2 + FRAME_PAD;
        const g = cell.frame;
        g.clear();
        g.strokeColor = new Color(rgb.r, rgb.g, rgb.b, 255);
        g.lineWidth = FRAME_WIDTH;
        g.rect(-half, -half, half * 2, half * 2);
        g.stroke();
    }

    private _createCell(): StripCellNode {
        const root = new Node('SortieStripCell');
        root.layer = this._host.layer;
        root.addComponent(UITransform).setContentSize(CELL_WIDTH, CELL_HEIGHT);
        root.parent = this._host;

        const avatarNode = new Node('Avatar');
        avatarNode.layer = root.layer;
        avatarNode.addComponent(UITransform).setContentSize(AVATAR_SIZE, AVATAR_SIZE);
        avatarNode.setPosition(new Vec3(0, AVATAR_Y, 0));
        avatarNode.parent = root;
        const avatar = avatarNode.addComponent(Sprite);
        avatar.sizeMode = Sprite.SizeMode.CUSTOM;

        const frameNode = new Node('Frame');
        frameNode.layer = root.layer;
        frameNode.addComponent(UITransform).setContentSize(AVATAR_SIZE + FRAME_PAD * 2, AVATAR_SIZE + FRAME_PAD * 2);
        frameNode.setPosition(avatarNode.position);
        frameNode.parent = root;
        const frame = frameNode.addComponent(Graphics);

        const fm = stripCellMetrics(peekOrientation());
        const name = this._label(root, 'Name', fm.name, 0, NAME_Y);
        name.color = NAME_COLOR;
        const badge = this._label(root, 'New', fm.badge, -CELL_WIDTH / 2 + 18, CELL_HEIGHT / 2 - 12);
        const reason = this._label(root, 'Reason', fm.reason, 0, AVATAR_Y - AVATAR_SIZE / 2 + fm.reason / 2 + 2);
        reason.overflow = Label.Overflow.SHRINK;
        name.overflow = Label.Overflow.SHRINK;

        const avatarY = avatarNode.position.y;
        const half = AVATAR_SIZE / 2;
        const badgeFont = Math.max(ICON_R + 4, Math.ceil(BADGE_MIN_CSS / currentScreenCssScale()));
        const badgeR = Math.min(Math.ceil(badgeFont / 2) + 4, CELL_WIDTH / 4);
        const ultimateIcon = this._icon(root, 'UltimateIcon', '奧', ICON_ULTIMATE, -badgeR - 2, BADGE_Y, badgeR, badgeFont);
        const tacticIcon = this._icon(root, 'TacticIcon', '戰', ICON_TACTIC, badgeR + 2, BADGE_Y, badgeR, badgeFont);
        const helpIcon = this._icon(root, 'HelpIcon', '？', ICON_HELP, half - ICON_R, avatarY + half - ICON_R);
        return { root, avatar, frame, frameKey: '', name, badge, reason, ultimateIcon, tacticIcon, helpIcon, boundId: null };
    }

    /** 小圓形圖示（Graphics 畫圓＋單字 Label），不載圖檔 */
    private _icon(parent: Node, name: string, glyph: string, color: Color, x: number, y: number, radius = ICON_R, fontSize = ICON_R + 4): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform).setContentSize(radius * 2, radius * 2);
        node.setPosition(new Vec3(x, y, 0));
        node.parent = parent;
        const g = node.addComponent(Graphics);
        g.fillColor = color;
        g.circle(0, 0, radius);
        g.fill();
        const textNode = new Node('Glyph');
        textNode.layer = parent.layer;
        textNode.addComponent(UITransform).setContentSize(radius * 2, radius * 2);
        textNode.parent = node;
        const label = textNode.addComponent(Label);
        label.fontSize = fontSize;
        label.lineHeight = fontSize + 2;
        label.string = glyph;
        label.color = WHITE;
        node.active = false;
        return node;
    }

    private _label(parent: Node, name: string, size: number, x: number, y: number): Label {
        const node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform).setContentSize(CELL_WIDTH, size + 8);
        node.setPosition(new Vec3(x, y, 0));
        node.parent = parent;
        const label = node.addComponent(Label);
        label.fontSize = size;
        label.lineHeight = size + 4;
        label.string = '';
        return label;
    }

    private _onTouchStart(event: EventTouch): void {
        this._dragStartX = event.getUILocation().x;
        this._dragBaseScroll = this._scrollX;
        this._dragMoved = 0;
        this._held = false;
        this._cancelHold();
        const cell = this._cellAt(event);
        if (!this._onInfo || !cell || (cell.ultimateCount === 0 && cell.tacticCount === 0)) return;
        this._holdTimer = setTimeout(() => {
            this._holdTimer = null;
            if (!this._host.isValid || !this._host.activeInHierarchy) return;
            this._held = true;
            this._onInfo?.(cell);
        }, LONG_PRESS_MS);
    }

    private _cancelHold(): void {
        if (this._holdTimer !== null) clearTimeout(this._holdTimer);
        this._holdTimer = null;
    }

    /** 觸點所在的資料格；沒有就 null */
    private _cellAt(event: EventTouch): SortieStripCell | null {
        const p = event.getUILocation();
        const local = this._host.getComponent(UITransform)?.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0), new Vec3());
        if (!local) return null;
        return this._cells[Math.floor((local.x + this._viewportWidth() / 2 + this._scrollX) / (CELL_WIDTH + CELL_GAP))] ?? null;
    }

    private _onTouchMove(event: EventTouch): void {
        const dx = event.getUILocation().x - this._dragStartX;
        this._dragMoved = Math.max(this._dragMoved, Math.abs(dx));
        if (this._dragMoved <= TAP_SLOP) return;
        this._cancelHold();
        this._scrollX = this._clamp(this._dragBaseScroll - dx);
        this._layout();
    }

    /** 觸點是否落在該格頭像右上角的「？」（放寬到 1.5 倍半徑，好點） */
    private _hitHelp(localX: number, localY: number, index: number): boolean {
        const cx = -this._viewportWidth() / 2 + index * (CELL_WIDTH + CELL_GAP) + CELL_WIDTH / 2 - this._scrollX;
        const avatarY = AVATAR_Y;
        const hx = cx + AVATAR_SIZE / 2 - ICON_R;
        const hy = avatarY + AVATAR_SIZE / 2 - ICON_R;
        const reach = ICON_R * 1.5;
        return Math.abs(localX - hx) <= reach && Math.abs(localY - hy) <= reach;
    }

    private _onTouchEnd(event: EventTouch): void {
        this._cancelHold();
        if (this._held || this._dragMoved > TAP_SLOP) return;
        // convertToNodeSpaceAR 第一參數是 Vec3 世界座標，不可傳兩個數字（否則 transformMat4 讀 x 失敗）
        const p = event.getUILocation();
        const local = this._host.getComponent(UITransform)?.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0), new Vec3());
        if (!local) return;
        const viewW = this._viewportWidth();
        const index = Math.floor((local.x + viewW / 2 + this._scrollX) / (CELL_WIDTH + CELL_GAP));
        const cell = this._cells[index];
        if (!cell) return;
        if (this._onInfo && (cell.ultimateCount > 0 || cell.tacticCount > 0) && this._hitHelp(local.x, local.y, index)) {
            this._onInfo(cell);
            return;
        }
        this._onTap(cell);
    }
}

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
import type { SortiePickStripCell } from './SortieSetupController';
import { peekOrientation } from './OrientationManager';
import { stripCellMetrics } from './SortieRosterStripMetrics';

const CELL_WIDTH = 188;
const CELL_HEIGHT = 290;
const CELL_GAP = 12;
const AVATAR_SIZE = 164;
const GRAY = new Color(110, 110, 110, 255);
const WHITE = new Color(255, 255, 255, 255);
/** 頭像列墊在白大理石上，名字用深色 */
const NAME_COLOR = new Color(44, 38, 34, 255);
const EFFECT_COLOR = new Color(24, 120, 70, 255);
const REASON_COLOR = new Color(120, 108, 92, 255);
const NEW_COLOR = new Color(229, 71, 47, 255);
const SELECTED_COLOR = new Color(44, 120, 230, 255);
/** 拖曳超過這個距離才算捲動，否則視為點擊 */
const TAP_SLOP = 12;
/** 按住超過這個時間（毫秒）開技能說明 */
const LONG_PRESS_MS = 350;
/** 頭像框粗細與外擴（女粉紅、男淺藍；目前人選寶藍加粗） */
const FRAME_WIDTH = 5;
const SELECTED_WIDTH = 10;
const FRAME_PAD = 2;
/** 由上往下：頭像、姓名、加成（相對格子中心）；三塊不重疊 */
const AVATAR_Y = CELL_HEIGHT / 2 - AVATAR_SIZE / 2 - 8;
const NAME_Y = -56;
const SUB_Y = -110;

interface StripCellNode {
    root: Node;
    avatar: Sprite;
    /** 性別框（單一 Graphics，只在顏色改變時重畫，不為每格建圖） */
    frame: Graphics;
    /** 框目前的顏色鍵（r,g,b），相同就不重畫 */
    frameKey: string;
    name: Label;
    badge: Label;
    sub: Label;
    /** 目前綁的武將 id；頭像載入完成時用來檢查是否還是同一格（避免捲動後貼錯頭像） */
    boundId: string | null;
    selected: boolean;
    gender: string | undefined;
}

export class SortieRosterStrip {
    private _pool: StripCellNode[] = [];
    private _cells: SortiePickStripCell[] = [];
    private _scrollX = 0;
    private _dragStartX = 0;
    private _dragBaseScroll = 0;
    private _dragMoved = 0;
    private _holdTimer: ReturnType<typeof setTimeout> | null = null;
    /** 這次按壓已經開過說明，放開時不再當點擊 */
    private _held = false;

    constructor(
        private readonly _host: Node,
        private readonly _onTap: (cell: SortiePickStripCell) => void,
        /** 長按頭像：開技能詳情（PROG-2-12588） */
        private readonly _onInfo?: (cell: SortiePickStripCell) => void,
    ) {
        this._host.on(Node.EventType.TOUCH_START, this._onTouchStart, this);
        this._host.on(Node.EventType.TOUCH_MOVE, this._onTouchMove, this);
        this._host.on(Node.EventType.TOUCH_END, this._onTouchEnd, this);
        this._host.on(Node.EventType.TOUCH_CANCEL, this._onTouchEnd, this);
    }

    /** 換整批資料（名冊或狀態改變時）；保留目前捲動位置並夾在合法範圍內 */
    setCells(cells: readonly SortiePickStripCell[]): void {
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

    private _bind(cell: StripCellNode, data: SortiePickStripCell): void {
        cell.name.string = data.name;
        cell.badge.node.active = data.isNew;
        cell.badge.string = data.isNew ? 'NEW' : '';
        cell.badge.color = NEW_COLOR;
        cell.sub.string = data.subText;
        cell.sub.color = data.pickable || data.selected ? EFFECT_COLOR : REASON_COLOR;
        cell.avatar.color = data.pickable || data.selected ? WHITE : GRAY;
        if (cell.selected !== data.selected) { cell.selected = data.selected; this._paintFrame(cell, cell.gender); }
        if (cell.boundId === data.id) return;
        cell.boundId = data.id;
        cell.avatar.spriteFrame = null;
        const id = data.id;
        // 先畫預設（男）框，查到性別再換；性別查詢走快取的索引，不重複讀檔
        cell.gender = undefined;
        this._paintFrame(cell, undefined);
        void generalGenderOf(id).then((gender) => {
            if (cell.boundId !== id) return;
            cell.gender = gender;
            this._paintFrame(cell, gender);
        }).catch(() => undefined);
        void loadGeneralAvatar(id).then((frame) => {
            if (frame && cell.boundId === id) cell.avatar.spriteFrame = frame;
        });
    }

    private _paintFrame(cell: StripCellNode, gender: string | undefined): void {
        const rgb = stripFrameRgb(gender);
        const key = cell.selected ? 'selected' : `${rgb.r},${rgb.g},${rgb.b}`;
        if (cell.frameKey === key) return;
        cell.frameKey = key;
        const half = AVATAR_SIZE / 2 + FRAME_PAD;
        const g = cell.frame;
        g.clear();
        g.strokeColor = cell.selected ? SELECTED_COLOR : new Color(rgb.r, rgb.g, rgb.b, 255);
        g.lineWidth = cell.selected ? SELECTED_WIDTH : FRAME_WIDTH;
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
        const badge = this._label(root, 'New', fm.badge, 0, AVATAR_Y + AVATAR_SIZE / 2 - 16);
        const sub = this._label(root, 'Sub', fm.reason, 0, SUB_Y);
        sub.overflow = Label.Overflow.SHRINK;
        name.overflow = Label.Overflow.SHRINK;

        return { root, avatar, frame, frameKey: '', name, badge, sub, boundId: null, selected: false, gender: undefined };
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
    private _cellAt(event: EventTouch): SortiePickStripCell | null {
        const p = event.getUILocation();
        const local = this._host.getComponent(UITransform)?.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0), new Vec3());
        if (!local || Math.abs(local.x) > this._viewportWidth() / 2) return null;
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

    private _onTouchEnd(event: EventTouch): void {
        this._cancelHold();
        if (this._held || this._dragMoved > TAP_SLOP) return;
        const cell = this._cellAt(event);
        if (!cell) return;
        this._onTap(cell);
    }
}

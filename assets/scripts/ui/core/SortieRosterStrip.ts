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

const CELL_WIDTH = 120;
const CELL_HEIGHT = 128;
const CELL_GAP = 8;
const AVATAR_SIZE = 72;
const GRAY = new Color(110, 110, 110, 255);
const WHITE = new Color(255, 255, 255, 255);
const NEW_COLOR = new Color(229, 71, 47, 255);
/** 拖曳超過這個距離才算捲動，否則視為點擊 */
const TAP_SLOP = 8;
/** 頭像框粗細與外擴（女粉紅、男淺藍） */
const FRAME_WIDTH = 3;
const FRAME_PAD = 2;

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

    constructor(
        private readonly _host: Node,
        private readonly _onTap: (cell: SortieStripCell) => void,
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
        avatarNode.setPosition(new Vec3(0, CELL_HEIGHT / 2 - AVATAR_SIZE / 2 - 4, 0));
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
        const name = this._label(root, 'Name', fm.name, 0, -CELL_HEIGHT / 2 + 40);
        const badge = this._label(root, 'New', fm.badge, -CELL_WIDTH / 2 + 18, CELL_HEIGHT / 2 - 12);
        const reason = this._label(root, 'Reason', fm.reason, 0, -CELL_HEIGHT / 2 + 14);
        reason.overflow = Label.Overflow.SHRINK;

        return { root, avatar, frame, frameKey: '', name, badge, reason, boundId: null };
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
    }

    private _onTouchMove(event: EventTouch): void {
        const dx = event.getUILocation().x - this._dragStartX;
        this._dragMoved = Math.max(this._dragMoved, Math.abs(dx));
        if (this._dragMoved <= TAP_SLOP) return;
        this._scrollX = this._clamp(this._dragBaseScroll - dx);
        this._layout();
    }

    private _onTouchEnd(event: EventTouch): void {
        if (this._dragMoved > TAP_SLOP) return;
        // convertToNodeSpaceAR 第一參數是 Vec3 世界座標，不可傳兩個數字（否則 transformMat4 讀 x 失敗）
        const p = event.getUILocation();
        const local = this._host.getComponent(UITransform)?.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0), new Vec3());
        if (!local) return;
        const viewW = this._viewportWidth();
        const index = Math.floor((local.x + viewW / 2 + this._scrollX) / (CELL_WIDTH + CELL_GAP));
        const cell = this._cells[index];
        if (cell) this._onTap(cell);
    }
}

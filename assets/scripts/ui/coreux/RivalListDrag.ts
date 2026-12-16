// @spec-source → 外交與征伐新畫面（PROG-2-12424）：諸侯頭像列要能捲動
/**
 * RivalListDrag — 頭像列的拖曳與滾輪，一次捲一整排。
 * 用捕捉階段聽事件，因為頭像本身是按鈕，會把觸控事件吃掉。
 *
 * Unity 對照：ScrollRect 的簡化版（逐排吸附、不裁切）。
 */
import { Node, UITransform, type EventMouse, type EventTouch, type Vec2 } from 'cc';
import { clampScroll, type RivalListArea } from './RivalBoard';

export class RivalListDrag {
    public scroll = 0;
    /** 這次觸控捲過頭像列，放手時不算點到頭像 */
    public dragged = false;
    private _from: number | null = null;
    private _area: { list: RivalListArea; scale: number } | null = null;

    constructor(private readonly _node: Node, private readonly _changed: () => void) {
        _node.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
            this.dragged = false;
            this._from = this._inside(e.getUILocation()) ? this.scroll : null;
        }, this, true);
        _node.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
            if (this._from === null || !this._area) return;
            const moved = (e.getUILocation().y - e.getUIStartLocation().y) / this._area.scale;
            if (this._to(this._from + moved / this._area.list.rowH)) this.dragged = true;
        }, this, true);
        _node.on(Node.EventType.MOUSE_WHEEL, (e: EventMouse) => {
            if (this._inside(e.getUILocation())) this._to(this.scroll - Math.sign(e.getScrollY()));
        }, this, true);
    }

    /** 每次重畫後更新範圍；沒有頭像列的頁面傳 null */
    public setArea(list: RivalListArea | null, scale: number): void {
        this._area = list && { list, scale };
        if (list) this.scroll = clampScroll(this.scroll, list);
        else this._from = null;
    }

    private _to(row: number): boolean {
        const next = this._area ? clampScroll(row, this._area.list) : this.scroll;
        if (next === this.scroll) return false;
        this.scroll = next;
        this._changed();
        return true;
    }

    private _inside(at: Vec2): boolean {
        if (!this._area) return false;
        const { list: { rect }, scale } = this._area;
        const x = at.x / scale;
        const y = (this._node.getComponent(UITransform)!.height - at.y) / scale;
        return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
    }
}

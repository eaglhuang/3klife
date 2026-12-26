/** UiRunningBar — 一條「進行中 N 件」，點開往上列出每一件；全用共用按鈕。 */
import { Node, UITransform, view } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { runningBarRects, type BarRect } from '../../shared/RunningBarLayout';
import { mountUiButton, type UiButtonHandle } from './UiButton';
import { uiNode, uiPx } from './UiKitNodes';

/** 橫拿時左側「祭／圖」圖示直排佔到 x=160（left 20＋寬 140），小條讓到它右邊；直拿在下方不重疊 */
export function clearOfSideIcons(r: BarRect, canvasW: number, canvasH: number): BarRect {
    const shift = canvasW > canvasH ? Math.max(0, 176 - r.x) : 0;
    return { x: r.x + shift, y: r.y, w: r.w - shift, h: r.h };
}

export interface RunningItem { id: string; name: string; seasonsLeft: number }

function t(key: string, fallback: string, ...args: (string | number)[]): string {
    const got = services().i18n?.t(key, ...args.map(String));
    return got && got !== key ? got : fallback.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));
}

export class UiRunningBar {
    public readonly node: Node;
    private _items: RunningItem[] = [];
    private _open = false;
    private _more = 0;
    private _bar: UiButtonHandle | null = null;
    private _rows: UiButtonHandle[] = [];

    constructor(private readonly _root: Node, private readonly _onTap: (id: string) => void) {
        // 大廳畫面跨場景保留：舊場景留下的同名小條回呼已失效，先摘掉
        for (const stale of _root.children.filter((child) => child.name === 'UiRunningBar')) {
            stale.removeFromParent();
            stale.destroy();
        }
        this.node = uiNode(_root, 'UiRunningBar');
    }

    /** more＝牆上沒置頂、只算件數的那些 */
    set(items: readonly RunningItem[], more = 0): void {
        this._items = [...items];
        this._more = more;
        if (this._items.length === 0) this._open = false;
        this._draw();
    }

    close(): void {
        if (!this._open) return;
        this._open = false;
        this._draw();
    }

    /** 某任務的那一列；清單收著時回小條本身，沒有這件回 null */
    nodeOf(id: string): Node | null {
        const i = this._items.findIndex((item) => item.id === id);
        if (i < 0 || !this.node.active) return null;
        return this._rows[i]?.node ?? this._bar?.node ?? null;
    }

    private _draw(): void {
        for (const row of this._rows) row.destroy();
        this._rows = [];
        this.node.active = this._items.length > 0;
        if (!this.node.active) return;
        const size = this._root.getComponent(UITransform) ?? view.getVisibleSize();
        const rects = runningBarRects(size.width, uiPx(1), this._open ? this._items.length : 0);
        const put = (handle: UiButtonHandle, raw: BarRect): void => {
            const r = clearOfSideIcons(raw, size.width, size.height);
            handle.place(r.x + r.w / 2 - size.width / 2, r.y + r.h / 2 - size.height / 2, r.w, r.h);
        };
        const label = { literal: `${t('ui.hallMission.pinned.bar', '進行中的任務 {0} 件', this._items.length + this._more)} ${this._open ? '▼' : '▲'}` };
        const barView = { id: 'hall.running' as const, role: 'secondary' as const, text: label };
        if (!this._bar) this._bar = mountUiButton(this.node, barView, () => { this._open = !this._open; this._draw(); });
        else this._bar.update(barView);
        put(this._bar, rects.bar);
        rects.items.forEach((r, i) => {
            const item = this._items[i];
            const text = `${item.name}　${t('ui.hallMission.pinned.label', '還有')}${t('ui.hallMission.pinned.seasons', ' {0} 季', item.seasonsLeft)}`;
            const row = mountUiButton(this.node, { id: `hall.running${i}` as `${string}.${string}`, role: 'tertiary', text: { literal: text } }, () => { this.close(); this._onTap(item.id); });
            put(row, r);
            this._rows.push(row);
        });
    }
}

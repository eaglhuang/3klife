// @spec-source → PROG-2-10479（天下勢力圖州色圖層，provisional）
/**
 * HallMapOwnerLayer — 大廳勢力圖的州色圖層（最小可見版）。
 *
 * 掛在地圖 content 節點上；內容以 1000×1000 參考座標繪製（州中心＋半透明勢力圓＋細線），
 * 再依 content 實際尺寸縮放子節點，所以視窗放大、聚焦移動時色點跟著地圖走。
 * 只用一張 Graphics、不新增貼圖，重用節點；收到新標記才重畫。
 *
 * 限制：沒有州的多邊形幾何，因此以州中心畫圓標示勢力，不是實際州界（PR 已註明）。
 *
 * Unity 對照：像 Gizmos 畫在 ScrollRect 的 content 底下，資料改了才重畫。
 */
import { _decorator, Color, Component, Graphics, Node, UITransform } from 'cc';
import type { HallMapOwnerMark } from '../../core/systems/HallMapOwnership';

const { ccclass } = _decorator;

const REF = 1000;
const MARK_RADIUS = 0.085;
const FILL_ALPHA = 110;
const LINE_ALPHA = 230;

function hexToColor(hex: string, alpha: number): Color {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(hex);
    if (!m) return new Color(255, 255, 255, alpha);
    const n = parseInt(m[1], 16);
    return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, alpha);
}

@ccclass('HallMapOwnerLayer')
export class HallMapOwnerLayer extends Component {
    private _paint: Node | null = null;
    private _graphics: Graphics | null = null;
    private _marks: readonly HallMapOwnerMark[] = [];
    private _lastW = -1;
    private _lastH = -1;

    protected onLoad(): void {
        const paint = new Node('hall-map-owner-paint');
        paint.layer = this.node.layer;
        paint.addComponent(UITransform).setContentSize(REF, REF);
        this.node.addChild(paint);
        this._paint = paint;
        this._graphics = paint.addComponent(Graphics);
    }

    /** 換一批標記並重畫；標記為空時清空。 */
    public render(marks: readonly HallMapOwnerMark[]): void {
        this._marks = marks.slice();
        this._draw();
    }

    protected lateUpdate(): void {
        const ui = this.node.getComponent(UITransform);
        if (!ui || !this._paint) return;
        if (ui.width === this._lastW && ui.height === this._lastH) return;
        this._lastW = ui.width;
        this._lastH = ui.height;
        this._paint.setScale(ui.width / REF, ui.height / REF, 1);
    }

    private _draw(): void {
        const g = this._graphics;
        if (!g) return;
        g.clear();
        const r = REF * MARK_RADIUS;
        for (const m of this._marks) {
            const x = (m.x - 0.5) * REF;
            const y = (0.5 - m.y) * REF;
            g.fillColor = hexToColor(m.color, FILL_ALPHA);
            g.strokeColor = hexToColor(m.color, LINE_ALPHA);
            g.lineWidth = 4;
            g.circle(x, y, r);
            g.fill();
            g.stroke();
        }
    }
}

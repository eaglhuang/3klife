// @spec-source → UI-2-0151（換季勢力圖聚焦）；季度演出效果（天下大勢）
/**
 * HallMapFxLayer — 勢力圖事件標記上的季度演出效果（非 Component，由 HallMapTurnPlayer 持有）。
 *
 * 畫在 ping 標記節點的本地座標上（原點＝事件州），不另建地圖層，所以跟著地圖一起移動縮放。
 * 線型效果（征戰、經商、外交、姻親）：有兩地端點（planner 算好的 line）就畫在兩地之間，征戰箭頭由攻方指向守方；
 * 沒有端點時退回舊的示意：從州的西側邊界進來，來源 (-70, 0) 到原點。
 * 圍城、天災等以事件州為中心的效果不受端點影響。
 *
 * 節點重用：一顆 Graphics 子節點，建立一次，之後只 clear 重畫。
 */
import { Color, Graphics, Node, Tween, tween } from 'cc';
import { WorldStageFx, worldStageHexRgb } from '../../core/systems/WorldStageKindStyle';

const SRC = { x: -70, y: 0 };
const DST = { x: 0, y: 0 };

/** 線型效果的兩端；沒有 planner 給的兩地端點時退回示意位置。 */
export interface HallMapFxEndpoints {
    from: { x: number; y: number };
    to: { x: number; y: number };
}

export class HallMapFxLayer {
    private _gfx: Graphics | null = null;
    private readonly _progress: { t: number } = { t: 0 };
    private _a = SRC;
    private _b = DST;

    constructor(private readonly _host: Node) {}

    /** 播一件效果；sec 為整段時長（與字幕停留一致）；line 為兩地端點（沒有就退回示意位置）。 */
    public play(fx: WorldStageFx, colorHex: string, sec: number, line?: HallMapFxEndpoints | null): void {
        const g = this._ensure();
        if (!g) return;
        this.stop();
        this._a = line ? line.from : SRC;
        this._b = line ? line.to : DST;
        const c = worldStageHexRgb(colorHex);
        const col = new Color(c.r, c.g, c.b, 230);
        tween(this._progress)
            .to(Math.max(0.1, sec), { t: 1 }, {
                easing: 'sineInOut',
                onUpdate: () => this._draw(fx, col, this._progress.t),
                onComplete: () => this._clear(),
            })
            .start();
    }

    /** 立即停止並清掉效果（跳過或全部略過時用）。 */
    public stop(): void {
        Tween.stopAllByTarget(this._progress);
        this._progress.t = 0;
        this._clear();
    }

    private _ensure(): Graphics | null {
        if (this._gfx) return this._gfx;
        const node = new Node('fx_gfx');
        this._host.addChild(node);
        this._gfx = node.addComponent(Graphics);
        return this._gfx;
    }

    private _clear(): void {
        this._gfx?.clear();
    }

    /** 箭頭尖端（三角形）畫在 to 端，沿 from→to 方向。 */
    private _arrowHead(g: Graphics, from: { x: number; y: number }, to: { x: number; y: number }): void {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const len = Math.hypot(dx, dy);
        if (len < 1) return;
        const ux = dx / len;
        const uy = dy / len;
        const size = 10;
        const bx = to.x - ux * size;
        const by = to.y - uy * size;
        g.moveTo(to.x, to.y);
        g.lineTo(bx - uy * size * 0.6, by + ux * size * 0.6);
        g.lineTo(bx + uy * size * 0.6, by - ux * size * 0.6);
        g.close();
        g.fill();
    }

    private _draw(fx: WorldStageFx, col: Color, t: number): void {
        const g = this._gfx;
        if (!g) return;
        g.clear();
        g.lineWidth = 3;
        g.strokeColor = col;
        g.fillColor = col;
        switch (fx) {
            case 'clash': {
                // 箭頭從攻方衝向守方；過半後守方處色塊擴散吞併，箭頭尖端畫在守方那一端
                const a = this._a;
                const b = this._b;
                const k = Math.min(1, t / 0.6);
                g.moveTo(a.x, a.y);
                g.lineTo(b.x, b.y);
                g.stroke();
                g.circle(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, 7);
                g.fill();
                this._arrowHead(g, a, b);
                if (t > 0.6) {
                    g.circle(b.x, b.y, 12 + 34 * ((t - 0.6) / 0.4));
                    g.stroke();
                }
                break;
            }
            case 'caravan': {
                // 金幣或車隊錯開，沿線移到目標
                const a = this._a;
                const b = this._b;
                for (let i = 0; i < 3; i++) {
                    const k = Math.max(0, Math.min(1, (t - i * 0.15) / 0.7));
                    g.circle(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k + (i - 1) * 8, 5);
                    g.fill();
                }
                break;
            }
            case 'link': {
                // 連線慢慢拉開，兩端圓點呼應
                const a = this._a;
                const b = this._b;
                g.moveTo(a.x, a.y);
                g.lineTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
                g.stroke();
                g.circle(a.x, a.y, 6);
                g.circle(b.x, b.y, 6);
                g.fill();
                break;
            }
            case 'redline': {
                const a = this._a;
                const b = this._b;
                g.moveTo(a.x, a.y);
                g.lineTo(b.x, b.y);
                g.stroke();
                g.circle(b.x, b.y, 20 + 6 * Math.sin(t * Math.PI * 2));
                g.stroke();
                break;
            }
            case 'shadow': {
                // 暗色虛線圍住目標
                for (let i = 0; i < 12; i += 2) {
                    const a0 = (i / 12) * Math.PI * 2;
                    const a1 = ((i + 1) / 12) * Math.PI * 2;
                    g.moveTo(DST.x + Math.cos(a0) * 40, DST.y + Math.sin(a0) * 40);
                    g.lineTo(DST.x + Math.cos(a1) * 40, DST.y + Math.sin(a1) * 40);
                }
                g.stroke();
                break;
            }
            case 'festival': {
                // 光點從目標向外散開
                for (let i = 0; i < 8; i++) {
                    const ang = (i / 8) * Math.PI * 2;
                    const r = 10 + 60 * t;
                    g.circle(DST.x + Math.cos(ang) * r, DST.y + Math.sin(ang) * r, 4);
                    g.fill();
                }
                break;
            }
            case 'quake': {
                // 地區閃爍，雨絲下落
                const blink = 0.5 + 0.5 * Math.sin(t * Math.PI * 6);
                g.fillColor = new Color(col.r, col.g, col.b, Math.round(120 * blink));
                g.circle(DST.x, DST.y, 38);
                g.fill();
                g.fillColor = col;
                for (let i = -2; i <= 2; i++) {
                    g.moveTo(DST.x + i * 14, DST.y - 10 + t * 20);
                    g.lineTo(DST.x + i * 14 - 4, DST.y - 26 + t * 20);
                }
                g.stroke();
                break;
            }
            case 'fire': {
                // 邊境火光：幾個圓閃動
                for (let i = 0; i < 3; i++) {
                    const flick = 0.6 + 0.4 * Math.sin(t * Math.PI * 8 + i * 2);
                    g.circle(DST.x + (i - 1) * 16, DST.y + 4 * flick, 10 * flick);
                    g.fill();
                }
                break;
            }
            case 'domestic': {
                g.circle(DST.x, DST.y, 12 + 30 * t);
                g.stroke();
                break;
            }
        }
    }
}

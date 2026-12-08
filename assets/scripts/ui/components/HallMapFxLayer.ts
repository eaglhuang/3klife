// @spec-source → UI-2-0151（換季勢力圖聚焦）；季度演出效果（天下大勢）
/**
 * HallMapFxLayer — 勢力圖事件標記上的季度演出效果（非 Component，由 HallMapTurnPlayer 持有）。
 *
 * 畫在 ping 標記節點的本地座標上（原點＝事件州），不另建地圖層，所以跟著地圖一起移動縮放。
 * 效果以「從州的西側邊界進來」示意：來源點固定在 (-70, 0)，目標是原點；真正的勢力根據地座標
 * 不在 ping 空間裡，之後若要兩地實線，需要 planner 把根據地座標一併給進來。
 *
 * 節點重用：一顆 Graphics 子節點，建立一次，之後只 clear 重畫。
 */
import { Color, Graphics, Node, Tween, tween } from 'cc';
import { WorldStageFx, worldStageHexRgb } from '../../core/systems/WorldStageKindStyle';

const SRC = { x: -70, y: 0 };
const DST = { x: 0, y: 0 };

export class HallMapFxLayer {
    private _gfx: Graphics | null = null;
    private readonly _progress: { t: number } = { t: 0 };

    constructor(private readonly _host: Node) {}

    /** 播一件效果；sec 為整段時長（與字幕停留一致）。 */
    public play(fx: WorldStageFx, colorHex: string, sec: number): void {
        const g = this._ensure();
        if (!g) return;
        this.stop();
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

    private _draw(fx: WorldStageFx, col: Color, t: number): void {
        const g = this._gfx;
        if (!g) return;
        g.clear();
        g.lineWidth = 3;
        g.strokeColor = col;
        g.fillColor = col;
        switch (fx) {
            case 'clash': {
                // 箭頭從來源衝向目標；過半後目標處色塊擴散吞併
                const k = Math.min(1, t / 0.6);
                g.moveTo(SRC.x, SRC.y);
                g.lineTo(DST.x, DST.y);
                g.stroke();
                g.circle(SRC.x + (DST.x - SRC.x) * k, SRC.y, 7);
                g.fill();
                if (t > 0.6) {
                    g.circle(DST.x, DST.y, 12 + 34 * ((t - 0.6) / 0.4));
                    g.stroke();
                }
                break;
            }
            case 'caravan': {
                // 金幣或車隊錯開，沿線移到目標
                for (let i = 0; i < 3; i++) {
                    const k = Math.max(0, Math.min(1, (t - i * 0.15) / 0.7));
                    g.circle(SRC.x + (DST.x - SRC.x) * k, SRC.y + (i - 1) * 8, 5);
                    g.fill();
                }
                break;
            }
            case 'link': {
                // 連線慢慢拉開，兩端圓點呼應
                g.moveTo(SRC.x, SRC.y);
                g.lineTo(SRC.x + (DST.x - SRC.x) * t, SRC.y);
                g.stroke();
                g.circle(SRC.x, SRC.y, 6);
                g.circle(DST.x, DST.y, 6);
                g.fill();
                break;
            }
            case 'redline': {
                g.moveTo(SRC.x, SRC.y);
                g.lineTo(DST.x, DST.y);
                g.stroke();
                g.circle(DST.x, DST.y, 20 + 6 * Math.sin(t * Math.PI * 2));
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

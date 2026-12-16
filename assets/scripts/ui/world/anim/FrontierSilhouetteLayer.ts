/**
 * FrontierSilhouetteLayer — 邊疆部族的地圖邊緣剪影（總 PM 裁決：方案 A）。
 *
 * 六族（匈奴、羌、烏桓、鮮卑、南蠻、山越）各一組固定節點：營寨帳篷剪影＋首領小人剪影，
 * 放在地圖邊緣，座標讀 world-geo.v1.json 的 frontier 段（homeLon／homeLat、offMapEdge）。
 * 節點在 setFrontier 時一次建好（最多 6 組），之後只重畫不新建；入侵／劫掠／朝貢用 buildFrontierJob 產生
 * FrontierPlayback 的 AnimJob，小隊伍從剪影走向邊州城。無美術時全用 Graphics 占位。
 */
import { Color, Graphics, Node, UIOpacity } from 'cc';
import {
    DEFAULT_SWAY_PARAMS, pulseFactor, stepToward, swayOffset, type FrontierSwayParams, type TribeSwayPlan,
} from '../../../core/world/FrontierSway';
import { edgePoint, tribeColorHex, type FrontierDef } from './FrontierGeometry';
import type { MapPt } from './WorldMapContracts';

export { buildFrontierJob, edgePoint, parseFrontier, tribeColorHex, type FrontierDef } from './FrontierGeometry';

export class FrontierSilhouetteLayer {
    private readonly _host: Node;
    private readonly _items: {
        def: FrontierDef; node: Node; at: MapPt; plan: TribeSwayPlan | null; p: number; arrivedSec: number; alpha: number;
        /** 被擊退的退走進度 0..1 */
        r: number;
        /** 涉事／被擊退標記（獨立節點，不隨剪影變淡）；掛 Graphics，狀態變了才重畫 */
        mark: Node | null; markKind: 'none' | 'alert' | 'retreat';
    }[] = [];
    private _swayParams: FrontierSwayParams = DEFAULT_SWAY_PARAMS;
    private _clock = 0;
    private _mapW = 1280;
    private _mapH = 960;

    constructor(host: Node) {
        this._host = host;
    }

    public setMapSize(w: number, h: number): void {
        this._mapW = w;
        this._mapH = h;
        this._place();
    }

    /** 設定部族列表（重複呼叫會重用既有節點，不新建）。 */
    public setFrontier(defs: readonly FrontierDef[], project: (lon: number, lat: number) => MapPt): void {
        for (let i = 0; i < defs.length; i++) {
            const def = defs[i];
            const at = edgePoint(project(def.homeLon, def.homeLat), def.offMapEdge);
            let it = this._items[i];
            if (!it) {
                const node = new Node(`world_frontier_${def.tribeId}`);
                node.layer = this._host.layer;
                node.addComponent(Graphics);
                this._host.addChild(node);
                it = { def, node, at, plan: null, p: 0, arrivedSec: -1, alpha: 1, r: 0, mark: null, markKind: 'none' };
                this._items.push(it);
            } else {
                it.def = def;
                it.at = at;
            }
            this._draw(it.node, def);
        }
        for (let i = defs.length; i < this._items.length; i++) {
            this._items[i].node.active = false;
            if (this._items[i].mark) (this._items[i].mark as Node).active = false;
        }
        this._place();
    }

    public setSwayParams(p: FrontierSwayParams): void {
        this._swayParams = p;
    }

    /**
     * 套用本季計畫（FrontierSway.planFrontierSway 的輸出）：之後由 tick 逐幀移動／變淡／晃動。
     * 只改節點位置與透明度，不新建節點；原點 at 不被改寫，永遠可回原位。
     */
    public applySway(plans: readonly TribeSwayPlan[]): void {
        for (const it of this._items) {
            const plan = plans.find((x) => x.tribeId === it.def.tribeId) ?? null;
            if (plan && it.plan && plan.state === it.plan.state && plan.target && it.plan.target
                && plan.target.x === it.plan.target.x && plan.target.y === it.plan.target.y) continue;
            it.plan = plan;
            it.arrivedSec = -1;
        }
    }

    /** 每幀（面板開著才呼叫）：往目標走、到位後亮一下、被攻變淡、沒事輕微晃動。 */
    public tick(dtSec: number): void {
        this._clock += dtSec;
        const sp = this._swayParams;
        this._items.forEach((it, index) => {
            if (!it.node.active) return;
            const plan = it.plan;
            const goal = plan && plan.state === 'involved' && plan.target ? 1 : 0;
            const sec = goal === 1 ? sp.approachSec : sp.returnSec;
            const prev = it.p;
            it.p = stepToward(it.p, goal, dtSec, sec);
            if (goal === 1 && prev < 1 && it.p >= 1) it.arrivedSec = this._clock;
            const raw = { x: (it.at.x - 0.5) * this._mapW, y: (0.5 - it.at.y) * this._mapH };
            // 貼邊部族整體往內縮 edgeInsetPx，讓退走位移留在地圖框內看得到
            const rawLen = Math.hypot(raw.x, raw.y) || 1;
            const inset = Math.min(sp.edgeInsetPx, rawLen * 0.5);
            const base = { x: raw.x - (raw.x / rawLen) * inset, y: raw.y - (raw.y / rawLen) * inset };
            let x = base.x;
            let y = base.y;
            if (plan && plan.target && it.p > 0) {
                const tx = (plan.target.x - 0.5) * this._mapW;
                const ty = (0.5 - plan.target.y) * this._mapH;
                x += (tx - base.x) * it.p;
                y += (ty - base.y) * it.p;
            }
            // 被擊退：向地圖外（離中心的方向）退走 retreatPx，回到無事時退回原位
            const repelled = plan && plan.state === 'repelled';
            it.r = stepToward(it.r, repelled ? 1 : 0, dtSec, repelled ? sp.retreatSec : sp.returnSec * 0.6);
            const dirX = raw.x / rawLen;
            const dirY = raw.y / rawLen;
            if (it.r > 0) {
                x += dirX * sp.retreatPx * it.r;
                y += dirY * sp.retreatPx * it.r;
            }
            if (it.p === 0 && it.r === 0) {
                const o = swayOffset(index, this._clock, sp);
                x += o.x;
                y += o.y;
            }
            it.node.setPosition(x, y, 0);
            it.node.setScale(sp.iconScale, sp.iconScale, 1);
            this._updateMark(it, x, y, dirX, dirY, sp.iconScale, sp.markScale);
            const wantAlpha = plan ? plan.alpha : 1;
            it.alpha = stepToward(it.alpha, wantAlpha, dtSec, 0.6);
            const pulse = it.arrivedSec >= 0 ? pulseFactor(this._clock - it.arrivedSec, sp) : 1;
            const op = it.node.getComponent(UIOpacity) ?? it.node.addComponent(UIOpacity);
            op.opacity = Math.round(255 * Math.min(1, it.alpha * pulse));
        });
    }

    /** 某部族的剪影位置（0..1）；沒有回 null。 */
    public silhouetteOf(tribeId: string): MapPt | null {
        const it = this._items.find((x) => x.def.tribeId === tribeId && x.node.active);
        return it ? it.at : null;
    }

    public setVisible(on: boolean): void {
        for (const it of this._items) it.node.active = on;
    }

    /** 目前啟用的部族 id 列表。 */
    public tribeIds(): string[] {
        return this._items.filter((x) => x.node.active).map((x) => x.def.tribeId);
    }

    public get count(): number {
        return this._items.filter((x) => x.node.active).length;
    }

    /** 涉事＝紅色警示旗＋塵土；被擊退＝灰色箭頭指向退走方向；無事＝沒有標記。 */
    private _updateMark(it: { def: FrontierDef; node: Node; p: number; r: number; plan: TribeSwayPlan | null; mark: Node | null; markKind: 'none' | 'alert' | 'retreat' },
        x: number, y: number, dirX: number, dirY: number, iconScale: number, markScale: number): void {
        const want: 'none' | 'alert' | 'retreat' = it.plan && it.plan.state === 'involved' && it.p > 0.6 ? 'alert'
            : it.plan && it.plan.state === 'repelled' && it.r > 0.3 ? 'retreat' : 'none';
        if (want === 'none') {
            if (it.mark) it.mark.active = false;
            it.markKind = 'none';
            return;
        }
        if (!it.mark) {
            const m = new Node(`world_frontier_mark_${it.def.tribeId}`);
            m.layer = this._host.layer;
            m.addComponent(Graphics);
            this._host.addChild(m);
            it.mark = m;
        }
        const m = it.mark;
        m.active = true;
        if (it.markKind !== want) {
            it.markKind = want;
            this._drawMark(m, want);
        }
        const k = markScale * (want === 'alert' ? 1 + 0.12 * Math.sin(this._clock * 6) : 1);
        m.setScale(k, k, 1);
        if (want === 'alert') {
            m.setRotationFromEuler(0, 0, 0);
            m.setPosition(x, y + 22 * iconScale, 0);
        } else {
            const deg = (Math.atan2(dirY, dirX) * 180) / Math.PI - 90;
            m.setRotationFromEuler(0, 0, deg);
            m.setPosition(x + dirX * 26 * iconScale, y + dirY * 26 * iconScale, 0);
        }
    }

    private _drawMark(n: Node, kind: 'alert' | 'retreat'): void {
        const g = n.getComponent(Graphics);
        if (!g) return;
        g.clear();
        if (kind === 'alert') {
            // 紅色警示旗（旗桿＋三角旗）與兩團塵土
            g.strokeColor = new Color(60, 30, 20, 255);
            g.lineWidth = 2;
            g.moveTo(0, 0);
            g.lineTo(0, 22);
            g.stroke();
            g.fillColor = new Color(220, 40, 30, 255);
            g.moveTo(0, 22);
            g.lineTo(16, 17);
            g.lineTo(0, 12);
            g.close();
            g.fill();
            g.fillColor = new Color(196, 166, 120, 170);
            g.circle(-14, -18, 5);
            g.fill();
            g.circle(-6, -22, 4);
            g.fill();
            g.circle(14, -20, 4);
            g.fill();
        } else {
            // 灰色退走箭頭（預設朝上，由節點旋轉指向退走方向）
            g.fillColor = new Color(120, 120, 126, 235);
            g.rect(-2.5, -8, 5, 12);
            g.fill();
            g.moveTo(-8, 4);
            g.lineTo(0, 14);
            g.lineTo(8, 4);
            g.close();
            g.fill();
        }
    }

    private _place(): void {
        for (const it of this._items) it.node.setPosition((it.at.x - 0.5) * this._mapW, (0.5 - it.at.y) * this._mapH, 0);
    }

    private _draw(n: Node, def: FrontierDef): void {
        n.active = true;
        const g = n.getComponent(Graphics);
        if (!g) return;
        const m = /^#?([0-9a-fA-F]{6})$/.exec(tribeColorHex(def.tribeId));
        const v = m ? parseInt(m[1], 16) : 0x6b5a48;
        const color = new Color((v >> 16) & 255, (v >> 8) & 255, v & 255, 200);
        g.clear();
        // 營寨：兩頂帳篷剪影
        g.fillColor = color;
        for (const dx of [-14, 12]) {
            g.moveTo(dx - 12, -8);
            g.lineTo(dx, 12);
            g.lineTo(dx + 12, -8);
            g.close();
            g.fill();
        }
        // 首領：高一點的人形剪影，頭上一根旗
        g.fillColor = new Color(30, 22, 18, 220);
        g.rect(-3, -8, 6, 16);
        g.fill();
        g.circle(0, 12, 4);
        g.fill();
        g.strokeColor = new Color(30, 22, 18, 220);
        g.lineWidth = 1.5;
        g.moveTo(0, 16);
        g.lineTo(0, 30);
        g.stroke();
        g.fillColor = color;
        g.moveTo(0, 30);
        g.lineTo(9, 26);
        g.lineTo(0, 22);
        g.close();
        g.fill();
    }
}

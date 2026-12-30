/**
 * FrontierSilhouetteLayer — 邊疆部族的地圖邊緣剪影（總 PM 裁決：方案 A）。
 *
 * 六族（匈奴、羌、烏桓、鮮卑、南蠻、山越）各一組固定節點：營寨帳篷剪影＋首領小人剪影，
 * 放在地圖邊緣，座標讀 world-geo.v1.json 的 frontier 段（homeLon／homeLat、offMapEdge）。
 * 節點在 setFrontier 時一次建好（最多 6 組），之後只重畫不新建；入侵／劫掠／朝貢用 buildFrontierJob 產生
 * FrontierPlayback 的 AnimJob，小隊伍從剪影走向邊州城。無美術時全用 Graphics 占位。
 */
import { Color, Graphics, Label, LabelOutline, Node, UIOpacity } from 'cc';
import {
    DEFAULT_SWAY_PARAMS, pulseFactor, stepToward, swayOffset, type FrontierSwayParams, type TribeSwayPlan,
} from '../../../core/world/FrontierSway';
import { edgePoint, tribeColorHex, type FrontierDef } from './FrontierGeometry';
import type { MapPt } from './WorldMapContracts';

export { buildFrontierJob, edgePoint, parseFrontier, tribeColorHex, type FrontierDef } from './FrontierGeometry';

export class FrontierSilhouetteLayer {
    private readonly _host: Node;
    private _arrowsHidden = false;
    private _cityName: (cityId: string) => string = () => '';
    private readonly _items: {
        def: FrontierDef; node: Node; at: MapPt; plan: TribeSwayPlan | null; p: number; arrivedSec: number; alpha: number;
        /** 被擊退的退走進度 0..1 */
        r: number;
        /** 涉事／被擊退標記（獨立節點，不隨剪影變淡）；掛 Graphics，狀態變了才重畫 */
        mark: Node | null; markKind: 'none' | 'alert' | 'retreat';
        /** 部族名字（獨立節點，隨剪影移動，不隨剪影變淡到看不見） */
        name: Node | null;
        /** 來犯箭頭（淡淡指向被打的城）；arrowKey 沒變就不重畫 */
        arrow: Node | null; arrowKey: string; ends: Node[];
    }[] = [];
    private _nameOf: ((tribeId: string) => string) | null = null;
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
                it = { def, node, at, plan: null, p: 0, arrivedSec: -1, alpha: 1, r: 0, mark: null, markKind: 'none', name: null, arrow: null, arrowKey: '', ends: [] };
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
            if (this._items[i].name) (this._items[i].name as Node).active = false;
            if (this._items[i].arrow) (this._items[i].arrow as Node).active = false;
            for (const e of this._items[i].ends) e.active = false;
        }
        this._place();
    }

    /** 部族顯示名稱（面板用 tr('world.frontier.<id>') 提供；沒設就顯示 id）。 */
    public setNameResolver(fn: (tribeId: string) => string): void {
        this._nameOf = fn;
        for (const it of this._items) if (it.name) it.name.getComponent(Label)!.string = fn(it.def.tribeId);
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
            const off = sp.tribeOffsets[it.def.tribeId];
            const raw = { x: (it.at.x + (off ? off.dx : 0) - 0.5) * this._mapW, y: (0.5 - (it.at.y + (off ? off.dy : 0))) * this._mapH };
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
            this._updateName(it, x, y, raw.y > 0, sp);
            this._updateArrow(it, sp);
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
            // 旗子放在帳篷側邊而不是正上方：上緣部族的旗才不會被地圖框切掉
            m.setPosition(x + 26 * iconScale, y + 6 * iconScale, 0);
        } else {
            const deg = (Math.atan2(dirY, dirX) * 180) / Math.PI - 90;
            m.setRotationFromEuler(0, 0, deg);
            m.setPosition(x + dirX * 26 * iconScale, y + dirY * 26 * iconScale, 0);
        }
    }

    /** 名字：字級比照城名；放在剪影靠地圖內側的一邊（上緣部族放下方、下緣放上方），白邊黑字手機看得到。 */
    private _updateName(it: { def: FrontierDef; node: Node; alpha: number; name: Node | null }, x: number, y: number, topHalf: boolean, sp: FrontierSwayParams): void {
        if (!it.name) {
            const n = new Node(`world_frontier_name_${it.def.tribeId}`);
            n.layer = this._host.layer;
            const l = n.addComponent(Label);
            l.fontSize = sp.nameFontPx;
            l.lineHeight = sp.nameFontPx + 2;
            l.color = new Color(42, 31, 20, 255);
            l.string = this._nameOf ? this._nameOf(it.def.tribeId) : it.def.tribeId;
            const ol = n.addComponent(LabelOutline);
            ol.color = new Color(250, 244, 226, 255);
            ol.width = 2;
            this._host.addChild(n);
            it.name = n;
        }
        const n = it.name;
        n.active = true;
        const l = n.getComponent(Label)!;
        if (l.fontSize !== sp.nameFontPx) {
            l.fontSize = sp.nameFontPx;
            l.lineHeight = sp.nameFontPx + 2;
        }
        n.setPosition(x, topHalf ? y - 24 * sp.iconScale : y + 40 * sp.iconScale, 0);
        const op = n.getComponent(UIOpacity) ?? n.addComponent(UIOpacity);
        op.opacity = Math.round(255 * Math.max(0.65, Math.min(1, it.alpha)));
    }

    /** 換城名查詢（箭頭兩端標名用）。 */
    public setCityNameResolver(fn: (cityId: string) => string): void {
        this._cityName = fn;
    }

    /** 季末演出中由演出自己畫箭頭，這裡先收起來。 */
    public setArrowsHidden(on: boolean): void {
        this._arrowsHidden = on;
    }

    /** 來犯：從部族寨城到被打的城畫箭頭，兩端標城名（涉事才有；到位前隨進度淡入）。 */
    private _updateArrow(it: { def: FrontierDef; at: MapPt; plan: TribeSwayPlan | null; p: number; arrow: Node | null; arrowKey: string; ends: Node[] },
        sp: FrontierSwayParams): void {
        const plan = it.plan;
        const on = !this._arrowsHidden && !!plan && plan.state === 'involved' && !!plan.target;
        if (!on) {
            if (it.arrow) it.arrow.active = false;
            for (const e of it.ends) e.active = false;
            it.arrowKey = '';
            return;
        }
        if (!it.arrow) {
            const a = new Node(`world_frontier_arrow_${it.def.tribeId}`);
            a.layer = this._host.layer;
            a.addComponent(Graphics);
            this._host.addChild(a);
            it.arrow = a;
        }
        const a = it.arrow;
        a.active = true;
        const t = (plan!.cityPoint ?? plan!.target) as MapPt;
        const tx = (t.x - 0.5) * this._mapW;
        const ty = (0.5 - t.y) * this._mapH;
        const sx = (it.at.x - 0.5) * this._mapW;
        const sy = (0.5 - it.at.y) * this._mapH;
        const key = `${Math.round(sx)},${Math.round(sy)}>${Math.round(tx)},${Math.round(ty)}`;
        if (key !== it.arrowKey) {
            it.arrowKey = key;
            this._drawArrow(a, sx, sy, tx, ty, it.def.tribeId);
        }
        const names = [this._cityName(it.def.homeCityId), plan!.recent ? this._cityName(plan!.recent.cityId) : ''];
        names.forEach((text, i) => {
            let n = it.ends[i];
            if (!n) {
                n = new Node(`world_frontier_end_${it.def.tribeId}_${i}`);
                n.layer = this._host.layer;
                const l = n.addComponent(Label);
                l.color = new Color(150, 24, 16, 255);
                l.enableOutline = true;
                l.outlineColor = new Color(255, 240, 210, 255);
                l.outlineWidth = 2;
                this._host.addChild(n);
                it.ends[i] = n;
            }
            n.active = !!text;
            const l = n.getComponent(Label)!;
            if (l.string !== text) l.string = text;
            if (l.fontSize !== sp.nameFontPx) {
                l.fontSize = sp.nameFontPx;
                l.lineHeight = sp.nameFontPx + 2;
            }
            n.setPosition(i === 0 ? sx : tx, (i === 0 ? sy : ty) - sp.nameFontPx, 0);
        });
        const op = a.getComponent(UIOpacity) ?? a.addComponent(UIOpacity);
        op.opacity = Math.round(255 * sp.arrowAlpha * Math.min(1, it.p * 1.5));
    }

    private _drawArrow(n: Node, x0: number, y0: number, x1: number, y1: number, tribeId: string): void {
        const g = n.getComponent(Graphics);
        if (!g) return;
        g.clear();
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.hypot(dx, dy);
        if (len < 20) return;
        const ux = dx / len;
        const uy = dy / len;
        // 起點就是部族寨城、終點就是被打的城
        const sx = x0;
        const sy = y0;
        const ex = x1;
        const ey = y1;
        // 與來犯紅旗同系的紅色（部族色偏青會像河）
        void tribeId;
        const c = new Color(200, 38, 28, 255);
        g.strokeColor = c;
        g.fillColor = c;
        g.lineWidth = 5;
        g.moveTo(sx, sy);
        g.lineTo(ex, ey);
        g.stroke();
        g.moveTo(ex, ey);
        g.lineTo(ex - ux * 28 - uy * 14, ey - uy * 28 + ux * 14);
        g.lineTo(ex - ux * 28 + uy * 14, ey - uy * 28 - ux * 14);
        g.close();
        g.fill();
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

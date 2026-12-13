/**
 * FrontierSilhouetteLayer — 邊疆部族的地圖邊緣剪影（總 PM 裁決：方案 A）。
 *
 * 六族（匈奴、羌、烏桓、鮮卑、南蠻、山越）各一組固定節點：營寨帳篷剪影＋首領小人剪影，
 * 放在地圖邊緣，座標讀 world-geo.v1.json 的 frontier 段（homeLon／homeLat、offMapEdge）。
 * 節點在 setFrontier 時一次建好（最多 6 組），之後只重畫不新建；入侵／劫掠／朝貢用 buildFrontierJob 產生
 * FrontierPlayback 的 AnimJob，小隊伍從剪影走向邊州城。無美術時全用 Graphics 占位。
 */
import { Color, Graphics, Node } from 'cc';
import { edgePoint, tribeColorHex, type FrontierDef } from './FrontierGeometry';
import type { MapPt } from './WorldMapContracts';

export { buildFrontierJob, edgePoint, parseFrontier, tribeColorHex, type FrontierDef } from './FrontierGeometry';

export class FrontierSilhouetteLayer {
    private readonly _host: Node;
    private readonly _items: { def: FrontierDef; node: Node; at: MapPt }[] = [];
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
                it = { def, node, at };
                this._items.push(it);
            } else {
                it.def = def;
                it.at = at;
            }
            this._draw(it.node, def);
        }
        for (let i = defs.length; i < this._items.length; i++) this._items[i].node.active = false;
        this._place();
    }

    /** 某部族的剪影位置（0..1）；沒有回 null。 */
    public silhouetteOf(tribeId: string): MapPt | null {
        const it = this._items.find((x) => x.def.tribeId === tribeId && x.node.active);
        return it ? it.at : null;
    }

    public setVisible(on: boolean): void {
        for (const it of this._items) it.node.active = on;
    }

    public get count(): number {
        return this._items.filter((x) => x.node.active).length;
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

/**
 * WorldMapCityLayer — 天下大地圖的城標與持有者旗。
 *
 * - 城標一張 Graphics 一次畫完（依 tier 分大小與形狀），持有者旗也在同一張畫。
 * - 名字只給名城／大城／首府（famous、mid）；縮小時只留名城，放大才顯示中城（見 setDetail）。
 * - 名字 Label 節點池化：第一次建立，之後重用（setGeo 重建時不新增超過需要的數量）。
 * - 點擊判定：nearestCity 以地圖內容座標找最近的城（中心原點，y 向上，同 WorldMapAnimLayer）。
 *
 * 持有者色來自 owners（城 id → 色＋名稱）。旗色由呼叫端決定（勢力色），這層不查勢力資料。
 */
import { Color, Graphics, Label, Node } from 'cc';
import type { CityTier, WorldCity, WorldGeo } from './anim/WorldMapContracts';
import { tr } from './anim/WorldMapI18n';

export interface CityOwnerMark {
    readonly colorHex: string;
    readonly name?: string;
}

export interface CityPoint {
    readonly city: WorldCity;
    readonly x: number;
    readonly y: number;
}

const TIER_R: Record<CityTier, number> = { famous: 7, mid: 5, small: 3.6, pass: 3.2, port: 4 };
/** 名字顯示所需的最小縮放（zoom）；沒列出的 tier 不顯名字。 */
const LABEL_MIN_ZOOM: Partial<Record<CityTier, number>> = { famous: 0, mid: 1.6 };
const STONE = new Color(232, 220, 192, 255);
const INK = new Color(42, 31, 20, 255);
const LABEL_INK = new Color(60, 42, 26, 255);

function hexColor(hex: string, alpha = 255): Color {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(hex);
    if (!m) return new Color(255, 255, 255, alpha);
    const n = parseInt(m[1], 16);
    return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, alpha);
}

export class WorldMapCityLayer {
    private readonly _host: Node;
    private readonly _marks: Node;
    private readonly _gfx: Graphics;
    private _points: CityPoint[] = [];
    private _labels: { node: Node; label: Label; tier: CityTier; city: WorldCity }[] = [];
    private _owners: ReadonlyMap<string, CityOwnerMark> = new Map();
    private _geo: WorldGeo | null = null;
    private _mapW = 1280;
    private _mapH = 960;

    constructor(host: Node) {
        this._host = host;
        this._marks = new Node('world_city_marks');
        this._marks.layer = host.layer;
        this._gfx = this._marks.addComponent(Graphics);
        host.addChild(this._marks);
    }

    /** 設定地圖尺寸並重畫（0..1 座標換算用）。 */
    public setMapSize(w: number, h: number): void {
        this._mapW = w;
        this._mapH = h;
        this._rebuild();
    }

    /** 換一份地理資料（null 時清空）。 */
    public setGeo(geo: WorldGeo | null): void {
        this._geo = geo;
        this._points = [];
        if (geo) {
            for (const city of geo.cities) {
                const p = geo.cityPoint(city.id);
                if (!p) continue;
                this._points.push({
                    city,
                    x: (p.x - 0.5) * this._mapW,
                    y: (0.5 - p.y) * this._mapH,
                });
            }
        }
        this._buildLabels();
        this._rebuild();
    }

    /** 換持有者（城 id → 旗色）；只重畫，不重建名字。 */
    public setOwners(owners: ReadonlyMap<string, CityOwnerMark>): void {
        this._owners = owners;
        this._rebuild();
    }

    /** 依縮放決定名字顯示：縮小只留名城，放大才有中城。 */
    public setDetail(zoom: number): void {
        for (const l of this._labels) {
            const minZoom = LABEL_MIN_ZOOM[l.tier];
            l.node.active = minZoom !== undefined && zoom >= minZoom;
        }
    }

    /** 找離 (x, y) 最近、且在 maxDist 內的城；沒有回 null。 */
    public nearestCity(x: number, y: number, maxDist: number): WorldCity | null {
        let best: WorldCity | null = null;
        let bestD = maxDist;
        for (const p of this._points) {
            const d = Math.hypot(p.x - x, p.y - y);
            if (d <= bestD) {
                bestD = d;
                best = p.city;
            }
        }
        return best;
    }

    /** 城在地圖內容座標中的位置（找不到回 null）。 */
    public positionOf(cityId: string): { x: number; y: number } | null {
        const p = this._points.find((q) => q.city.id === cityId);
        return p ? { x: p.x, y: p.y } : null;
    }

    public get geo(): WorldGeo | null {
        return this._geo;
    }

    /** 建立或重用名字節點：只給 famous／mid 城。 */
    private _buildLabels(): void {
        const named = this._points.filter((p) => LABEL_MIN_ZOOM[p.city.tier] !== undefined);
        for (let i = 0; i < named.length; i++) {
            const p = named[i];
            let slot = this._labels[i];
            if (!slot) {
                const node = new Node(`world_city_label_${i}`);
                node.layer = this._host.layer;
                const label = node.addComponent(Label);
                label.fontSize = 13;
                label.lineHeight = 15;
                label.color = LABEL_INK;
                this._host.addChild(node);
                slot = { node, label, tier: p.city.tier, city: p.city };
                this._labels.push(slot);
            }
            slot.tier = p.city.tier;
            slot.city = p.city;
            slot.label.string = tr(p.city.nameKey, p.city.id);
            slot.node.setPosition(p.x, p.y - TIER_R[p.city.tier] - 12, 0);
            slot.node.active = true;
        }
        for (let i = named.length; i < this._labels.length; i++) {
            this._labels[i].node.active = false;
        }
    }

    private _rebuild(): void {
        const g = this._gfx;
        g.clear();
        for (const p of this._points) {
            const r = TIER_R[p.city.tier];
            const owner = this._owners.get(p.city.id);
            g.lineWidth = 1.5;
            g.strokeColor = INK;
            g.fillColor = STONE;
            if (p.city.tier === 'pass') {
                g.rect(p.x - r, p.y - r, r * 2, r * 2);
            } else {
                g.circle(p.x, p.y, r);
            }
            g.fill();
            g.stroke();
            if (owner) {
                // 持有者旗：旗杆＋旗面，立在城的右上
                const bx = p.x + r + 1;
                const by = p.y + r;
                g.strokeColor = INK;
                g.lineWidth = 1.2;
                g.moveTo(bx, by);
                g.lineTo(bx, by + 12);
                g.stroke();
                g.fillColor = hexColor(owner.colorHex);
                g.rect(bx, by + 6, 8, 6);
                g.fill();
            }
        }
    }
}

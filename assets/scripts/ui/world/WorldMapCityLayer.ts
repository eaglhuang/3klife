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
import { Color, Graphics, Label, LabelOutline, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import type { CityTier, WorldCity, WorldGeo } from './anim/WorldMapContracts';
import { cityName } from './anim/WorldMapCityNames';
import { CITY_NAME_ZOOM, placeBoxes, placePlatesClear, plateNeedsDarkText, provinceOwner } from './WorldMapProvinceLabels';
import { publishedWorldTable } from '../../core/world/CityStartOwners';
import { pickHomeCity, portraitLabelMinZoom } from './WorldMapPortrait';
import { fitCityLabels, fitPlates, markRects, zoomLevel, zoomOfLevel, type CityLabelIn, type FitRect } from './WorldMapLabelFit';
import { provinceByRange, provinceLabelAt, type ProvinceLabelBox, type ProvinceRangePt } from './WorldMapTapRules';
import { tr } from './anim/WorldMapI18n';

export interface CityOwnerMark {
    readonly colorHex: string;
    readonly name?: string;
    readonly nationId?: string;
}

export interface CityPoint {
    readonly city: WorldCity;
    readonly x: number;
    readonly y: number;
}

const TIER_R: Record<CityTier, number> = { famous: 7, mid: 5, small: 3.6, pass: 3.2, port: 4 };
/** 名字顯示所需的最小縮放（zoom）：一倍只顯示州名與旗號；放大後名城、大城先出，小城、關隘、港口再放大才出。 */
const LABEL_MIN_ZOOM: Record<CityTier, number> = { famous: CITY_NAME_ZOOM, mid: CITY_NAME_ZOOM, small: 1.6, pass: 2, port: 2 };
/** 州牌尺寸與字級（畫面固定大小，再乘 boost） */
const PROV_FONT = 17;
export const OWNER_FONT = 14;
const PROV_PLATE_H = 21;
const OWNER_PLATE_H = 18;
const PROV_PAD = 5;
/** 諸侯旗號左邊的小頭像邊長 */
const FACE_SIZE = 26;
/** 名字避讓的放置優先順序（小的先放）：名城 > 大城 > 小城 > 關隘／港口。 */
const LABEL_PRIORITY: Record<CityTier, number> = { famous: 0, mid: 1, small: 2, pass: 3, port: 3 };
export const LABEL_FONT = 15;
const LABEL_LINE = 17;
const LABEL_PAD = 2;
/** 沒有持有者的城（無主或資料缺）用中立灰褐。 */
export const NEUTRAL_OWNER_HEX = '#9a8f7a';
const STONE = new Color(232, 220, 192, 255);
/** 流亡小頭像的標記底（白瓷淡底、深色字） */
const EXILE_PORCELAIN = new Color(250, 246, 234, 255);
const EXILE_INK_TEXT = new Color(42, 31, 20, 255);
const EXILE_PLATE_W = 70;
const EXILE_PLATE_H = 30;
const EXILE_FONT = 15;

/** 流亡標記的方框：中心（內容座標）與半寬半高（已乘縮放） */
interface ExileSpot {
    readonly cityId: string;
    readonly x: number;
    readonly y: number;
    readonly hw: number;
    readonly hh: number;
}
const INK = new Color(42, 31, 20, 255);
const EVENT_GOLD = new Color(214, 170, 74, 255);
const LABEL_INK = new Color(60, 42, 26, 255);
const OWNER_LIGHT = new Color(255, 246, 224, 255);
/** 直式：我軍州牌與玩家城的金框、亮底 */
const MINE_GOLD = new Color(240, 184, 40, 255);
const MINE_BRIGHT = new Color(255, 250, 226, 255);

function hexColor(hex: string, alpha = 255): Color {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(hex);
    if (!m) return new Color(255, 255, 255, alpha);
    const n = parseInt(m[1], 16);
    return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, alpha);
}

/** 州牌資料：州名（已翻譯）與郡治座標。 */
export interface ProvinceSeed {
    readonly id: string;
    readonly name: string;
    readonly lon: number;
    readonly lat: number;
    /** 州的全部郡治種子點（經緯度）；州的範圍＝各種子的最近區域 */
    readonly ranges?: readonly { readonly lon: number; readonly lat: number }[];
}

interface ProvinceSlot {
    readonly node: Node;
    readonly gfx: Graphics;
    readonly name: Label;
    readonly owner: Label;
    readonly face: Sprite;
    readonly id: string;
    nationId: string | null;
    x: number;
    y: number;
}

export class WorldMapCityLayer {
    private readonly _host: Node;
    private readonly _marks: Node;
    private readonly _gfx: Graphics;
    private _points: CityPoint[] = [];
    private readonly _labels: { node: Node; label: Label; tier: CityTier; city: WorldCity; x: number; y: number }[] = [];
    private _owners: ReadonlyMap<string, CityOwnerMark> = new Map();
    private _exiled: ReadonlySet<string> = new Set();
    /** 流亡標記：原城 id → 流亡君主勢力 id（小頭像用）；畫在原城上 */
    private _exileHeads = new Map<string, string>();
    private _exileNodes: { node: Node; face: Sprite; label: Label; cityId: string; nationId: string }[] = [];
    /** 本次畫出的流亡標記方框（點擊判定用） */
    private _exileRects: ExileSpot[] = [];
    private _events: ReadonlySet<string> = new Set();
    private _geo: WorldGeo | null = null;
    private _mapW = 1280;
    private _mapH = 960;
    private _boost = 1;
    private _namedCount = 0;
    private _seeds: readonly ProvinceSeed[] = [];
    /** 州範圍用的種子點（地圖內容座標）與範圍上限（地圖座標） */
    private _rangePts: ProvinceRangePt[] = [];
    private _rangeCapPx = 0;
    private _provinces: ProvinceSlot[] = [];
    private _faceSource: ((nationId: string, holder: object) => SpriteFrame | null) | null = null;
    /** 目前畫出城標的城（名字有顯示的）；一倍時城名都收起來，城點也不畫 */
    private _shownKey = '';
    /** 目前排版用的縮放級距（0.02 一級）；只有級距變了才重排，平移不重算 */
    private _level = zoomLevel(1);
    /** 直拿版面：城點全畫、玩家城加亮、州牌避開城名 */
    private _portrait = false;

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

    /** 直拿／橫拿切換；橫拿維持原樣。 */
    public setPortrait(portrait: boolean): void {
        if (portrait === this._portrait) return;
        this._portrait = portrait;
        this._layoutLabels();
        this._buildProvinces();
        this._rebuild();
    }

    /** 開圖與「回我城」對準的玩家城位置（地圖內容座標）；沒有回 null。 */
    public homeCityPosition(): { x: number; y: number } | null {
        const c = pickHomeCity(this._points.map((p) => p.city), this._owners);
        return c ? this.positionOf(c.id) : null;
    }

    private _isMine(cityId: string): boolean {
        return this._owners.get(cityId)?.nationId === 'player';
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
        this._buildProvinces();
    }

    /** 州牌來源（需在 setGeo 前設定，投影用 geo）。 */
    /** 州範圍上限（地圖內容座標）；沒設或沒有種子資料時，州改用備援半徑。 */
    public setRangeCap(capPx: number): void {
        this._rangeCapPx = capPx;
    }

    /** 語系切換：城名重設文字（節點不重建）；州名請再呼叫 setProvinces。 */
    public refreshNames(): void {
        for (const slot of this._labels) slot.label.string = cityName(slot.city);
        this._layoutLabels();
        if (this._portrait) this._layoutProvinces();
    }

    public setProvinces(seeds: readonly ProvinceSeed[]): void {
        this._seeds = seeds;
        this._buildProvinces();
    }

    /** 諸侯小頭像來源（載入中回 null，之後用 refreshFaces 補上）。 */
    public setFaceSource(source: (nationId: string, holder: object) => SpriteFrame | null): void {
        this._faceSource = source;
    }

    /** 還沒載到的頭像補上；全部都有了就什麼都不做。 */
    public refreshFaces(): void {
        for (const slot of this._provinces) {
            if (slot.nationId && !slot.face.spriteFrame) this._applyFace(slot);
        }
        for (const slot of this._exileNodes) {
            if (slot.node.active && slot.nationId && !slot.face.spriteFrame) this._applyExileFace(slot);
        }
    }

    /** 頭像貼圖要釋放前先拿掉引用。 */
    public clearFaces(): void {
        for (const slot of this._provinces) slot.face.spriteFrame = null;
        for (const slot of this._exileNodes) slot.face.spriteFrame = null;
    }

    private _applyExileFace(slot: { face: Sprite; nationId: string }): void {
        slot.face.spriteFrame = this._faceSource && slot.nationId ? this._faceSource(slot.nationId, slot.face) : null;
    }

    private _applyFace(slot: ProvinceSlot): void {
        const frame = slot.nationId && this._faceSource ? this._faceSource(slot.nationId, slot.face) : null;
        slot.face.spriteFrame = frame;
    }

    /** 換持有者（城 id → 旗色）；只重畫，不重建名字。 */
    public setOwners(owners: ReadonlyMap<string, CityOwnerMark>): void {
        this._owners = owners;
        this._layoutLabels();
        this._rebuild();
        this._buildProvinces();
    }

    /** 換流亡標記（原城 id ＋流亡君主勢力 id，由 exileNotesOf 算出）；只重畫。 */
    public setExiledCities(marks: readonly { cityId: string; nationId: string }[]): void {
        this._exiled = new Set(marks.map((m) => m.cityId));
        this._exileHeads = new Map(marks.map((m) => [m.cityId, m.nationId] as [string, string]));
        this._layoutLabels();
        this._layoutProvinces();
        this._rebuild();
    }

    /** 名字放大倍數（手機上讓名字夠大；電腦 1）；變動才重排。 */
    public setLabelBoost(boost: number): void {
        const b = boost >= 1 ? boost : 1;
        if (Math.abs(b - this._boost) < 0.02) return;
        this._boost = b;
        this._layoutLabels();
        this._layoutProvinces();
    }

    /** 換季事件城（城 id 清單，由 cityEventIdsOf 算出）：城旁畫小菱形標記；只重畫。 */
    public setEventCities(cityIds: readonly string[]): void {
        this._events = new Set(cityIds);
        this._layoutLabels();
        if (this._portrait) this._layoutProvinces();
        this._rebuild();
    }

    /** 依縮放決定名字顯示：縮小只留名城，放大才有中城。 */
    public setDetail(zoom: number): void {
        // 排版只依縮放級距與固定座標；同一級內平移、微縮放都不重算（標籤不閃）
        const level = zoomLevel(zoom);
        if (level === this._level) return;
        this._level = level;
        this._layoutLabels();
        this._layoutProvinces();
    }

    /** 點在哪個州：有範圍資料就用種子範圍判斷；沒有就退回最近州（半徑 fallbackRadius）。 */
    public provinceAt(x: number, y: number, fallbackRadius: number): string | null {
        if (this._rangePts.length === 0 || this._rangeCapPx <= 0) return this.nearestProvince(x, y, fallbackRadius);
        return provinceByRange(this._rangePts, x, y, this._rangeCapPx);
    }

    /** 點在哪塊州牌上（用州牌節點實際位置與縮放；隱藏的州牌不算）；沒點到回 null。 */
    public labelAt(x: number, y: number): string | null {
        const boxes: ProvinceLabelBox[] = [];
        for (const slot of this._provinces) {
            if (!slot.node.active) continue;
            const s = slot.node.getScale().x;
            const hasOwner = slot.owner.string.length > 0;
            const nameW = slot.name.string.length * PROV_FONT + PROV_PAD * 2;
            const ownerW = hasOwner ? this._ownerWidth(slot) + (slot.nationId ? FACE_SIZE * 2 : 0) : 0;
            const p = slot.node.position;
            boxes.push({
                id: slot.id,
                x: p.x,
                y: p.y,
                hw: (Math.max(nameW, ownerW) * s) / 2,
                hh: ((PROV_PLATE_H + (hasOwner ? OWNER_PLATE_H : 0)) * s) / 2,
            });
        }
        return provinceLabelAt(boxes, x, y);
    }

    /** 州牌最近的一個州 id（州牌位置在地圖內容座標，同 nearestCity 的座標系）；不在半徑內回 null。 */
    public nearestProvince(x: number, y: number, maxDist: number): string | null {
        let best: string | null = null;
        let bestD = maxDist;
        for (const slot of this._provinces) {
            const d = Math.hypot(slot.x - x, slot.y - y);
            if (d <= bestD) {
                best = slot.id;
                bestD = d;
            }
        }
        return best;
    }

    /** 全部城（給州→城池名單用）。 */
    public allCities(): WorldCity[] {
        return this._points.map((p) => p.city);
    }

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

    /** 最近且目前畫得出來的城（名字被縮放隱藏、又無流亡標記的城不算，同 _rebuild 的條件）。 */
    public nearestDrawnCity(x: number, y: number, maxDist: number): WorldCity | null {
        let best: WorldCity | null = null;
        let bestD = maxDist;
        for (let i = 0; i < this._points.length; i++) {
            const p = this._points[i];
            if (!this._portrait && !this._labels[i]?.node.active && !this._exiled.has(p.city.id)) continue;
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

    /** 建立或重用名字節點：每城一個（池化重用），顯示與否由 setDetail 依縮放決定。 */
    private _buildLabels(): void {
        const named = this._points;
        this._namedCount = named.length;
        for (let i = 0; i < named.length; i++) {
            const p = named[i];
            let slot = this._labels[i];
            if (!slot) {
                const node = new Node(`world_city_label_${i}`);
                node.layer = this._host.layer;
                const label = node.addComponent(Label);
                label.fontSize = LABEL_FONT;
                label.lineHeight = LABEL_LINE;
                label.color = LABEL_INK;
                this._host.addChild(node);
                slot = { node, label, tier: p.city.tier, city: p.city, x: p.x, y: p.y };
                this._labels.push(slot);
            }
            slot.tier = p.city.tier;
            slot.city = p.city;
            slot.label.string = cityName(p.city);
            slot.x = p.x;
            slot.y = p.y;
            slot.node.active = false;
        }
        for (let i = named.length; i < this._labels.length; i++) {
            this._labels[i].node.active = false;
        }
        this._layoutLabels();
    }

    /** 城名排版輸入：優先級＝玩家的城／勢力首都／州府 > 有旗號的城 > 其他；同級再依城等級。 */
    private _fitInputs(): CityLabelIn[] {
        return this._points.map((p) => {
            const owner = this._owners.get(p.city.id);
            const top = p.city.capital === true || p.city.seatOf !== undefined || owner?.nationId === 'player';
            return {
                x: p.x,
                y: p.y,
                r: TIER_R[p.city.tier],
                flag: !!owner,
                exile: this._exiled.has(p.city.id),
                event: this._events.has(p.city.id),
                chars: cityName(p.city).length,
                cls: top ? 0 : owner ? 1 : 2,
                tierRank: LABEL_PRIORITY[p.city.tier],
                // 最高優先的城放大到出城名時就顯示，不等小城等級的門檻
                minZoom: this._portrait
                    ? portraitLabelMinZoom(p.city.tier, owner?.nationId === 'player')
                    : top ? Math.min(LABEL_MIN_ZOOM[p.city.tier], CITY_NAME_ZOOM) : LABEL_MIN_ZOOM[p.city.tier],
            };
        });
    }

    /**
     * 名字排版：字級在畫面上固定（節點反向縮放），所以放大時名字之間變疏。
     * 先換位置（下、右、左、上），再不行才隱藏較次要的名字；放大後空間夠了再出現（見 WorldMapLabelFit）。
     */
    private _layoutLabels(): void {
        const zq = zoomOfLevel(this._level);
        const res = fitCityLabels(this._fitInputs(), { zoom: zq, boost: this._boost, font: LABEL_FONT, line: LABEL_LINE, pad: LABEL_PAD });
        for (let i = 0; i < this._labels.length; i++) {
            const l = this._labels[i];
            const r = i < this._namedCount ? res[i] : null;
            if (!r || !r.show) {
                l.node.active = false;
                continue;
            }
            l.node.setPosition(r.x, r.y, 0);
            l.node.setScale(r.s, r.s, 1);
            l.node.active = true;
        }
        for (const l of this._labels) l.label.isBold = this._portrait && this._isMine(l.city.id);
        const key = this._labels.map((l) => (l.node.active ? '1' : '0')).join('');
        // 直式的玩家城名底板跟著名字位置與大小走，每次重排都要重畫
        if (key !== this._shownKey || this._portrait) {
            this._shownKey = key;
            this._rebuild();
        }
    }

    private _buildProvinces(): void {
        const geo = this._geo;
        if (!geo) {
            for (const p of this._provinces) p.node.active = false;
            return;
        }
        if (this._provinces.length === 0) {
            for (const seed of this._seeds) {
                const node = new Node(`world_province_${seed.id}`);
                node.layer = this._host.layer;
                node.addComponent(UITransform);
                const gfx = node.addComponent(Graphics);
                const label = (size: number, color: Color): Label => {
                    const n = new Node('text');
                    n.layer = this._host.layer;
                    const l = n.addComponent(Label);
                    l.fontSize = size;
                    l.lineHeight = size + 2;
                    l.color = color;
                    node.addChild(n);
                    return l;
                };
                const name = label(PROV_FONT, LABEL_INK);
                const owner = label(OWNER_FONT, OWNER_LIGHT);
                const faceNode = new Node('face');
                faceNode.layer = this._host.layer;
                faceNode.addComponent(UITransform);
                const face = faceNode.addComponent(Sprite);
                face.sizeMode = Sprite.SizeMode.CUSTOM;
                faceNode.getComponent(UITransform)?.setContentSize(FACE_SIZE, FACE_SIZE);
                node.addChild(faceNode);
                this._host.addChild(node);
                this._provinces.push({ node, gfx, name, owner, face, id: seed.id, nationId: null, x: 0, y: 0 });
            }
        }
        this._rangePts = this._seeds.flatMap((seed) => (seed.ranges ?? []).map((r) => {
            const p = geo.project(r.lon, r.lat);
            return { id: seed.id, x: (p.x - 0.5) * this._mapW, y: (0.5 - p.y) * this._mapH };
        }));
        for (const slot of this._provinces) {
            const seed = this._seeds.find((s) => s.id === slot.id);
            if (!seed) continue;
            const p = geo.project(seed.lon, seed.lat);
            slot.x = (p.x - 0.5) * this._mapW;
            slot.y = (0.5 - p.y) * this._mapH;
            const owner = provinceOwner(geo.cities.filter((c) => c.province === seed.id).map((c) => c.id), this._owners, publishedWorldTable()?.provinceOwner[seed.id]);
            slot.name.string = seed.name;
            slot.owner.string = owner?.name ?? '';
            // 「我軍」沒有固定君主臉
            const nationId = owner?.nationId && owner.nationId !== 'player' ? owner.nationId : null;
            if (nationId !== slot.nationId) {
                slot.nationId = nationId;
                slot.face.spriteFrame = null;
            }
            this._drawProvince(slot, owner?.colorHex ?? null, this._portrait && owner?.nationId === 'player');
            this._applyFace(slot);
        }
        this._layoutProvinces();
    }

    /** 牌子：上排州名（紙色底），下排諸侯旗號（勢力色底）。原點在兩排正中。 */
    private _drawProvince(slot: ProvinceSlot, ownerHex: string | null, mine: boolean): void {
        const g = slot.gfx;
        g.clear();
        g.lineWidth = 1;
        g.strokeColor = INK;
        const nameW = slot.name.string.length * PROV_FONT + PROV_PAD * 2;
        const nameY = ownerHex ? OWNER_PLATE_H / 2 : 0;
        if (mine) {
            const w = Math.max(nameW, ownerHex ? this._ownerWidth(slot) : 0) + 8;
            const h = PROV_PLATE_H + (ownerHex ? OWNER_PLATE_H : 0) + 8;
            g.fillColor = MINE_BRIGHT;
            g.strokeColor = MINE_GOLD;
            g.lineWidth = 4;
            g.rect(-w / 2, -h / 2, w, h);
            g.fill();
            g.stroke();
            g.lineWidth = 1;
            g.strokeColor = INK;
        }
        g.fillColor = mine ? MINE_BRIGHT : new Color(246, 234, 204, 235);
        g.rect(-nameW / 2, nameY - PROV_PLATE_H / 2, nameW, PROV_PLATE_H);
        g.fill();
        g.stroke();
        slot.name.node.setPosition(0, nameY, 0);
        slot.owner.node.active = !!ownerHex;
        if (!ownerHex) return;
        slot.owner.color = plateNeedsDarkText(ownerHex) ? LABEL_INK : OWNER_LIGHT;
        const ownerW = this._ownerWidth(slot);
        const ownerY = -PROV_PLATE_H / 2;
        g.fillColor = hexColor(ownerHex);
        g.rect(-ownerW / 2, ownerY - OWNER_PLATE_H / 2, ownerW, OWNER_PLATE_H);
        g.fill();
        g.stroke();
        slot.owner.node.setPosition(0, ownerY, 0);
        slot.face.node.active = !!slot.nationId;
        if (!slot.nationId) return;
        const faceX = -ownerW / 2 - FACE_SIZE / 2 + 2;
        g.fillColor = hexColor(ownerHex);
        g.circle(faceX, ownerY, FACE_SIZE / 2 + 2);
        g.fill();
        g.stroke();
        slot.face.node.setPosition(faceX, ownerY, 0);
    }

    private _ownerWidth(slot: ProvinceSlot): number {
        return slot.owner.string.length * OWNER_FONT + PROV_PAD * 2;
    }

    /** 只在未放大到出城名時顯示；牌子互相讓開，讓不開就整批縮小（不低於約 10 點字級），見 fitPlates。 */
    private _layoutProvinces(): void {
        const zq = zoomOfLevel(this._level);
        const show = zq < CITY_NAME_ZOOM;
        const s = this._boost / zq;
        const base = this._provinces.map((p) => ({
            x: p.x,
            y: p.y,
            w: Math.max(p.name.string.length * PROV_FONT + PROV_PAD * 2, p.owner.string ? this._ownerWidth(p) + (p.nationId ? FACE_SIZE * 2 : 0) : 0) * s,
            h: (PROV_PLATE_H + (p.owner.string ? OWNER_PLATE_H : 0)) * s,
        }));
        // 州牌不出地圖框：超出就改往上／橫向讓（見 placeBoxes）
        const bounds = { minX: -this._mapW / 2, maxX: this._mapW / 2, minY: -this._mapH / 2, maxY: this._mapH / 2 };
        if (this._portrait) {
            if (show) this._layoutProvincesPortrait(base, s, bounds);
            for (const slot of this._provinces) slot.node.active = show && !!this._geo;
            return;
        }
        // 流亡旗一直畫著，牌子盡量不蓋住
        const obstacles: FitRect[] = [];
        for (const p of this._points) if (this._exiled.has(p.city.id)) obstacles.push(...markRects({ x: p.x, y: p.y, r: TIER_R[p.city.tier], flag: false, exile: true, event: false }));
        // 縮小下限：面板的放大倍數在 zoom<1 時為 10 點字級再除以 zoom，所以乘回 zoom 就是約 10 點
        const fit = show ? fitPlates(base, Math.min(1, zq), 2, bounds, obstacles, placeBoxes) : null;
        const k = fit ? fit.k : 1;
        this._provinces.forEach((slot, i) => {
            slot.node.active = show && !!this._geo;
            const b = fit ? fit.boxes[i] : base[i];
            slot.node.setPosition(b.x, b.y, 0);
            slot.node.setScale(s * k, s * k, 1);
        });
    }

    /** 直式州牌：我軍先放（留在本州）並壓在最上層；所有牌避開彼此、已顯示的城名與城標。 */
    private _layoutProvincesPortrait(base: readonly { x: number; y: number; w: number; h: number }[], s: number, bounds: { minX: number; maxX: number; minY: number; maxY: number }): void {
        if (this._provinces.length === 0) return;
        const obstacles: FitRect[] = [];
        this._points.forEach((p, i) => {
            const named = !!this._labels[i]?.node.active;
            const mine = this._isMine(p.city.id);
            const exile = this._exiled.has(p.city.id);
            if (named) obstacles.push(this._nameRect(i));
            if (named || mine || exile) obstacles.push(...markRects({ x: p.x, y: p.y, r: TIER_R[p.city.tier] + (mine ? 4 : 0), flag: named, exile, event: named && this._events.has(p.city.id) }));
        });
        const mine = this._provinces.map((slot) => {
            const ids = (this._geo?.cities ?? []).filter((c) => c.province === slot.id).map((c) => c.id);
            return provinceOwner(ids, this._owners, publishedWorldTable()?.provinceOwner[slot.id])?.nationId === 'player';
        });
        const order = this._provinces.map((_, i) => i).sort((a, b) => Number(mine[b]) - Number(mine[a]) || a - b);
        const sized = order.map((i) => ({ ...base[i], w: base[i].w + (mine[i] ? 8 * s : 0), h: base[i].h + (mine[i] ? 8 * s : 0) }));
        const placed = placePlatesClear(sized, 2, bounds, obstacles);
        order.forEach((i, k) => {
            const node = this._provinces[i].node;
            node.setPosition(placed[k].x, placed[k].y, 0);
            node.setScale(s, s, 1);
        });
        const top = Math.max(...this._provinces.map((p) => p.node.getSiblingIndex()));
        order.filter((i) => mine[i]).forEach((i) => this._provinces[i].node.setSiblingIndex(top));
    }

    /** 第 i 個城名目前佔的框（地圖內容座標）。 */
    private _nameRect(i: number): FitRect {
        const l = this._labels[i];
        const s = l.node.getScale().x;
        const p = l.node.position;
        const w = (cityName(l.city).length * LABEL_FONT + LABEL_PAD * 2) * s;
        const h = (LABEL_LINE + LABEL_PAD * 2) * s;
        return { x0: p.x - w / 2, y0: p.y - h / 2, x1: p.x + w / 2, y1: p.y + h / 2 };
    }

    private _rebuild(): void {
        const g = this._gfx;
        g.clear();
        const order = this._points.map((_, i) => i);
        // 直式：玩家城最後畫，壓在鄰城上面
        if (this._portrait) order.sort((a, b) => Number(this._isMine(this._points[a].city.id)) - Number(this._isMine(this._points[b].city.id)) || a - b);
        for (const i of order) {
            const p = this._points[i];
            const named = !!this._labels[i]?.node.active;
            // 橫式：名字沒顯示的城先不畫城點與旗（流亡標記的城照畫）；直式城點一律畫
            if (!this._portrait && !named && !this._exiled.has(p.city.id)) continue;
            const r = TIER_R[p.city.tier];
            const owner = this._owners.get(p.city.id);
            if (this._portrait && this._isMine(p.city.id)) {
                g.strokeColor = MINE_GOLD;
                g.fillColor = MINE_BRIGHT;
                g.lineWidth = 3;
                g.circle(p.x, p.y, r + 4);
                g.fill();
                g.stroke();
                if (named) {
                    const box = this._nameRect(i);
                    g.rect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
                    g.fill();
                    g.stroke();
                }
            }
            g.lineWidth = 1.5;
            g.strokeColor = INK;
            // 城標本體填持有者色（無主用中立色）；關隘維持石色方塊
            g.fillColor = p.city.tier === 'pass' ? STONE : hexColor(owner?.colorHex ?? NEUTRAL_OWNER_HEX);
            if (p.city.tier === 'pass') {
                g.rect(p.x - r, p.y - r, r * 2, r * 2);
            } else {
                g.circle(p.x, p.y, r);
            }
            g.fill();
            g.stroke();
            if (this._events.has(p.city.id)) {
                // 事件標記：城的左下小菱形（金色），與右上旗、左上流亡杆分開
                const ex = p.x - r - 4;
                const ey = p.y - r - 4;
                g.strokeColor = INK;
                g.lineWidth = 1;
                g.fillColor = EVENT_GOLD;
                g.moveTo(ex, ey + 4);
                g.lineTo(ex + 4, ey);
                g.lineTo(ex, ey - 4);
                g.lineTo(ex - 4, ey);
                g.close();
                g.fill();
                g.stroke();
            }
        }
        this._syncExileHeads();
    }

    /** 流亡小頭像＋「流亡」二字：畫在原城上方；頭像貼圖走既有君主頭像來源。只有 exileHeads 的城才畫。 */
    private _syncExileHeads(): void {
        const s = this._boost / zoomOfLevel(this._level);
        const todo = this._points.filter((p) => this._exileHeads.has(p.city.id));
        const placed: ExileSpot[] = [];
        for (let i = 0; i < todo.length; i++) {
            const p = todo[i];
            const nationId = this._exileHeads.get(p.city.id) ?? '';
            let slot = this._exileNodes[i];
            if (!slot) {
                const node = new Node(`world_exile_head_${i}`);
                node.layer = this._host.layer;
                node.addComponent(UITransform).setContentSize(EXILE_PLATE_W, EXILE_PLATE_H);
                const faceNode = new Node('face');
                faceNode.layer = this._host.layer;
                faceNode.addComponent(UITransform).setContentSize(FACE_SIZE, FACE_SIZE);
                const face = faceNode.addComponent(Sprite);
                face.sizeMode = Sprite.SizeMode.CUSTOM;
                faceNode.setPosition(-EXILE_PLATE_W / 2 + FACE_SIZE / 2 + 4, 0, 0);
                node.addChild(faceNode);
                const textNode = new Node('text');
                textNode.layer = this._host.layer;
                const label = textNode.addComponent(Label);
                label.string = tr('world.map.exile.tag', '流亡');
                label.fontSize = EXILE_FONT;
                label.lineHeight = EXILE_FONT + 2;
                label.color = EXILE_INK_TEXT;
                const outline = textNode.addComponent(LabelOutline);
                outline.color = EXILE_PORCELAIN;
                outline.width = 2;
                textNode.setPosition(EXILE_PLATE_W / 2 - 18, 0, 0);
                node.addChild(textNode);
                this._host.addChild(node);
                slot = { node, face, label, cityId: '', nationId: '' };
                this._exileNodes.push(slot);
            }
            slot.cityId = p.city.id;
            slot.nationId = nationId;
            slot.node.active = true;
            const at = this._exileSpot(p, s, placed);
            placed.push(at);
            slot.node.setPosition(at.x, at.y, 0);
            slot.node.setScale(s, s, 1);
            this._applyExileFace(slot);
        }
        for (let i = todo.length; i < this._exileNodes.length; i++) this._exileNodes[i].node.active = false;
        this._exileRects = placed;
    }

    /**
     * 流亡標記的位置：先試原城的上、下、左、右；哪一個都不疊到其他城（含城點）或其他流亡標記就用哪一個。
     * 四個都疊到時退回上方（原本位置）。標記只跟原城有關，不畫到別的城上。
     */
    private _exileSpot(p: { x: number; y: number; city: WorldCity }, s: number, placed: readonly ExileSpot[]): ExileSpot {
        const r = TIER_R[p.city.tier] + 4;
        const hw = (EXILE_PLATE_W / 2) * s;
        const hh = (EXILE_PLATE_H / 2) * s;
        const cands: ExileSpot[] = [
            { cityId: p.city.id, x: p.x, y: p.y + r + hh, hw, hh },
            { cityId: p.city.id, x: p.x, y: p.y - r - hh, hw, hh },
            { cityId: p.city.id, x: p.x - r - hw, y: p.y, hw, hh },
            { cityId: p.city.id, x: p.x + r + hw, y: p.y, hw, hh },
        ];
        const hits = (c: ExileSpot): boolean => {
            for (const q of this._points) {
                if (q === p) continue;
                const qr = TIER_R[q.city.tier] + 2;
                if (Math.abs(q.x - c.x) < qr + hw && Math.abs(q.y - c.y) < qr + hh) return true;
            }
            for (const b of placed) {
                if (Math.abs(b.x - c.x) < b.hw + hw && Math.abs(b.y - c.y) < b.hh + hh) return true;
            }
            return false;
        };
        return cands.find((c) => !hits(c)) ?? cands[0];
    }

    /** 點到流亡標記的原城 id（標記的方框內）；沒點到回 null。 */
    public exileAt(x: number, y: number): string | null {
        for (const b of this._exileRects) {
            if (Math.abs(x - b.x) <= b.hw && Math.abs(y - b.y) <= b.hh) return b.cityId;
        }
        return null;
    }
}

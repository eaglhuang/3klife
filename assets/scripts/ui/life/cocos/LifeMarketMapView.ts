/**
 * LifeMarketMapView — 城市「市井區」的分區地圖（Cocos 畫面端）
 *
 * 地面圖＋各自獨立的建築，版面在 data/life-market-map.json；鏡頭與點選判斷在 LifeMarketMapModel。
 *  - 單指拖曳、雙指或滾輪縮放；沒拖動的短按＝點店家。
 *  - 沒有建築圖的景點畫成小攤；spot 為 null 的是背景建築，不寫店名、點了沒反應。
 *  - 點在小人旁邊算戳他，不進店；店名牌本身仍可點。
 *  - 路上的小人是 LifeCityQHeadLayer，會自己收走點在小人身上的觸控。
 *  - 圖片直接載貼圖，離開地圖時在 onDestroy 歸還。
 */
import { _decorator, Color, Component, EventMouse, EventTouch, Graphics, Node, resources, Sprite, SpriteFrame, Texture2D, UITransform, Vec3 } from 'cc';
import mapJson from '../../../../resources/data/life-market-map.json';
import { clampCam, shopAt, SIGN_FONT, signAt, signBox, startCam, zoomAt } from '../LifeMarketMapModel';
import type { MapCam, MapSize, MarketMapFile, MarketShop } from '../LifeMarketMapModel';
import { LifeCityQHeadLayer } from './LifeCityQHeadLayer';
import type { CityQHeadOptions } from './LifeCityQHeadLayer';
import { lifeColor, plateText, roundPlate } from './LifeLayerUi';
import { makeLabel, newUiNode } from './LifeUiKit';

export interface MarketMapHost {
    tr(key: string, zh: string): string;
    /** 景點的名字與是否籌備中 */
    spot(id: string): { name: string; preparing: boolean } | null;
    onSpot(id: string): void;
    /** 鏡頭動了；宿主記住，下次回來接著看 */
    onCam(cam: MapCam): void;
    /** 小人頭的設定；onTap 由這裡轉成 onPerson */
    heads?: Omit<CityQHeadOptions, 'onTap'>;
    /** 點了某個人：id 與他的頭在本畫面的位置（左下原點座標系的中心原點） */
    onPerson?(id: string, at: { x: number; y: number; r: number; root: Node }): void;
}

const MAP = mapJson as unknown as MarketMapFile;
const MAP_SIZE: MapSize = { w: MAP.width, h: MAP.height };
const DIR = 'life/market_map';
/** 手指移動超過這麼多就算拖曳，不算點店 */
const TAP_SLOP = 12;
/** 小人的點擊範圍至少這麼寬（畫面單位，直徑） */
const HEAD_TAP = 88;
/** 第二層的頭比全城圖大 */
const HEAD_SCALE = 1.35;
const C_GROUND = lifeColor('lifeMist');
const C_PLATE = lifeColor('lifeTealDeep', 235);
const C_PLATE_PREP = lifeColor('lifeGrayDeep', 235);
const C_PLATE_LINE = lifeColor('lifeMist');
const C_TEXT = lifeColor('lifeWhite');
const C_SHADOW = new Color(40, 24, 12, 80);
const C_WOOD = new Color(122, 78, 44, 255);
const C_WOOD_DARK = new Color(78, 46, 26, 255);
const C_CREAM = new Color(246, 230, 196, 255);
const C_ROOF = new Color(72, 78, 84, 255);
const C_LANTERN = new Color(232, 84, 52, 255);
/** 小攤的棚布顏色 */
const AWNING: Readonly<Record<string, Color>> = {
    snack: new Color(204, 92, 54, 255),
    fortune: new Color(98, 74, 150, 255),
    match: new Color(214, 84, 124, 255),
    workshop: new Color(70, 116, 150, 255),
    loom: new Color(84, 136, 96, 255),
};

const { ccclass } = _decorator;

@ccclass('LifeMarketMapView')
export class LifeMarketMapView extends Component {
    private host!: MarketMapHost;
    private view: MapSize = { w: 1, h: 1 };
    private cam: MapCam = { k: 1, x: 0, y: 0 };
    private world!: Node;
    private readonly fingers = new Map<number, { x: number; y: number }>();
    /** 這次按下後手指走了多遠；雙指過就不算點 */
    private moved = 0;
    private people!: LifeCityQHeadLayer;
    private hint: Node | null = null;
    /** 按下時旁邊的小人；放開時他可能已經走開了 */
    private aimed: string | null = null;
    private readonly sprites: Sprite[] = [];
    private readonly frames: SpriteFrame[] = [];
    private readonly textures: Texture2D[] = [];

    public static mount(parent: Node, at: { w: number; h: number; cam: MapCam | null; padBottom?: number }, host: MarketMapHost): LifeMarketMapView {
        const n = newUiNode('MarketMap', parent);
        n.getComponent(UITransform)!.setContentSize(at.w, at.h);
        const v = n.addComponent(LifeMarketMapView);
        v.init({ w: at.w, h: at.h, padBottom: at.padBottom ?? 0 }, at.cam, host);
        return v;
    }

    private init(view: MapSize, cam: MapCam | null, host: MarketMapHost): void {
        this.host = host;
        this.view = view;
        this.world = newUiNode('World', this.node);
        this.world.getComponent(UITransform)!.setContentSize(MAP.width, MAP.height);
        const base = newUiNode('Base', this.world).addComponent(Graphics); // 地面圖載好前的底色
        base.fillColor = C_GROUND;
        base.rect(0, 0, MAP.width, MAP.height);
        base.fill();
        this.picture('ground', 0, 0, MAP.width, MAP.height);
        // 遠的先畫，近的蓋住遠的
        for (const s of MAP.shops.slice().sort((a, b) => b.base - a.base)) {
            if (s.art) this.picture(s.art, s.x - s.w / 2, s.base, s.w, s.h);
            else this.stall(s);
        }
        const signs = MAP.shops.filter((s) => this.signText(s) !== '').map((s) => {
            const b = signBox(s, this.signText(s), MAP_SIZE);
            return [b.x / MAP.width, b.y / MAP.height, (b.x + b.w) / MAP.width, (b.y + b.h) / MAP.height] as const;
        });
        this.people = LifeCityQHeadLayer.mount(this.world, { x: 0, y: 0, w: MAP.width, h: MAP.height }, { ...MAP.roads, headW: MAP.roads.headW * HEAD_SCALE, signs }, (k, zh) => host.tr(k, zh),
            { ...host.heads, onTap: (id) => this.personTapped(id) });
        for (const s of MAP.shops) this.plate(s);
        this.moveCam(cam ? clampCam(cam, view, MAP_SIZE) : startCam(view, MAP_SIZE));

        this.node.on(Node.EventType.TOUCH_START, this.onStart, this);
        this.node.on(Node.EventType.TOUCH_MOVE, this.onMove, this);
        this.node.on(Node.EventType.TOUCH_END, this.onEnd, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this.onCancel, this);
        this.node.on(Node.EventType.MOUSE_WHEEL, this.onWheel, this);
        if (view.h > view.w) this.buildHint();
    }

    /** 直式只看得到一段街：提示可以左右拖，拖過就收起 */
    private buildHint(): void {
        const w = this.view.w * 0.8;
        const h = w * 0.11;
        this.hint = roundPlate(this.node, 'DragHint', w, h, 'lifeWhite', 'lifeTeal');
        this.hint.setPosition(this.view.w / 2, this.view.h * 0.3, 0);
        plateText(this.hint, this.host.tr('life.layers.drag_hint', '← 左右拖動看整條街 →'), Math.round(h * 0.42), 'lifeTealDeep', 0, 0, w * 0.92, h);
    }

    /** 讓這個人站住 sec 秒 */
    public standPerson(id: string, sec: number): void { this.people.stand(id, sec); }

    public pokePerson(id: string): void { this.people.poke(id); }

    public personRoot(id: string): { root: Node; tall: number } | null { return this.people.headOf(id); }

    private personTapped(id: string): void {
        const head = this.people.headOf(id);
        if (!head || !this.host.onPerson) return;
        const { k, x, y } = this.cam;
        const tall = head.tall * k;
        this.host.onPerson(id, { x: x + head.x * k - this.view.w / 2, y: y + head.y * k + tall / 2, r: tall / 2, root: head.root });
    }

    protected onDestroy(): void {
        for (const sp of this.sprites) if (sp.isValid) sp.spriteFrame = null; // 先拆掉再還貼圖，避免畫到已釋放的圖
        for (const f of this.frames) f.destroy();
        for (const t of this.textures) t.decRef();
        this.sprites.length = 0;
        this.frames.length = 0;
        this.textures.length = 0;
    }

    private moveCam(cam: MapCam): void {
        this.cam = cam;
        this.world.setScale(cam.k, cam.k, 1);
        this.world.setPosition(cam.x, cam.y, 0);
        this.host.onCam(cam);
    }

    private toLocal(e: EventTouch | EventMouse): { x: number; y: number } {
        const p = e.getUILocation();
        const v = this.node.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0));
        return { x: v.x, y: v.y };
    }

    private onStart(e: EventTouch): void {
        const p = this.toLocal(e);
        if (this.fingers.size === 0) {
            this.moved = 0;
            // 明確點在店名牌上就是要進店，不算戳旁邊的人
            const { k, x, y } = this.cam;
            this.aimed = signAt(MAP.shops, this.cam, p.x, p.y, (s) => this.signText(s)) ? null : this.people.headNear((p.x - x) / k, (p.y - y) / k, HEAD_TAP / 2 / k);
        } else this.moved = Infinity;
        this.fingers.set(e.getID() ?? 0, p);
    }

    private onMove(e: EventTouch): void {
        const id = e.getID() ?? 0;
        const old = this.fingers.get(id);
        if (!old) return;
        const now = this.toLocal(e);
        const other = Array.from(this.fingers.entries()).find(([k]) => k !== id)?.[1];
        this.fingers.set(id, now);
        const dx = now.x - old.x;
        const dy = now.y - old.y;
        this.moved += Math.hypot(dx, dy);
        if (!other) {
            if (this.moved < TAP_SLOP) return;
            if (this.hint) this.hint.active = false;
            this.moveCam(clampCam({ k: this.cam.k, x: this.cam.x + dx, y: this.cam.y + dy }, this.view, MAP_SIZE));
            return;
        }
        // 雙指：兩指距離變化＝縮放，中點移動＝平移
        const before = Math.max(1, Math.hypot(old.x - other.x, old.y - other.y));
        const after = Math.max(1, Math.hypot(now.x - other.x, now.y - other.y));
        const slid = { k: this.cam.k, x: this.cam.x + dx / 2, y: this.cam.y + dy / 2 };
        this.moveCam(zoomAt(slid, after / before, (now.x + other.x) / 2, (now.y + other.y) / 2, this.view, MAP_SIZE));
    }

    private onEnd(e: EventTouch): void {
        if (!this.fingers.delete(e.getID() ?? 0) || this.fingers.size > 0 || this.moved >= TAP_SLOP) return;
        if (this.aimed) { this.people.tap(this.aimed); return; }
        if (this.people.justPoked) return;
        const p = this.toLocal(e);
        const s = shopAt(MAP.shops, this.cam, p.x, p.y, (s) => this.signText(s));
        if (s?.spot) this.host.onSpot(s.spot);
    }

    private onCancel(e: EventTouch): void {
        this.fingers.delete(e.getID() ?? 0);
    }

    private onWheel(e: EventMouse): void {
        const p = this.toLocal(e);
        this.moveCam(zoomAt(this.cam, e.getScrollY() > 0 ? 1.12 : 1 / 1.12, p.x, p.y, this.view, MAP_SIZE));
    }

    private picture(name: string, x: number, y: number, w: number, h: number): void {
        const n = newUiNode(`Pic_${name}`, this.world);
        n.setPosition(x, y, 0);
        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        n.getComponent(UITransform)!.setContentSize(w, h);
        this.sprites.push(sp);
        const path = `${DIR}/${name}/texture`;
        resources.load(path, Texture2D, (err, tex) => {
            if (err || !tex) { console.warn(`[LifeMarketMapView] 圖片載入失敗：${path}`); return; }
            tex.addRef();
            if (!this.isValid || !sp.isValid) { tex.decRef(); return; }
            this.textures.push(tex);
            const f = new SpriteFrame();
            f.packable = false; // 不進共用圖集，離開時才能整張釋放
            f.texture = tex;
            this.frames.push(f);
            sp.spriteFrame = f;
        });
    }

    /** 沒有建築圖的景點：市井大街畫牌坊，其他畫布棚小攤 */
    private stall(s: MarketShop): void {
        const n = newUiNode(`Stall_${s.id}`, this.world);
        n.setPosition(s.x - s.w / 2, s.base, 0);
        const g = n.addComponent(Graphics);
        const { w, h } = s;
        const box = (c: Color, x: number, y: number, bw: number, bh: number): void => {
            g.fillColor = c;
            g.rect(x * w, y * h, bw * w, bh * h);
            g.fill();
        };
        const poly = (c: Color, pts: readonly (readonly [number, number])[]): void => {
            g.fillColor = c;
            pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x * w, y * h) : g.lineTo(x * w, y * h)));
            g.close();
            g.fill();
        };
        g.fillColor = C_SHADOW;
        g.ellipse(w / 2, h * 0.03, w * 0.52, h * 0.12);
        g.fill();
        const cloth = AWNING[s.id];
        if (!cloth) {
            for (const x of [0.1, 0.8]) {
                box(C_WOOD_DARK, x - 0.02, 0, 0.14, 0.08);
                box(C_WOOD, x, 0.06, 0.1, 0.62);
            }
            box(C_WOOD_DARK, 0.08, 0.52, 0.84, 0.18);
            box(C_PLATE_LINE, 0.36, 0.54, 0.28, 0.14);
            poly(C_ROOF, [[-0.04, 0.7], [1.04, 0.7], [0.84, 0.94], [0.16, 0.94]]);
            box(C_WOOD_DARK, 0.14, 0.93, 0.72, 0.05);
        } else {
            box(C_WOOD_DARK, 0.1, 0.3, 0.8, 0.34); // 棚內陰影
            for (const x of [0.06, 0.88]) box(C_WOOD, x, 0, 0.06, 0.72);
            box(C_WOOD, 0.02, 0.04, 0.96, 0.3);
            box(C_WOOD_DARK, 0.02, 0.32, 0.96, 0.05);
            for (const x of [0.2, 0.42, 0.64]) box(C_CREAM, x, 0.37, 0.14, 0.09);
            // 棚布六片，一色一白，下緣帶波浪
            for (let i = 0; i < 6; i++) {
                const c = i % 2 === 0 ? cloth : C_CREAM;
                const [l, r, tl, tr] = [i / 6, (i + 1) / 6, 0.14 + i * 0.12, 0.14 + (i + 1) * 0.12];
                poly(c, [[l, 0.64], [r, 0.64], [tr, 0.98], [tl, 0.98]]);
                g.circle(((l + r) / 2) * w, 0.64 * h, w / 12);
                g.fill();
            }
        }
        for (const x of [0.02, 0.98]) {
            g.fillColor = C_LANTERN;
            g.ellipse(x * w, 0.5 * h, w * 0.055, h * 0.075);
            g.fill();
        }
    }

    /** 店名牌的字；背景建築是空字串 */
    private signText(s: MarketShop): string {
        const spot = s.spot ? this.host.spot(s.spot) : null;
        if (!spot) return '';
        return spot.preparing ? `${spot.name}・${this.host.tr('life.citymap.preparing', '籌備中')}` : spot.name;
    }

    private plate(s: MarketShop): void {
        const spot = s.spot ? this.host.spot(s.spot) : null;
        if (!spot) return;
        const text = this.signText(s);
        const { x, y, w, h } = signBox(s, text, MAP_SIZE);
        const n = newUiNode(`Plate_${s.id}`, this.people.signs);
        n.setPosition(x, y, 0);
        const g = n.addComponent(Graphics);
        g.fillColor = spot.preparing ? C_PLATE_PREP : C_PLATE;
        g.strokeColor = C_PLATE_LINE;
        g.lineWidth = 1.5;
        g.roundRect(0, 0, w, h, 6);
        g.fill();
        g.stroke();
        const lb = makeLabel(n, 'Text', SIGN_FONT, C_TEXT);
        lb.string = text;
        lb.node.setPosition(0, 0, 0);
        lb.node.getComponent(UITransform)!.setContentSize(w, h);
    }
}

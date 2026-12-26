/**
 * LifeMarketMapView — 城市第二層的分區地圖（Cocos 畫面端），各區共用
 *
 * 畫什麼由排列資料決定（DistrictAssembly）；鏡頭與點選判斷在 LifeMarketMapModel。
 *  - 單指拖曳、雙指或滾輪縮放；沒拖動的短按＝點店家。
 *  - 可點的只有排列資料的 spots；其餘積木是背景。圖還沒到的積木畫素色幾何塊。
 *  - 點在小人旁邊算戳他，不進店；店名牌本身仍可點。
 *  - 路上的小人是 LifeCityQHeadLayer，會自己收走點在小人身上的觸控。
 *  - 圖片向全遊戲資源管理器借（一個範圍），離開地圖時在 onDestroy 一次還清。
 */
import { _decorator, Color, Component, EventMouse, EventTouch, Graphics, Node, Sprite, SpriteFrame, Texture2D, UITransform, Vec3 } from 'cc';
import { clampCam, shopAt, SIGN_FONT, signAt, signBox, startCam, zoomAt } from '../LifeMarketMapModel';
import type { MapCam, MapSize, MarketShop } from '../LifeMarketMapModel';
import { composeDistrict, DISTRICT_PEOPLE_MAX, districtShops } from '../DistrictAssembly';
import type { DistrictDraw, DistrictScene, DistrictSeason } from '../DistrictAssembly';
import { districtWeather, tintDistrict } from '../DistrictMood';
import type { DistrictMark, DistrictMoodSpec } from '../DistrictMood';
import { drawDistrictShape } from './LifeDistrictShapes';
import { services } from '../../../core/managers/ServiceLoader';
import type { ResourceScope } from '../../../core/systems/ResourceScope';
import { LifeCityQHeadLayer } from './LifeCityQHeadLayer';
import type { CityQHeadOptions } from './LifeCityQHeadLayer';
import { mountMapWeather } from './LifeMapWeather';
import type { AmbientKind } from '../../../core/systems/AmbientWeatherFx';
import { lifeColor, plateText, roundPlate } from './LifeLayerUi';
import { makeLabel, newUiNode } from './LifeUiKit';

export interface MarketMapHost {
    /** 這一區要拼什麼 */
    scene: DistrictScene;
    /** 季節染色；沒給當夏天 */
    season?: DistrictSeason;
    /** 冬、夜、雨的染色與靜態標記；沒給就是平常樣子 */
    mood?: DistrictMoodSpec | null;
    tr(key: string, zh: string): string;
    /** 景點的名字與是否籌備中 */
    spot(id: string): { name: string; preparing: boolean } | null;
    onSpot(id: string): void;
    /** 今天的天氣粒子；空的或沒給就不畫 */
    weather?: readonly AmbientKind[];
    /** 鏡頭動了；宿主記住，下次回來接著看 */
    onCam(cam: MapCam): void;
    /** 看到整條街的哪一段：起點與寬度（0～1） */
    onScroll?(from: number, size: number): void;
    /** 小人頭的設定；onTap 由這裡轉成 onPerson */
    heads?: Omit<CityQHeadOptions, 'onTap'>;
    /** 點了某個人：id 與他的頭在本畫面的位置（左下原點座標系的中心原點） */
    onPerson?(id: string, at: { x: number; y: number; r: number; root: Node }): void;
}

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

const { ccclass } = _decorator;

@ccclass('LifeMarketMapView')
export class LifeMarketMapView extends Component {
    private host!: MarketMapHost;
    private shops: MarketShop[] = [];
    private size: MapSize = { w: 1, h: 1 };
    private view: MapSize = { w: 1, h: 1 };
    private cam: MapCam = { k: 1, x: 0, y: 0 };
    private world!: Node;
    /** 天氣層：疊在街景圖上、人頭與店名下；鏡頭動時反向抵銷，固定在畫面上 */
    private weather: Node | null = null;
    private readonly fingers = new Map<number, { x: number; y: number }>();
    /** 這次按下後手指走了多遠；雙指過就不算點 */
    private moved = 0;
    private people!: LifeCityQHeadLayer;
    /** 按下時旁邊的小人；放開時他可能已經走開了 */
    private aimed: string | null = null;
    private readonly sprites: Sprite[] = [];
    private readonly frames: SpriteFrame[] = [];
    /** 這張地圖借的貼圖 */
    private res: ResourceScope | null = null;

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
        const { layout, catalog } = host.scene;
        this.shops = districtShops(layout);
        this.size = { w: layout.width, h: layout.height };
        const { w: mapW, h: mapH } = this.size;
        this.world = newUiNode('World', this.node);
        this.world.getComponent(UITransform)!.setContentSize(mapW, mapH);
        const base = newUiNode('Base', this.world).addComponent(Graphics); // 地面圖載好前的底色
        base.fillColor = C_GROUND;
        base.rect(0, 0, mapW, mapH);
        base.fill();
        let draws = composeDistrict(layout, catalog, host.season ?? 'summer');
        if (host.mood) draws = tintDistrict(draws, host.mood);
        const marks = host.mood ? districtWeather(mapW, mapH, draws, host.mood) : [];
        // 水窪貼在路面上，畫在影子和積木之前；積雪與燈光蓋在積木上。店名、人頭之後才掛，不會被蓋住
        const puddles = marks.filter((m) => m.kind === 'puddle');
        let wet = false;
        for (const d of draws) {
            if (!wet && d.kind !== 'ground' && d.kind !== 'road') { this.paint(puddles); wet = true; }
            this.piece(d);
        }
        this.paint(marks.filter((m) => m.kind !== 'puddle'));
        this.weather = mountMapWeather(this.world, host.weather ?? [], view.w, view.h);
        const signs = this.shops.filter((s) => this.signText(s) !== '').map((s) => {
            const b = signBox(s, this.signText(s), this.size);
            return [b.x / mapW, b.y / mapH, (b.x + b.w) / mapW, (b.y + b.h) / mapH] as const;
        });
        this.people = LifeCityQHeadLayer.mount(this.world, { x: 0, y: 0, w: mapW, h: mapH }, { ...layout.roads, count: Math.min(layout.roads.count, DISTRICT_PEOPLE_MAX), headW: layout.roads.headW * HEAD_SCALE, signs }, (k, zh) => host.tr(k, zh),
            { ...host.heads, bounce: true, onTap: (id) => this.personTapped(id) });
        for (const s of this.shops) this.plate(s);
        this.moveCam(cam ? clampCam(cam, view, this.size) : startCam(view, this.size));

        this.node.on(Node.EventType.TOUCH_START, this.onStart, this);
        this.node.on(Node.EventType.TOUCH_MOVE, this.onMove, this);
        this.node.on(Node.EventType.TOUCH_END, this.onEnd, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this.onCancel, this);
        this.node.on(Node.EventType.MOUSE_WHEEL, this.onWheel, this);
        if (view.h > view.w) this.buildArrows();
    }

    /** 直式只看得到一段街：左右各一顆箭頭，點了往那邊走半個畫面 */
    private buildArrows(): void {
        const d = this.view.w * 0.12;
        for (const dir of [-1, 1]) {
            const btn = roundPlate(this.node, dir < 0 ? 'ArrowL' : 'ArrowR', d, d, 'lifeWhite', 'lifeMist');
            btn.setPosition(dir < 0 ? d * 0.55 : this.view.w - d * 0.55, this.view.h * 0.5, 0);
            plateText(btn, dir < 0 ? '‹' : '›', Math.round(d * 0.7), 'lifeTeal', 0, 0, d, d);
            const stop = (e?: EventTouch): void => { if (e) e.propagationStopped = true; };
            btn.on(Node.EventType.TOUCH_START, stop);
            btn.on(Node.EventType.TOUCH_END, (e?: EventTouch) => {
                stop(e);
                this.moveCam(clampCam({ k: this.cam.k, x: this.cam.x - (dir * this.view.w) / 2, y: this.cam.y }, this.view, this.size));
            });
        }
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
        this.res?.dispose();
        this.res = null;
        this.sprites.length = 0;
        this.frames.length = 0;
    }

    private moveCam(cam: MapCam): void {
        this.cam = cam;
        this.world.setScale(cam.k, cam.k, 1);
        this.world.setPosition(cam.x, cam.y, 0);
        this.weather?.setScale(1 / cam.k, 1 / cam.k, 1);
        this.weather?.setPosition((this.view.w / 2 - cam.x) / cam.k, (this.view.h / 2 - cam.y) / cam.k, 0);
        this.host.onCam(cam);
        const span = this.size.w * cam.k;
        this.host.onScroll?.(-cam.x / span, Math.min(1, this.view.w / span));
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
            this.aimed = signAt(this.shops, this.cam, p.x, p.y, (s) => this.signText(s)) ? null : this.people.headNear((p.x - x) / k, (p.y - y) / k, HEAD_TAP / 2 / k);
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
            this.moveCam(clampCam({ k: this.cam.k, x: this.cam.x + dx, y: this.cam.y + dy }, this.view, this.size));
            return;
        }
        // 雙指：兩指距離變化＝縮放，中點移動＝平移
        const before = Math.max(1, Math.hypot(old.x - other.x, old.y - other.y));
        const after = Math.max(1, Math.hypot(now.x - other.x, now.y - other.y));
        const slid = { k: this.cam.k, x: this.cam.x + dx / 2, y: this.cam.y + dy / 2 };
        this.moveCam(zoomAt(slid, after / before, (now.x + other.x) / 2, (now.y + other.y) / 2, this.view, this.size));
    }

    private onEnd(e: EventTouch): void {
        if (!this.fingers.delete(e.getID() ?? 0) || this.fingers.size > 0 || this.moved >= TAP_SLOP) return;
        if (this.aimed) { this.people.tap(this.aimed); return; }
        if (this.people.justPoked) return;
        const p = this.toLocal(e);
        const s = shopAt(this.shops, this.cam, p.x, p.y, (s) => this.signText(s));
        if (s?.spot) this.host.onSpot(s.spot);
    }

    private onCancel(e: EventTouch): void {
        this.fingers.delete(e.getID() ?? 0);
    }

    private onWheel(e: EventMouse): void {
        const p = this.toLocal(e);
        this.moveCam(zoomAt(this.cam, e.getScrollY() > 0 ? 1.12 : 1 / 1.12, p.x, p.y, this.view, this.size));
    }

    /** 靜態天候標記：一批畫在同一個 Graphics；燈光用兩圈淡圓做暈開 */
    private paint(marks: readonly DistrictMark[]): void {
        if (marks.length === 0) return;
        const g = newUiNode('Mood', this.world).addComponent(Graphics);
        for (const m of marks) {
            const color = new Color().fromHEX(m.color);
            for (const [scale, alpha] of m.kind === 'glow' ? [[1, 0.45], [0.55, 1]] : [[1, 1]]) {
                color.a = Math.round(255 * m.alpha * alpha);
                g.fillColor = color;
                g.ellipse(m.x + m.w / 2, m.y + m.h / 2, (m.w / 2) * scale, (m.h / 2) * scale);
                g.fill();
            }
        }
    }

    /** 一塊積木：有圖貼圖，沒圖畫幾何塊；左右翻用水平 -1 倍 */
    private piece(d: DistrictDraw): void {
        const n = newUiNode(d.art ? 'Pic' : 'Shape', this.world);
        n.setPosition(d.flip ? d.x + d.w : d.x, d.y, 0);
        if (d.flip) n.setScale(-1, 1, 1);
        n.getComponent(UITransform)!.setContentSize(d.w, d.h);
        if (d.art) this.picture(n, d.art, d.w, d.h, d.tint);
        else drawDistrictShape(n.addComponent(Graphics), d);
    }

    private picture(n: Node, name: string, w: number, h: number, tint: string | null): void {
        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        if (tint) sp.color = new Color().fromHEX(tint);
        n.getComponent(UITransform)!.setContentSize(w, h);
        this.sprites.push(sp);
        const scope = this.res ??= services().resource.scope('LifeDistrictMap');
        scope.load<Texture2D>(name, 'texture').then((lease) => {
            // 回 null＝範圍已關，貼圖已代為歸還
            if (!lease || !this.isValid || !sp.isValid) return;
            const f = new SpriteFrame();
            f.packable = false; // 不進共用圖集，離開時才能整張釋放
            f.texture = lease.asset;
            this.frames.push(f);
            sp.spriteFrame = f;
        }).catch(() => console.warn(`[LifeMarketMapView] 圖片載入失敗：${name}`));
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
        const { x, y, w, h } = signBox(s, text, this.size);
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

/**
 * LifeCityMapPanel — 城市地圖三層導航面板（大地圖 → 分區 → 景點），Cocos 畫面端
 *
 * 資料來自 life-city-map.<cityId>.json，導航邏輯在 core/life/citymap/LifeCityMap.ts（純邏輯）。
 * 缺美術時用色塊占位；status:'preparing' 的景點顯示「籌備中」，仍可點進景點頁。
 * 能真正切換場景的景點由宿主以 canEnter 判斷，景點頁才出現「前往」鈕。文字全走 i18n（缺譯退回中文預設）。
 */
import { _decorator, Color, Component, Label, Node, resources, Sprite, SpriteFrame, UITransform } from 'cc';
import cityJson from '../../../../resources/data/life-city-map.luoyang.json';
import catalogJson from '../../../../resources/data/life-skill-catalog.json';
import {
    districtsOfWorld, enterDistrict, enterSpot, findSpot, isPreparing, navBack, navStart, resolveSpotAction, spotsInDistrict,
} from '../../../core/life/citymap/LifeCityMap';
import type { CityMapData, CityNavState, CitySpot, CitySpotAction } from '../../../core/life/citymap/LifeCityMap';
import { sceneArtPath } from '../../../core/life/LifeSceneArt';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import type { Translate } from './LifePanelView';

const C_SCRIM = new Color(0, 0, 0, 170);
const C_PANEL = new Color(40, 30, 22, 250);
const C_INNER = new Color(96, 70, 44, 255);
const C_OUTER = new Color(52, 90, 62, 255);
const C_PREP = new Color(84, 84, 92, 255);
const C_BTN = new Color(70, 110, 170, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_GOLD = new Color(255, 214, 120, 255);
const COLS = 4;

interface Area { l: number; r: number; t: number; b: number }

export interface CityMapHost {
    /** 該場景是否能真的切過去（生活層服務認得且有圖） */
    canEnter(sceneId: string): boolean;
    /** 點「前往」：宿主切場景；action 為 practice 時再開該場景的練習面板 */
    onEnter(sceneId: string, action: CitySpotAction): void;
}

const { ccclass } = _decorator;

@ccclass('LifeCityMapPanel')
export class LifeCityMapPanel extends Component {
    private t: Translate = (k) => k;
    private host!: CityMapHost;
    private onClose: () => void = () => undefined;
    private city: CityMapData = cityJson as unknown as CityMapData;
    private st: CityNavState = navStart();
    private content!: Node;
    private w = 1280;
    private h = 720;
    private skillNames: Record<string, string> = {};
    private artPath = '';
    private artSprite: Sprite | null = null;
    private tipLabel: Label | null = null;
    private artToken = 0;

    /** 以中心點定位（LifeUiKit 的節點錨點在左下角，placeBox 吃的是左下角座標）。 */
    private put(n: Node, cx: number, cy: number, w: number, h: number): void {
        placeBox(n, cx - w / 2, cy - h / 2, w, h);
    }

    protected onDestroy(): void {
        this.releaseArt();
    }

    /**
     * 換頁或關閉時先把占位圖的 spriteFrame 拆掉，避免渲染階段讀到已釋放的貼圖（Simple.updateUVs 崩潰）。
     * 場景底圖與 LifeProtoScene 共用同一份 resources 快取，這裡不 release，交給場景切換時釋放。
     */
    private releaseArt(): void {
        this.artToken++;
        if (this.artSprite && this.artSprite.isValid) this.artSprite.spriteFrame = null;
        this.artSprite = null;
        this.artPath = '';
    }

    public static open(parent: Node, t: Translate, host: CityMapHost, onClose: () => void): LifeCityMapPanel {
        const root = newUiNode('LifeCityMapPanel', parent);
        const pui = parent.getComponent(UITransform);
        const w = pui ? pui.width : 1280;
        const h = pui ? pui.height : 720;
        root.getComponent(UITransform)!.setContentSize(w, h);
        root.setPosition(-w * (pui ? pui.anchorX : 0), -h * (pui ? pui.anchorY : 0), 0);
        const panel = root.addComponent(LifeCityMapPanel);
        panel.init(t, host, w, h, () => { if (root.isValid) root.destroy(); onClose(); });
        return panel;
    }

    public init(t: Translate, host: CityMapHost, w: number, h: number, onClose: () => void): void {
        this.t = t;
        this.host = host;
        this.w = w;
        this.h = h;
        this.onClose = onClose;
        for (const s of (catalogJson as unknown as { skills: Array<{ id: string; shortName: string }> }).skills) {
            this.skillNames[s.id] = s.shortName;
        }
        const scrim = makeBox(this.node, 'Scrim', C_SCRIM);
        this.put(scrim, w / 2, h / 2, w, h);
        scrim.on(Node.EventType.TOUCH_END, () => undefined);
        const panel = makeBox(this.node, 'Panel', C_PANEL);
        this.put(panel, w / 2, h / 2, w * 0.8, h * 0.8);
        this.content = newUiNode('Content', this.node);
        this.content.getComponent(UITransform)!.setContentSize(w, h);
        this.content.setPosition(0, 0, 0);
        this.render();
    }

    private tr(key: string, zh: string): string {
        const s = this.t(key);
        return s && s !== key ? s : zh;
    }

    private label(parent: Node, text: string, size: number, color: Color, x: number, y: number, w: number, h: number): void {
        const box = newUiNode('Text', parent);
        this.put(box, x, y, w, h);
        const lb = makeLabel(box, 'Text', size, color);
        fitLabel(lb, w, h, 8);
        lb.string = text;
    }

    private button(name: string, color: Color, text: string, x: number, y: number, w: number, h: number, onTap: () => void): Node {
        const btn = makeBox(this.content, name, color);
        this.put(btn, x, y, w, h);
        const lb = makeLabel(btn, 'Text', 24, C_TEXT);
        fitLabel(lb, w, h, 6);
        lb.string = text;
        btn.on(Node.EventType.TOUCH_END, onTap);
        return btn;
    }

    /** 依導航狀態重畫（節點數量小，直接重建內容層）。面板佔畫面 80%，置中。 */
    private render(): void {
        this.content.destroyAllChildren();
        this.releaseArt();
        const { w, h } = this;
        const left = w * 0.1;
        const right = w * 0.9;
        const bottom = h * 0.1;
        const top = h * 0.9;
        const title = this.st.level === 'world'
            ? `${this.city.name} ${this.tr('life.citymap.title', '城市地圖')}`
            : this.st.level === 'district'
                ? this.city.districts.find(d => d.id === this.st.districtId)?.name ?? ''
                : findSpot(this.city, this.st.spotId ?? '')?.name ?? '';
        this.label(this.content, title, 34, C_GOLD, w / 2, top - 36, w * 0.5, 56);
        this.button('Close', C_CLOSE, this.tr('life.citymap.close', '關閉'), right - 80, top - 36, 130, 56, () => this.onClose());
        if (this.st.level !== 'world') {
            // 返回鈕放在面板左下，不壓左上角的時段鈕
            this.button('Back', C_BTN, this.tr('life.citymap.back', '返回'), left + 80, bottom + 40, 130, 56, () => {
                this.st = navBack(this.st);
                this.render();
            });
        }
        const area = { l: left + 20, r: right - 20, t: top - 80, b: bottom + 90 };
        if (this.st.level === 'world') this.renderWorld(area);
        else if (this.st.level === 'district') this.renderDistrict(area);
        else this.renderSpot(area);
    }

    private grid(i: number, count: number, a: Area): { x: number; y: number; w: number; h: number } {
        const row = Math.floor(i / COLS);
        const rows = Math.ceil(count / COLS);
        const cw = (a.r - a.l) / COLS;
        const rh = Math.min(96, (a.t - a.b) / Math.max(rows, 1));
        return { x: a.l + cw * (i % COLS) + cw / 2, y: a.t - rh / 2 - row * rh, w: cw - 12, h: rh - 10 };
    }

    private renderWorld(a: Area): void {
        const ds = districtsOfWorld(this.city);
        ds.forEach((d, i) => {
            const g = this.grid(i, ds.length, a);
            const tag = d.kind === 'inner' ? this.tr('life.citymap.inner', '城內') : this.tr('life.citymap.outer', '城外');
            this.button(`District_${d.id}`, d.kind === 'inner' ? C_INNER : C_OUTER, `${d.name}\n${tag}`, g.x, g.y, g.w, g.h, () => {
                this.st = enterDistrict(this.city, this.st, d.id);
                this.render();
            });
        });
    }

    private renderDistrict(a: Area): void {
        const spots = spotsInDistrict(this.city, this.st.districtId ?? '');
        spots.forEach((s, i) => {
            const g = this.grid(i, spots.length, a);
            const prep = isPreparing(s);
            const text = prep ? `${s.name}\n${this.tr('life.citymap.preparing', '籌備中')}` : s.name;
            this.button(`Spot_${s.id}`, prep ? C_PREP : C_INNER, text, g.x, g.y, g.w, g.h, () => {
                this.st = enterSpot(this.city, this.st, s.id);
                this.render();
            });
        });
    }

    /** 景點頁：場景圖（缺圖用色塊占位）、區名、狀態、可練技能、置中的「前往」鈕。 */
    private renderSpot(a: Area): void {
        const s: CitySpot | null = findSpot(this.city, this.st.spotId ?? '');
        if (!s) return;
        const cx = (a.l + a.r) / 2;
        const artW = Math.min((a.r - a.l) * 0.6, (a.t - a.b) * 0.5 * (16 / 9));
        const artH = artW * 9 / 16;
        const artY = a.t - artH / 2;
        const art = makeBox(this.content, 'SpotArt', isPreparing(s) ? C_PREP : C_INNER);
        this.put(art, cx, artY, artW, artH);
        this.loadArt(art, s.sceneId);
        const district = this.city.districts.find(d => d.id === s.district);
        let y = artY - artH / 2 - 28;
        const status = isPreparing(s) ? this.tr('life.citymap.preparing', '籌備中') : '';
        this.label(this.content, `${district ? district.name : ''}${status ? '　' + status : ''}`, 24, C_GOLD, cx, y, a.r - a.l, 40);
        y -= 40;
        if (isPreparing(s)) {
            this.label(this.content, this.tr('life.citymap.preparingHint', '這裡還在整修，之後再來看看。'), 22, C_TEXT, cx, y, a.r - a.l, 36);
            y -= 38;
        }
        if (s.skills.length > 0) {
            const names = s.skills.map(k => this.skillNames[k] || k).join('、');
            this.label(this.content, `${this.tr('life.citymap.skills', '可練技能')}：${names}`, 22, C_TEXT, cx, y, a.r - a.l, 40);
        }
        if (this.host.canEnter(s.sceneId)) {
        }
        this.tipLabel = null;
        this.button('Enter', C_BTN, this.tr('life.citymap.enter', '前往'), cx, a.b + 20, 220, 64, () => {
            const act = resolveSpotAction(s, this.host.canEnter(s.sceneId));
            if (act === 'preparing') {
                if (!this.tipLabel) {
                    const box = newUiNode('Tip', this.content);
                    this.put(box, cx, a.b + 80, a.r - a.l, 36);
                    this.tipLabel = makeLabel(box, 'Text', 22, C_GOLD);
                    fitLabel(this.tipLabel, a.r - a.l, 36, 8);
                }
                this.tipLabel.string = this.tr('life.citymap.preparing', '籌備中');
                return;
            }
            this.onClose();
            this.host.onEnter(s.sceneId, act);
        });
    }

    /** 場景圖存在就貼上，缺圖保留色塊占位；換頁時由 releaseArt 釋放。 */
    private loadArt(box: Node, sceneId: string): void {
        const path = sceneArtPath(sceneId);
        if (!path) return;
        const token = ++this.artToken;
        resources.load(path, SpriteFrame, (err, frame) => {
            if (err || !frame) return;
            if (!this.isValid || !box.isValid || token !== this.artToken) return;
            this.artPath = path;
            const sp = box.getComponent(Sprite);
            if (!sp) return;
            this.artSprite = sp;
            sp.spriteFrame = frame;
            sp.color = new Color(255, 255, 255, 255);
        });
    }
}

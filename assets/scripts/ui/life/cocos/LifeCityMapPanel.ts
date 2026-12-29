/**
 * LifeCityMapPanel — 城市地圖三層導航面板（大地圖 → 分區 → 景點），Cocos 畫面端
 *
 * 資料來自 life-city-map.<cityId>.json，導航邏輯在 core/life/citymap/LifeCityMap.ts（純邏輯）。
 * 缺美術時用色塊占位；status:'preparing' 的景點顯示「籌備中」，仍可點進景點頁。
 * 能真正切換場景的景點由宿主以 canEnter 判斷，景點頁才出現「前往」鈕。文字全走 i18n（缺譯退回中文預設）。
 */
import { mapFillerExcluded } from './LifeCityAbsent';
import shopNamesJson from '../../../../resources/data/life-shop-names.json';
import { parseShopNames, shopTitleOf } from '../LifeShopNameModel';
import { _decorator, Color, Component, Graphics, Label, Node, resources, Sprite, SpriteFrame, UITransform } from 'cc';
import cityJson from '../../../../resources/data/life-city-map.luoyang.json';
import catalogJson from '../../../../resources/data/life-skill-catalog.json';
import districtsJson from '../../../../resources/data/life-districts.json';
import areasJson from '../../../../resources/data/life-city-map-areas.json';
import { findSpot, isPreparing, jumpToSpot, navStart, resolveSpotAction } from '../../../core/life/citymap/LifeCityMap';
import { CITY_ZONES, fitMap, spotsInZone } from '../../../core/life/citymap/LifeCityZones';
import type { CityMapData, CityNavState, CitySpot, CitySpotAction } from '../../../core/life/citymap/LifeCityMap';
import { sceneArtPath } from '../../../core/life/LifeSceneArt';
import { ArtRefKeeper } from '../ArtRefKeeper';
import { LifeMarketMapView } from './LifeMarketMapView';
import { districtSeasonOfIndex } from '../DistrictAssembly';
import { districtSceneOf } from '../DistrictScenes';
import { liveDistrictMood } from '../DistrictMood';
import type { DistrictMoodId, DistrictMoodSpec } from '../DistrictMood';
import { hallDaypartOf } from '../../../core/systems/HallTheme';
import moodsJson from '../../../../resources/data/district/moods.json';
import hallThemeJson from '../../../../resources/data/hall-map/hall-theme.json';
import { DISTRICT_PEOPLE_MAX } from '../DistrictAssembly';
import type { DistrictScene, DistrictSeason } from '../DistrictAssembly';
import { mapWeatherEffects, mountMapWeather } from './LifeMapWeather';
import { fullBleedSide } from '../../core/FullBleedInsets';
import type { MapWeatherState } from './LifeMapWeather';
import type { MapCam } from '../LifeMarketMapModel';
import type { LifeSlot } from '../../../core/life/types';
import { doingText, inDistrict, MOOD_EMOTE, placePins, placeSignature } from '../LifeLayerModel';
import type { LayerPerson, LifeDistrict, ZoneRect } from '../LifeLayerModel';
import { RADIAL_MENU_MAX_SEC } from '../LifeRadialMenuModel';
import { qheadCast } from './LifeCityQHeadLayer';
import { showLifeHeadBubble } from './LifeHeadBubble';
import { lifeColor, personCard, plateText, qHeadPath, roundHead, roundPlate } from './LifeLayerUi';
import { LifeRadialMenuHost, RADIAL_ZH } from './LifeRadialMenuHost';
import { DuelSparPanel } from './DuelSparPanel';
import { PREVIEW } from 'cc/env';
import { deployableCandidates, sparCandidateNow, sparTranslate } from './DuelSparLaunch';
import { qDuelEnabled, runSparFlow, sparWriteBack, type SparSourceGeneral } from '../../../core/life/duel/DuelSparFlow';
import { services } from '../../../core/managers/ServiceLoader';
import { MaterialPlate } from '../../components/MaterialPlate';
import { fitButtonLabel, fitLabel, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import { theaterBadge } from './LifeTheaterBadge';
import { findButtonSize, layoutFindButton, unitOf } from '../LifeFindButtonLayout';
import { pinArea, portraitPlateFontPx, portraitZonePlates } from '../LifeCityMapPlates';
import type { Translate } from './LifePanelView';
import { isLineBlockedFor } from '../../../core/systems/AdultGate';

/** doingText 的中文後備；{0}＝地點 */
const DOING_ZH: Readonly<Record<string, string>> = {
    'life.layers.doing.sleep': '在{0}睡覺',
    'life.layers.doing.train': '在{0}練功',
    'life.layers.doing.drink': '在{0}喝酒',
    'life.layers.doing.read': '在{0}看書',
    'life.layers.doing.tea': '在{0}喝茶',
    'life.layers.doing.idle': '在{0}閒晃',
    'life.layers.doing.quarrel': '在{0}跟人鬥嘴',
    'life.layers.doing.reconcile': '在{0}跟人和好',
};

const C_SCRIM = lifeColor('lifeInk', 170);
const C_PANEL = lifeColor('lifeTealDeep', 250);
const C_INNER = lifeColor('lifeTeal');
const C_PREP = lifeColor('lifeGrayDeep');
const C_BTN = lifeColor('lifeTeal');
const C_CLOSE = lifeColor('lifeCoral');
const C_TEXT = lifeColor('lifeWhite');
const C_GOLD = lifeColor('lifeMist');
const C_PLATE = lifeColor('lifeTealDeep', 240);
const C_HERE = lifeColor('lifeCoral');
const C_PARCHMENT = lifeColor('lifeWhite');
const C_CLEAR = lifeColor('lifeWhite', 0);

/** 第一、二層重要武將多久看一次有沒有換地點 */
const PEOPLE_CHECK_SEC = 1;
/** 城市圖季節序（0 春起）→ 積木染色 */

const DISTRICTS = (districtsJson as unknown as { districts: LifeDistrict[] }).districts;

interface Area { l: number; r: number; t: number; b: number }

export interface CityMapHost {
    /** 玩家的城名（地圖標題）；分區與景點資料各城共用 */
    cityName(): string;
    /** 該場景是否能真的切過去（生活層服務認得且有圖） */
    canEnter(sceneId: string): boolean;
    /** 點「前往」：宿主切場景；action 為 practice 時再開該場景的練習面板 */
    onEnter(sceneId: string, action: CitySpotAction): void;
    /** 標題列右邊的錢數；沒給就不顯示 */
    money?(): string;
    /** 全城圖與市井街的天氣跟哪個季節、出身地走；沒給就不畫天氣 */
    weather?(): MapWeatherState;
    /** 第一、二層的重要武將；沒給就不畫 */
    layer?: CityLayerHost;
}

export interface CityLayerHost {
    people(): LayerPerson[];
    slot(): LifeSlot;
    /** 絕對季序：街上補位人選的種子 */
    seasonSeq(): number;
    /** 圓形選單需要的翻譯與真實編號 */
    t(key: string, ...args: string[]): string;
    realIdOf(id: string): string;
    /** 聊天：宿主接手（會先關掉地圖）回 true；不在名單的人回 false */
    chat(id: string): boolean;
    /** 開此人的人生檔案；沒給就不放鈕 */
    openFile?(id: string): void;
    /** 有戲可看的人（生活 id）與點了泡泡之後；沒給就不放 */
    showLeads?: () => string[];
    watchShow?: (id: string) => void;
    /** 首訪找人中為 true：圓形選單不放送禮（見 LifeRadialMenuDeps.giftHidden） */
    giftHidden?: () => boolean;
}

const { ccclass } = _decorator;

@ccclass('LifeCityMapPanel')
export class LifeCityMapPanel extends Component {
    private t: Translate = (k) => k;
    private readonly shopNames = parseShopNames(shopNamesJson);
    private host!: CityMapHost;
    private onClose: () => void = () => undefined;
    private city: CityMapData = cityJson as unknown as CityMapData;
    private st: CityNavState = navStart();
    private zoneId = '';
    private content!: Node;
    private w = 1280;
    private h = 720;
    private skillNames: Record<string, string> = {};
    private artPath = '';
    private artSprites: Sprite[] = [];
    private tipLabel: Label | null = null;
    private artToken = 0;
    /** 市井區地圖看到哪裡；進景點再回來時接著看 */
    private marketCam: MapCam | null = null;
    /** marketCam 是哪一區的 */
    private camZone = '';
    private market: LifeMarketMapView | null = null;
    private radial: LifeRadialMenuHost | null = null;
    private sparPanel: DuelSparPanel | null = null;
    private card: Node | null = null;
    private peopleSig = '';
    private peopleClock = 0;
    /** 自己借的場景圖：紙底與地圖留到關閉，景點圖只留目前和上一張（每張 1280x720 約 3.7 MB） */
    private readonly artRefs = new ArtRefKeeper<SpriteFrame>(2);

    /** 以中心點定位（LifeUiKit 的節點錨點在左下角，placeBox 吃的是左下角座標）。 */
    private put(n: Node, cx: number, cy: number, w: number, h: number): void {
        placeBox(n, cx - w / 2, cy - h / 2, w, h);
    }

    protected update(dt: number): void {
        const menu = this.radial;
        if (menu?.isOpen) menu.tick(dt, false, this.w, this.h);
        // 選單收掉，下方狀態卡一起收
        if (this.market && this.card && menu && !menu.isOpen) this.closeCard();
        if (this.st.level !== 'world' || !this.host?.layer) return;
        this.peopleClock += dt;
        if (this.peopleClock < PEOPLE_CHECK_SEC) return;
        this.peopleClock = 0;
        if (placeSignature(this.host.layer.people()) !== this.peopleSig) this.render();
    }

    protected onDestroy(): void {
        this.disposeSpar();
        this.radial?.close();
        this.releaseArt();
        this.artRefs.releaseAll();
    }

    /**
     * 換頁或關閉時先把占位圖的 spriteFrame 拆掉，避免渲染階段讀到已釋放的貼圖（Simple.updateUVs 崩潰）。
     * 場景底圖與 LifeProtoScene 共用同一份 resources 快取，這裡不 release，交給場景切換時釋放。
     */
    private releaseArt(): void {
        this.artToken++;
        for (const sp of this.artSprites) if (sp.isValid) sp.spriteFrame = null;
        this.artSprites = [];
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

    /** 關閉（與右上「關閉」鈕同一段邏輯：拆節點並通知外面） */
    public close(): void {
        this.disposeSpar();
        this.onClose();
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

    /** 景點名＝玩家進店標題（同一支 shopTitleOf；缺 life.scene 譯鍵時退回地圖資料的名字） */
    private spotTitleOf(sceneId: string, fallback: string): string {
        return shopTitleOf(this.shopNames, sceneId, services().i18n.currentLocale, this.tr(`life.scene.${sceneId}`, fallback));
    }

    /** 分區名走翻譯鍵 life.citymap.district.<id>；缺鍵或空字串退回城市地圖 json 的 name */
    private districtTitleOf(d: { id: string; name: string }): string {
        return this.tr(`life.citymap.district.${d.id}`, d.name);
    }

    private label(parent: Node, text: string, size: number, color: Color, x: number, y: number, w: number, h: number): void {
        const box = newUiNode('Text', parent);
        this.put(box, x, y, w, h);
        const lb = makeLabel(box, 'Text', size, color);
        fitLabel(lb, w, h, 8);
        lb.string = text;
    }

    private button(name: string, color: Color, text: string, x: number, y: number, w: number, h: number, onTap: () => void, fontPx = 0): Node {
        const btn = makeBox(this.content, name, color);
        this.put(btn, x, y, w, h);
        const lb = makeLabel(btn, 'Text', fontPx || 24, C_TEXT);
        // fontPx 有給就用固定字級（直式名牌），否則依按鈕高自動定字級
        if (fontPx) fitLabel(lb, w, h, 0);
        else fitButtonLabel(lb, w, h, 24, 6);
        lb.string = text;
        btn.on(Node.EventType.TOUCH_END, onTap);
        return btn;
    }

    /** 依導航狀態重畫（節點數量小，直接重建內容層）。大地圖滿版，分區與景點用置中面板。 */
    private render(): void {
        this.radial?.close();
        this.card = null;
        this.market = null;
        this.content.destroyAllChildren();
        this.releaseArt();
        const open = this.st.level === 'district' ? this.openDistrict(this.zoneId) : null;
        if (open) {
            this.renderDistrictMap(open.district, open.scene);
            return;
        }
        if (this.st.level !== 'spot') {
            this.st = navStart();
            this.renderWorld();
            return;
        }
        const { w, h } = this;
        const pw = w * (h > w ? 0.96 : 0.8);
        const left = (w - pw) / 2;
        const right = left + pw;
        const bottom = h * 0.1;
        const top = h * 0.9;
        const scrim = makeBox(this.content, 'Panel', C_PANEL);
        this.put(scrim, w / 2, h / 2, pw, h * 0.8);
        const titleSpot = findSpot(this.city, this.st.spotId ?? '');
        const title = titleSpot ? this.spotTitleOf(titleSpot.sceneId, titleSpot.name) : '';
        this.label(this.content, title, 34, C_GOLD, w / 2, top - 36, pw * 0.5, 56);
        this.button('Close', C_CLOSE, this.tr('life.citymap.close', '關閉'), left + 74, top - 36, 120, 56, () => this.onClose());
        // 返回固定在右上
        this.button('Back', C_BTN, this.tr('life.citymap.back', '返回'), right - 74, top - 36, 120, 56, () => {
            this.st = { level: 'district', districtId: null, spotId: null };
            this.render();
        });
        const area = { l: left + 12, r: right - 12, t: top - 80, b: bottom + 90 };
        this.renderSpot(area);
    }

    private zoneName(id: string): string {
        return this.tr(`life.citymap.zone.${id}`, CITY_ZONES.find(z => z.id === id)?.zh ?? id);
    }

    /** 大地圖：城市圖滿版、七區整塊可點、名牌寫幾處、市井區標「你在這裡」 */
    private renderWorld(): void {
        const { w, h } = this;
        const portrait = h > w;
        const barH = h * (portrait ? 0.09 : 0.13);
        const paper = makeBox(this.content, 'Paper', C_PARCHMENT);
        this.put(paper, w / 2, h / 2, w, h);
        this.loadArt(paper, 'life/scenes/city_map_paper/spriteFrame', true);
        const cfg = portrait ? areasJson.portrait : areasJson.landscape;
        const size = fitMap(cfg.imageWidth, cfg.imageHeight, w, h - barH);
        const x0 = (w - size.w) / 2;
        const y0 = (h - barH - size.h) / 2;
        const art = makeBox(this.content, 'MapArt', C_PARCHMENT);
        this.put(art, w / 2, y0 + size.h / 2, size.w, size.h);
        this.loadArt(art, `life/scenes/city_map_${portrait ? 'p' : 'l'}/spriteFrame`, true);
        mountMapWeather(this.content, this.weatherEffects(), w, h); // 蓋在地圖上，名牌、人頭、按鈕在它上面

        const plateH = Math.max(32, Math.min(size.w, size.h) * 0.06);
        const plates: Node[] = [];
        // 直式：名牌字固定級數、寬度依字寬（LifeCityMapPlates），不再靠縮字
        const fontPx = portrait ? portraitPlateFontPx(w, h) : 0;
        // 底部是全城提示條與找人鈕，名牌要在它們上面
        const find = layoutFindButton(w, h);
        const bandTop = find.y + h / 2 + find.h + 8 * unitOf(w, h);
        const specs = portrait ? portraitZonePlates(cfg.areas, { x0, y0, w: size.w, h: size.h },
            (id) => `${this.zoneName(id)} ${this.tr('life.citymap.count', '{0} 處').replace('{0}', String(spotsInZone(this.city, id).length))}`,
            this.tr('life.citymap.here', '你在這裡'), fontPx, bandTop) : [];
        const headD = Math.min(size.w, size.h) * (portrait ? 0.1 : 0.09);
        const rects: { id: string; x: number; y: number; w: number; h: number }[] = [];
        let pinD = headD;
        for (const z of cfg.areas) {
            const cx = x0 + (z.x + z.w / 2) * size.w;
            const zy = y0 + z.y * size.h;
            // 靠邊的區，名牌往內收，不超出地圖
            const inMap = (half: number): number => Math.min(x0 + size.w - half - 8, Math.max(x0 + half + 8, cx));
            const zh = z.h * size.h;
            const open = (): void => {
                this.zoneId = z.id;
                this.st = { level: 'district', districtId: null, spotId: null };
                this.render();
            };
            this.button(`Zone_${z.id}`, C_CLEAR, '', cx, zy + zh / 2, z.w * size.w, zh, open);
            const zone = { x: x0 + z.x * size.w, y: zy, w: z.w * size.w, h: zh };
            const addPins = (name: { cx: number; cy: number; w: number; h: number }, here: { cy: number; h: number } | null): void => {
                const area = pinArea(zone, name, here, headD);
                rects.push({ id: z.id, x: area.x, y: area.y, w: area.w, h: area.h });
                pinD = Math.min(pinD, area.d);
            };
            if (portrait) {
                for (const p of specs) {
                    if (p.key !== `Plate_${z.id}` && !(p.key === 'Here' && z.id === 'mkt')) continue;
                    plates.push(this.button(p.key, p.key === 'Here' ? C_HERE : C_PLATE, p.text, p.cx, p.cy, p.w, p.h, open, fontPx));
                }
                addPins(specs.filter((p) => p.key === `Plate_${z.id}`)[0], z.id === 'mkt' ? specs.filter((p) => p.key === 'Here')[0] : null);
                continue;
            }
            const count = spotsInZone(this.city, z.id).length;
            const text = `${this.zoneName(z.id)} ${this.tr('life.citymap.count', '{0} 處').replace('{0}', String(count))}`;
            const name = { cx: inMap(plateH * 2.5), cy: Math.max(zy + plateH * 0.7, bandTop + plateH / 2), w: plateH * 5, h: plateH };
            plates.push(this.button(`Plate_${z.id}`, C_PLATE, text, name.cx, name.cy, name.w, name.h, open));
            const here = z.id === 'mkt' ? { cy: zy + zh - plateH * 0.5, h: plateH } : null;
            if (here) {
                plates.push(this.button('Here', C_HERE, this.tr('life.citymap.here', '你在這裡'), inMap(plateH * 1.8), here.cy, plateH * 3.6, here.h, open));
            }
            addPins(name, here);
        }

        this.renderPins(rects, pinD);

        this.topBar(barH, () => this.onClose(), `${this.host.cityName()}${this.tr('life.citymap.citySuffix', '城')}`);
        if (this.host.layer) {
            const count = this.text('life.layers.city_count', '{0} 位武將在城中', String(this.people().length));
            // 分兩行：擠在一行會被自動縮字，看起來扁
            const pill = this.bottomPill(count);
            const first = pill.node.getChildByName('Text')!;
            first.setPosition(first.position.x, pill.h * 0.18 - first.getComponent(UITransform)!.height / 2, 0);
            plateText(pill.node, this.tr('life.layers.tap_head', '點人頭'), Math.round(pill.h * 0.24), 'lifeInk', 0, -pill.h * 0.2, pill.w * 0.92, pill.h * 0.34);
        }
    }

    private weatherEffects(): ReturnType<typeof mapWeatherEffects> {
        const state = this.host.weather?.();
        return state ? mapWeatherEffects(state, new Date(), typeof location === 'undefined' ? null : location.search) : [];
    }

    /** 頭一律用現有 Q 版大頭 */
    private people(): LayerPerson[] {
        return (this.host.layer?.people() ?? []).map((p) => ({ ...p, avatar: qHeadPath(p.realId, p.avatar) }));
    }

    private cardSize(): { w: number; h: number } {
        const { w, h } = this;
        return { w: w * (h > w ? 0.86 : 0.4), h: findButtonSize(w, h).h * 1.6 };
    }

    private closeCard(): void {
        if (this.card?.isValid) this.card.destroy();
        this.card = null;
    }

    /** 帶參數的整句；缺譯用中文後備 */
    private text(key: string, zh: string, ...args: string[]): string {
        const s = this.host.layer?.t(key, ...args) ?? key;
        return s && s !== key ? s : args.reduce((acc, v, i) => acc.replace(`{${i}}`, v), zh);
    }

    private doingOf(p: LayerPerson): string {
        return doingText(p.activity, p.place, (k, ...a) => this.text(k, DOING_ZH[k], ...a));
    }

    /** 左下的圓角長條（右邊留給找人鈕）；回傳節點與寬高 */
    private bottomPill(text: string): { node: Node; w: number; h: number } {
        const find = findButtonSize(this.w, this.h);
        const margin = find.h * 0.23;
        const w = Math.max(this.w * 0.4, this.w - find.w - margin * 4);
        const h = find.h * 0.9;
        const node = roundPlate(this.content, 'BottomPill', w, h, 'lifeWhite', 'lifeMist');
        node.setPosition(margin + w / 2, margin + h / 2, 0);
        plateText(node, text, Math.round(h * 0.3), 'lifeInk', 0, h * 0.08, w * 0.92, h * 0.5);
        return { node, w, h };
    }

    /** 不走動的小人頭；點了在旁邊顯示名字與正在做什麼，再點一次收起 */
    private renderPins(rects: readonly ZoneRect[], d: number): void {
        const people = this.people();
        this.peopleSig = placeSignature(people);
        let openId = '';
        const leads = this.host.layer?.watchShow ? this.host.layer.showLeads?.() ?? [] : [];
        for (const pin of placePins(people, rects, d)) {
            const p = pin.person;
            const head = roundHead(this.content, `Pin_${p.id}`, d, p.avatar, p.female);
            head.setPosition(pin.x, pin.y, 0);
            const tail = newUiNode('Tail', head).addComponent(Graphics);
            tail.fillColor = lifeColor(p.female ? 'lifeCoral' : 'lifeTeal');
            tail.moveTo(-d * 0.16, -d * 0.46);
            tail.lineTo(d * 0.16, -d * 0.46);
            tail.lineTo(0, -d * 0.7);
            tail.close();
            tail.fill();
            if (leads.indexOf(p.id) >= 0) {
                const u = unitOf(this.w, this.h);
                theaterBadge(head, this.tr('life.theater.has_show', '有戲'), d / 2 + 23 * u, u, () => this.host.layer?.watchShow?.(p.id));
            }
            head.on(Node.EventType.TOUCH_START, () => undefined);
            head.on(Node.EventType.TOUCH_END, () => {
                const again = openId === p.id && !!this.card?.isValid;
                this.closeCard();
                openId = p.id;
                if (again) return;
                const size = this.cardSize();
                const cx = Math.max(size.w / 2 + 4, Math.min(this.w - size.w / 2 - 4, pin.x));
                const above = pin.y + d / 2 + size.h / 2 + 4;
                this.card = personCard(this.content, { name: p.name, doing: this.doingOf(p), avatar: p.avatar, female: p.female, activity: p.activity, mood: p.mood ? MOOD_EMOTE[p.mood] : null }, size.w, size.h);
                this.card.setPosition(cx, above + size.h / 2 < this.h * 0.9 ? above : pin.y - d / 2 - size.h / 2 - 4, 0);
            });
        }
    }

    /** 這一區有拼裝畫面就回它；沒有排列資料或沒開放的區走清單面板 */
    private openDistrict(zoneId: string): { district: LifeDistrict; scene: DistrictScene } | null {
        const district = DISTRICTS.find((d) => d.zoneId === zoneId && d.ready);
        const scene = district ? districtSceneOf(zoneId) : null;
        return district && scene ? { district, scene } : null;
    }

    /** 分區地圖（市井、軍營、住宅共用）：可拖曳縮放；點建築進景點頁，點小人開圓形選單與狀態卡 */
    private renderDistrictMap(district: LifeDistrict, scene: DistrictScene): void {
        const { w, h } = this;
        // 換了區，鏡頭從頭看
        if (this.camZone !== district.zoneId) { this.marketCam = null; this.camZone = district.zoneId ?? ''; }
        const barH = h * (h > w ? 0.09 : 0.13);
        // 底下留一個找人鈕的高度，地圖可以推上來，右下角的建築才點得到
        const padBottom = findButtonSize(w, h).h;
        const all = this.people();
        const here = all.filter((p) => inDistrict(district, p.sceneId) && !!p.avatar).slice(0, DISTRICT_PEOPLE_MAX);
        const layer = this.host.layer;
        // 底部導覽條：全城 ▸ 商店街＋看到哪一段
        const nav = this.bottomPill(`${this.tr('life.layers.whole_city', '全城')} ▸ ${this.tr(district.titleKey, district.zh)}`);
        const track = nav.w * 0.8;
        const bar = newUiNode('Track', nav.node).addComponent(Graphics);
        const onScroll = (from: number, size: number): void => {
            if (!bar.isValid) return;
            bar.clear();
            bar.fillColor = lifeColor('lifeGray');
            bar.roundRect(-track / 2, -nav.h * 0.3, track, nav.h * 0.12, nav.h * 0.06);
            bar.fill();
            bar.fillColor = lifeColor('lifeTeal');
            bar.roundRect(-track / 2 + track * from, -nav.h * 0.3, track * size, nav.h * 0.12, nav.h * 0.06);
            bar.fill();
        };
        this.market = LifeMarketMapView.mount(this.content, { w, h: h - barH, cam: this.marketCam, padBottom }, {
            tr: (k, zh) => this.tr(k, zh),
            scene,
            season: this.districtSeason(),
            mood: this.districtMood(),
            weather: this.weatherEffects(),
            spot: (id) => {
                const s = findSpot(this.city, id);
                return s ? { name: this.spotTitleOf(s.sceneId, s.name), preparing: isPreparing(s) } : null;
            },
            onSpot: (id) => {
                this.st = jumpToSpot(this.city, id);
                this.render();
            },
            onCam: (cam) => { this.marketCam = cam; },
            onScroll,
            heads: layer ? {
                people: here.map((p) => ({ id: p.id, path: p.avatar!.replace(/\/texture$/, ''), h: 1.35, female: p.female, name: { key: '', zh: p.name } })),
                elsewhere: all.map((p) => p.realId).concat(all.map((p) => p.id), mapFillerExcluded()),
                fillSeed: `${layer.seasonSeq()}|${layer.slot()}|${district.zoneId}`,
                slot: layer.slot(),
            } : undefined,
            onPerson: layer ? (id, at) => this.openPerson(id, at, here.find((p) => p.id === id) ?? null, barH) : undefined,
        });
        nav.node.setSiblingIndex(this.content.children.length - 1); // 蓋在街景上
        this.topBar(barH, () => {
            this.st = navStart();
            this.render();
        }, this.tr(district.titleKey, district.zh));
    }

    /** 季節同街景、雨同天氣粒子、夜同大廳的時辰判斷 */
    private districtMood(): DistrictMoodSpec | null {
        return liveDistrictMood(moodsJson as unknown as Record<DistrictMoodId, DistrictMoodSpec>, {
            winter: this.districtSeason() === 'winter',
            night: hallDaypartOf(new Date().getHours(), hallThemeJson.night) === 'night',
            rain: this.weatherEffects().indexOf('rain') >= 0,
        });
    }

    private districtSeason(): DistrictSeason {
        return districtSeasonOfIndex(this.host.weather?.().seasonIndex ?? 1);
    }

    private openPerson(id: string, at: { x: number; y: number; r: number; root: Node }, person: LayerPerson | null, barH: number): void {
        const layer = this.host.layer!;
        const { w, h } = this;
        const cast = person ? null : qheadCast(id);
        const name = person ? person.name : cast ? this.tr(cast.name.key, cast.name.zh) : '';
        if (!name) return;
        this.closeCard();
        this.radial ??= this.buildRadial(layer);
        const size = this.cardSize();
        // 讓開右下的找人鈕（含它的下緣留白）
        const bottom = findButtonSize(w, h).h * 1.35;
        this.radial.open(id, { w, h, headX: at.x, headY: at.y - h / 2, headR: at.r, bottom: Math.round(bottom + size.h), top: Math.round(barH) });
        this.market?.standPerson(id, RADIAL_MENU_MAX_SEC);
        // 狀態卡放在找人鈕上面；選單收掉時一起收
        this.card = personCard(this.content, {
            name,
            doing: person ? this.doingOf(person) : this.doingOf({ activity: 'idle', place: this.zoneName(this.zoneId) } as LayerPerson),
            avatar: person ? person.avatar : cast ? `${cast.path}/texture` : null,
            female: person ? person.female : !!cast?.female,
            activity: person?.activity,
            mood: person?.mood ? MOOD_EMOTE[person.mood] : null,
        }, size.w, size.h);
        this.card.setPosition(w / 2, bottom + size.h / 2, 0);
    }

    private buildRadial(layer: CityLayerHost): LifeRadialMenuHost {
        const center = newUiNode('LayerMenu', this.node);
        center.setPosition(this.w / 2, this.h / 2, 0);
        return new LifeRadialMenuHost({
            parent: center,
            t: (key, ...args) => {
                const text = layer.t(key, ...args);
                return text && text !== key ? text : args.reduce((acc, v, i) => acc.replace(`{${i}}`, v), RADIAL_ZH[key] ?? '');
            },
            realIdOf: (id) => layer.realIdOf(id),
            onChat: (id) => { if (!layer.chat(id)) this.market?.pokePerson(id); },
            giftHidden: layer.giftHidden,
            onFile: layer.openFile ? (id) => layer.openFile?.(id) : undefined,
            perform: (id) => { this.market?.pokePerson(id); },
            onDuelSpar: qDuelEnabled(PREVIEW, typeof location === 'undefined' ? '' : location.search) ? (id) => this.startSpar(layer, id) : undefined,
            say: (id, text) => {
                const head = this.market?.personRoot(id);
                if (head && !isLineBlockedFor(layer.realIdOf(id), text)) showLifeHeadBubble(head.root, id, text, head.tall + 4);
            },
        });
    }

    /** ?qduel=1：圓形選單「切磋」→單挑流程。回傳 false＝無法開（對手不在名冊或沒有可派武將），由選單退回原本的切磋。 */
    private startSpar(layer: CityLayerHost, lifeId: string): boolean {
        const s = services().session;
        const oppReal = layer.realIdOf(lifeId);
        const oppSrc = s.roster.find((g) => g.id === oppReal) as SparSourceGeneral | undefined;
        if (!oppSrc) return false;
        const own = deployableCandidates().filter((c) => c.general.id !== oppReal);
        if (own.length === 0) return false;
        const opp = sparCandidateNow(oppSrc);
        const t = sparTranslate;
        if (!this.sparPanel) this.sparPanel = new DuelSparPanel(this.node, t);
        const panel = this.sparPanel;
        let seed = 0;
        void runSparFlow({
            view: panel.view(),
            runner: panel.runner,
            own,
            opp,
            quota: { consume: () => s.consumeDuelInteraction() },
            quarter: s.currentSeasonIndex,
            atArena: false,
            affinityOf: (ownId) => s.pairAffinity(ownId, oppReal),
            seedFor: () => (seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0),
            t,
            onCompleted: (ownId) => s.recordCityActivity(null, 'general', 'sparring', ownId, ownId === s.leadGeneralId),
        }).then(async (o) => {
            // 寫回：好感走既有 applyFriendshipAction（含每季上限）；輕傷走任務服務的受傷期（同 requestId 冪等）
            const wb = sparWriteBack(o);
            if (!wb.friendship && !wb.injure) return;
            if (wb.friendship) s.applyFriendshipAction('life_auto_greet', oppReal);
            if (wb.injure) {
                await s.missionService?.injureGeneral({ requestId: `duel:${seed}:${s.currentSeasonIndex}`, generalId: wb.injure.generalId, seasons: wb.injure.seasons });
            }
            if (s.hasSaveService) await s.save();
        }).catch(() => undefined);
        return true;
    }

    /** 離開大街或銷毀：放掉切磋的彈窗與演出，流程以 null 結束。 */
    private disposeSpar(): void {
        this.sparPanel?.destroy();
        this.sparPanel = null;
    }

    /** 浮在畫面上的標籤：左上地名與時辰、右上圓形返回鈕；有錢數就排在第二列 */
    private topBar(barH: number, onBack: () => void, title: string): void {
        const { w, h } = this;
        const ch = barH * 0.5;
        const d = barH * 0.72;
        const y = h - barH / 2;
        const chip = (name: string, text: string, left: number, cy: number, cw: number): void => {
            const n = roundPlate(this.content, name, cw, ch, 'lifeWhite', 'lifeMist');
            n.setPosition(left + cw / 2, cy, 0);
            plateText(n, text, Math.round(ch * 0.42), 'lifeInk', 0, 0, cw * 0.86, ch);
            MaterialPlate.attach(n, { material: 'porcelain', kind: 'capsule' }); // 和大廳頂列同一種白瓷
            n.on(Node.EventType.TOUCH_START, () => undefined);
        };
        const gap = w * 0.02;
        const side = Math.max(gap, fullBleedSide()); // 背景鋪滿時兩端讓出瀏海；開關沒開就是 gap
        const cw = Math.min(w * 0.34, barH * 2.6);
        chip('PlaceChip', title, side, y, cw);
        const slot = this.host.layer?.slot();
        if (slot !== undefined) chip('TimeChip', this.text(`life.panel.slot.${slot - 1}`, ''), side + gap + cw, y, cw * 0.72);
        const money = this.host.money?.() ?? '';
        if (money) {
            // 放得下就和地名、時辰同一排，放不下才換第二排
            const mw = Math.min(w * 0.62, barH * 4);
            const left = side + gap * 2 + cw * 1.72;
            const oneRow = left + mw <= w - d - side - gap;
            chip('MoneyChip', money.replace('\n', '　'), oneRow ? left : side, oneRow ? y : y - ch * 1.15, mw);
        }

        const back = newUiNode('Close', this.content);
        const ui = back.getComponent(UITransform)!;
        ui.setAnchorPoint(0.5, 0.5);
        ui.setContentSize(d, d);
        back.setPosition(w - d / 2 - side, y, 0);
        const g = back.addComponent(Graphics);
        g.fillColor = lifeColor('lifeBlue');
        g.strokeColor = lifeColor('lifeWhite');
        g.lineWidth = Math.max(3, d * 0.06);
        g.circle(0, 0, d / 2);
        g.fill();
        g.stroke();
        plateText(back, '↩', Math.round(d * 0.55), 'lifeWhite', 0, 0, d, d);
        back.on(Node.EventType.TOUCH_START, () => undefined);
        back.on(Node.EventType.TOUCH_END, onBack);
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
        this.loadArt(art, sceneArtPath(s.sceneId));
        const district = this.city.districts.find(d => d.id === s.district);
        let y = artY - artH / 2 - 28;
        const status = isPreparing(s) ? this.tr('life.citymap.preparing', '籌備中') : '';
        this.label(this.content, `${district ? this.districtTitleOf(district) : ''}${status ? '　' + status : ''}`, 24, C_GOLD, cx, y, a.r - a.l, 40);
        y -= 40;
        if (isPreparing(s)) {
            this.label(this.content, this.tr('life.citymap.preparingHint', '這裡還在整修，之後再來看看。'), 22, C_TEXT, cx, y, a.r - a.l, 36);
            y -= 38;
        }
        if (s.skills.length > 0) {
            const names = s.skills.map(k => this.skillNames[k] || k).join('、');
            this.label(this.content, `${this.tr('life.citymap.skills', '可練技能')}：${names}`, 22, C_TEXT, cx, y, a.r - a.l, 40);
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
                // 一句話說原因：還在整修（沿用既有鍵 preparingHint）
                this.tipLabel.string = this.tr('life.citymap.preparingHint', '這裡還在整修，之後再來看看。');
                return;
            }
            this.onClose();
            this.host.onEnter(s.sceneId, act);
        });
    }

    /** 場景圖存在就貼上，缺圖保留色塊占位；換頁時由 releaseArt 釋放。 */
    private loadArt(box: Node, path: string | null, permanent = false): void {
        if (!path) return;
        const token = this.artToken; // 換頁才作廢；同一頁可以同時載多張
        resources.load(path, SpriteFrame, (err, frame) => {
            if (err || !frame) return;
            if (!this.isValid || !box.isValid || token !== this.artToken) { this.artRefs.discard(frame); return; }
            this.artRefs.adopt(path, frame, permanent);
            this.artPath = path;
            const sp = box.getComponent(Sprite);
            if (!sp) return;
            this.artSprites.push(sp);
            sp.spriteFrame = frame;
            sp.color = new Color(255, 255, 255, 255);
        });
    }
}

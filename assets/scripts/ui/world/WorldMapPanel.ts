/**
 * WorldMapPanel — 天下大地圖全螢幕疊層（第一期）。
 *
 * - 底圖 hall-map/han13-terrain.png；上面一層是各勢力的逐城地盤色（core/world/WorldTerritory，640×480 一張貼圖）。
 *   開圖算一次快取，關圖釋放。陸地遮罩與點州用 han13-labels（灰階值 1..13＝han13-provinces.json 的州順序）。
 * - 縮放（滾輪／雙指）、拖曳平移；點城出資訊卡（名稱、持有者、州）。
 * - 城標與持有者旗：WorldMapCityLayer；事件動畫：WorldMapAnimLayer（army／duel／flag）。
 * - hidden 時 node.active=false，動畫整批停止並還回池。
 * - 座標：地圖內容固定 1280×960（同 han13 投影），整體依視窗比例 fit 縮放，再乘使用者 zoom。
 *
 * 入口：WorldMapPanel.ensure(父節點) 取得或建立；show()／hide()；play(job) 播動畫。
 * QA：模組載入時註冊 __worldMapQa（7456 console）；見 anim/WorldMapQaHook.ts。
 */
import {
    BlockInputEvents,
    Color,
    Component,
    EventMouse,
    EventTouch,
    Graphics,
    Label,
    Node,
    Sprite,
    SpriteFrame,
    Texture2D,
    UIOpacity,
    UITransform,
    Vec2,
    Vec3,
    Widget,
    _decorator,
    find,
    game,
    sys,
    view,
} from 'cc';
import provincesJson from '../../../resources/data/hall-map/han13-provinces.json';
import { crossFade, ownerChangeFxOn, type ProvinceFlip } from '../../core/world/OwnerChangeFx';
import type { CityCapture } from '../../core/world/SeasonShowCityCapture';
import { WorldMapAnimLayer } from './WorldMapAnimLayer';
import { FrontierSilhouetteLayer, parseFrontier } from './anim/FrontierSilhouetteLayer';
import { normalizeSwayParams, planFrontierSway, type GradedFrontierEvent } from '../../core/world/FrontierSway';
import { LABEL_FONT, OWNER_FONT, WorldMapCityLayer, type CityOwnerMark } from './WorldMapCityLayer';
import { getMapTextureProvider } from './MapTextureProvider';
import { fitSpriteToSize } from './WorldMapSpriteFit';
import { WorldMapFaces } from './anim/WorldMapQFaces';
import { buttonMetrics, cityLabelBoost, layoutTopBar, coverFit, opaqueBackdropSize, PointerTracker, type BtnRect } from './WorldMapTopBar';
import { anchoredPan, homeButtonVisible, portraitChrome, portraitZoomMax } from './WorldMapPortrait';
import { MaterialPlate } from '../components/MaterialPlate';
import { installWorldMapQaHook, type WorldMapQaTarget } from './anim/WorldMapQaHook';
import type { AnimJob, MapPt, WorldCity, WorldGeo } from './anim/WorldMapContracts';
import type { DisasterJob } from './anim/WorldDisasterPlayback';
import { tr } from './anim/WorldMapI18n';
import { cityName } from './anim/WorldMapCityNames';
import { nationName } from './anim/WorldMapNationNames';
import { exiledLordAt, type ExiledLord } from '../../core/world/ExiledLords';
import { exileNotesOf } from '../../core/world/ExiledMarks';
import { decodeLabelsData, growLabels, type LabelsData } from './anim/WorldMapProvinceRaster';
import { computeTerritory, goldCities, paintTerritory, type CityCaptureRecord, terrainRidges, TERR_H, TERR_W, type Pt } from '../../core/world/WorldTerritory';
import { createWorldGeo } from '../../core/world/WorldGeo';
import hallEventsJson from '../../../resources/data/hall-map/hall-map-events.json';
import { SeasonParadeLayer } from './SeasonParadeLayer';
import { WorldWarShowLayer, type WorldWarHost } from './WorldWarShowLayer';
import type { WarSource } from '../../core/world/WorldWarShow';
import { borrowGeneralBust, borrowGeneralPortrait } from '../core/GeneralAvatarLoader';
import type { SeasonShowStartOptions } from './SeasonShowLayer';
import { installSeasonShowDemoHook, runSeasonShowDemo } from './SeasonShowEntry';
import { currentWorldTable, granaryOn, intelOn, worldTableOn } from '../../core/world/CityStartOwners';
import { PLAYER_OWNER_ID } from '../../core/systems/HallMapOwnership';
import { isSeasonAutoShowOn, setSeasonAutoShowOn } from './SeasonAutoShowPref';
import { WORLD_REPORT_ENABLED, worldSeasonReportOn } from '../../core/world/WorldReportFlags';
import { transferCardLine, type WorldReportView } from '../../core/world/WorldReportModel';
import { WorldReportOverlay, reportTextOf } from './WorldReportOverlay';
import { openWorldSeasonReport } from './WorldSeasonReportPopup';
import type { ReadingPageHandle } from '../reading/ReadingPage';
import { WorldMapEntry } from './WorldMapEntry';
import { buildShowScript, type ShowScriptInput } from '../../core/world/SeasonShowStage';
import { openCityCardPage } from '../coreux/CityCardEntry';
import { cityListEntryOn, openCityListPage } from './WorldMapCityListEntry';
import type { CityListEntry, CityListStrip } from '../coreux/CityListLayout';
import type { CityCardLabels } from '../coreux/CityCardModel';
import { mapTapAccepted, PROVINCE_PICK_PX, resolveMapPick } from './WorldMapTapRules';
import { CARD_TEXT_SLOT_RATIO, cardCenter, cardFloorFont, cardScale, cardTextFont, pickRadiusUi, tapSlopUi } from './WorldMapTapMetrics';
import { services } from '../../core/managers/ServiceLoader';
import type { Lease, ResourceScope } from '../../core/systems/ResourceScope';
import { citiesOfProvince, frontierCardInput, frontierCardOn, nearestFrontier, type FrontierPoint } from './WorldMapPickModel';
import raidsJson from '../../../resources/data/frontier-raids.provisional.json';
import garrisonJson from '../../../resources/data/city-garrison-grain.provisional.json';
import { garrisonCardStats, garrisonIndex, grainText } from './CityGarrison';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { AmbientWeatherLayer } from '../components/AmbientWeatherLayer';
import { WORLD_SEASON_FX_ON, worldSeasonFxEffects } from '../../core/world/WorldSeasonFx';

const { ccclass } = _decorator;

const PANEL_NAME = 'WorldMapPanel';
const TRIBE_NAMES: Readonly<Record<string, string>> = { xiongnu: '匈奴', qiang: '羌', nanman: '南蠻', wuhuan: '烏桓', xianbei: '鮮卑', shanyue: '山越' };
const ACT_NAMES: Readonly<Record<string, string>> = { raid: '劫掠', invade: '入侵', tribute: '朝貢', peace: '議和', revolt: '起事' };

/** 底圖 key（resources 路徑，不含 /spriteFrame）；經 MapTextureProvider 取用，離開畫面歸還。 */
const TERRAIN_KEY = 'data/hall-map/han13-terrain';
const MAP_W = 1280;
const MAP_H = 960;
const OVERLAY_W = 640;
const OVERLAY_H = 480;
/** 州色底色（半透明）、州界線、區塊外緣線的透明度；州往外長的像素（約 24 地圖像素） */
const OVERLAY_GROW_PX = 12;
const NATION_COLORS = (hallEventsJson as unknown as { worldMapColors: Record<string, string> }).worldMapColors;
const ZOOM_MAX = 4;
/** 最小倍率：橫式鋪滿寬、直式鋪滿高 */
const ZOOM_MIN = 1;
/** 直式地圖上的字至少幾點 */
const PORTRAIT_LABEL_PT = 12;
/** 直式安全區露出的網頁底色：上接瓷白頂列、下接地圖下緣色 */
const PAGE_BG = 'linear-gradient(to bottom, #f4f2ec 50%, #d4c9ae 50%)';
const WHEEL_STEP = 1.15;
const CARD_W = 300;
const CARD_H = 104;
/** 城卡最下方的按鈕列（v66：打探 intelOn、買賣糧 granaryOn 任一開著才有）；按鈕 88 設計像素，點範圍不小於 88×88 */
const CARD_BTN_ROW = 96;
const CARD_BTN_SIZE = 88;
/** 資訊卡離畫面邊的距離（設計單位，橫式原值；直式乘 upp） */
const CARD_EDGE = 18;
/** 資訊卡易主紀錄每行高度（最多 3 行；有紀錄才加高卡片） */
const CARD_HIST_LINE_H = 18;
const CARD_HIST_FONT = 14;
const CLOSE_W = 96;
/** 手機上標題字級（點） */
const TITLE_PT = 17;
const SHOW_BTN_W = 120;
const AUTO_BTN_W = 150;
const REPORT_BTN_W = 96;
const CLOSE_H = 38;

const PROVINCES: readonly { id: string; name: string }[] = (provincesJson as { provinces: { id: string; name: string }[] }).provinces;

/** 州牌：名稱與郡治座標（取第一個種子）。 */
const HAN13 = provincesJson as {
    maxSeedDistanceDeg?: number;
    projection: { lonMin: number; lonMax: number; width: number };
    provinces: { id: string; name: string; seeds: number[][] }[];
};
const PROVINCE_SEEDS = HAN13.provinces.map((p) => ({
    id: p.id,
    name: p.name,
    lon: p.seeds[0][0],
    lat: p.seeds[0][1],
    ranges: p.seeds.map(([lon, lat]) => ({ lon, lat })),
}));
/** 州範圍上限：種子最遠 maxSeedDistanceDeg 度，換成地圖內容座標（同 han13 投影）。 */
const PROVINCE_RANGE_CAP_PX = ((HAN13.maxSeedDistanceDeg ?? 2.2) * HAN13.projection.width) / (HAN13.projection.lonMax - HAN13.projection.lonMin);

function hexRgb(hex: string): { r: number; g: number; b: number } | null {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(hex);
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function child(parent: Node, name: string, w = 0, h = 0): Node {
    const n = new Node(name);
    n.layer = parent.layer;
    const ui = n.addComponent(UITransform);
    ui.setContentSize(w, h);
    parent.addChild(n);
    return n;
}

@ccclass('WorldMapPanel')

export class WorldMapPanel extends Component implements WorldMapQaTarget {
    private _content: Node | null = null;
    private _bg: Graphics | null = null;
    private _terrain: Sprite | null = null;
    private _overlay: Sprite | null = null;
    private _overlayTex: Texture2D | null = null;
    /** 易主動態（PROG-2-12620）：開著時換州色用漸變；舊的一層淡出後釋放，同時最多兩張貼圖 */
    private _ownerFx = false;
    private _fadeSprite: Sprite | null = null;
    private _fadeTex: Texture2D | null = null;
    private _fadeT = 0;
    private _cities: WorldMapCityLayer | null = null;
    private _frontier: FrontierSilhouetteLayer | null = null;
    /** 本季部族近況（事發城 id → 已組好的文字行）；只用於資訊卡，不進存檔 */
    /** 近況原始資料（語系切換時重新組字）：城 id → 部族／行動 */
    private _frontierRecent = new Map<string, { tribeId: string; kind: string; repelled: boolean }[]>();
    private _unsubLocale: (() => void) | null = null;
    private _showLabel: Label | null = null;
    private _backLabel: Label | null = null;
    private _refreshAutoText: (() => void) | null = null;
    private _swayRaw: unknown = null;
    private _anim: WorldMapAnimLayer | null = null;
    private _card: Node | null = null;
    private _cardName: Label | null = null;
    private _cardOwner: Label | null = null;
    private _cardProv: Label | null = null;
    private _cardHist: Label | null = null;
    private _cardBg: Graphics | null = null;
    /** 城卡按鈕列：打探（非己方城）、買賣糧（己方城）；開關關著時不建立 */
    private _cardIntelBtn: UiButtonHandle | null = null;
    private _cardGranaryBtn: UiButtonHandle | null = null;
    /** 按鈕點下去的回呼（由 WorldMapEntry 掛上，開 IntelGranaryPanel） */
    private _intelOpener: ((kind: 'intel' | 'granary', cityId: string) => void) | null = null;
    /** 目前卡片的易主／近況行數（重排用） */
    private _cardLines = 0;
    /** 城 id → 近 3 季易主行（WorldMapEntry 組好文字送進來） */
    private _history = new Map<string, readonly string[]>();
    /** 資訊卡「近三季大事」段（城 id → 已組好的文字行，含標題） */
    private _recentEv = new Map<string, readonly string[]>();
    private _exiled: readonly ExiledLord[] = [];
    private _title: Label | null = null;
    private _closeBtn: Node | null = null;
    private _showBtn: Node | null = null;
    private _autoBtn: Node | null = null;
    /** 戰報入口鈕：只在 WORLD_REPORT_ENABLED 開時建立（關著時不建、版面不變） */
    private _reportBtn: Node | null = null;
    private _reportHandle: UiButtonHandle | null = null;
    private _reportView: WorldReportView | null = null;
    private _reportOverlay: WorldReportOverlay | null = null;
    private _pReport: Node | null = null;
    /** 天下季報（?worldSeasonReport=1）：開著的彈窗 */
    private _seasonReport: ReadingPageHandle | null = null;
    /** 結算端可換成真實季末資料；沒設就用範例資料演一輪（PROG-2-12261）。 */
    public onSeasonShowRequest: (() => void) | null = null;
    /** 戰報入口鈕被按下時呼叫（接戰報畫面用；尚未接線前為 null） */
    public onWorldReportRequest: (() => void) | null = null;
    /** 季末演出播到城池易主時的預設處理（由 WorldMapEntry 接逐城歸屬；PROG-2-12263） */
    public onCityCaptured: ((capture: CityCapture) => void) | null = null;

    private _owners = new Map<string, CityOwnerMark>();
    /** 地盤：開局城主、真的易主、城位置與山河；格網開圖算一次、關圖清掉 */
    private _terrBase: Readonly<Record<string, string>> | null = null;
    private _terrFresh: readonly CityCaptureRecord[] = [];
    private _terrGeo: { ids: string[]; cities: Pt[]; ridges: Pt[][] } | null = null;
    private _terrCells: Uint8Array | null = null;
    private _terrSig = '';
    private _rawLabels: Uint8Array | null = null;
    /** 擴張後的每像素州序（遮罩載入後算一次，換州色只重上色） */
    private _labels: Uint8Array | null = null;
    private _assetsRequested = false;
    private _terrainHeld = false;
    private _terrainToken = 0;

    private _zoom = 1;
    /** 目前版面是否直拿；null＝還沒排過版 */
    private _portrait: boolean | null = null;
    /** 直式開圖後等地理與持有者到齊，對準玩家城一次；玩家拖過就取消 */
    private _needCenter = false;
    private _pBack: Node | null = null;
    private _pShow: Node | null = null;
    private _pHome: Node | null = null;
    private _cardBottom = 0;
    private _skipAnchor = { x: 0, y: 0 };
    /** 進直式前的網頁底色；null＝沒有改過 */
    private _pageBg: string | null = null;
    private _fit = 1;
    private _panX = 0;
    private _panY = 0;
    private readonly _pointers = new PointerTracker();
    private _bar: Graphics | null = null;
    private _barH = 0;
    /** 州牌上的諸侯小頭像（關面板時釋放） */
    private readonly _lordFaces = new WorldMapFaces();
    /** 目前的適配是否為「演出中看全圖」 */
    private _pinchDist = 0;
    private _moved = 0;
    private _lastW = -1;
    private _lastH = -1;
    private _selected: WorldCity | null = null;
    private _geo: WorldGeo | null = null;
    private _show: SeasonParadeLayer | null = null;
    /** 戰事演出（分鏡 v2）與它蓋過的城主；演出中藏起的節點 */
    private _war: WorldWarShowLayer | null = null;
    private _warOwners: Record<string, CityOwnerMark> | null = null;
    private _warHidden: Node[] = [];
    /** 季末演出中：面板自己的標題與兩顆鈕收起來 */
    private _showing = false;
    private _closeAfterShow = false;
    /** 大地圖四季特效（只含季節；季節由 setSeasonFx 傳入 GameClock 的值） */
    private _seasonFx: AmbientWeatherLayer | null = null;
    private _seasonIndex: number | null = null;

    /** 取得或建立面板（掛在父節點底下，全螢幕）。 */
    public static ensure(parent: Node): WorldMapPanel {
        const old = parent.getChildByName(PANEL_NAME);
        if (old) {
            const comp = old.getComponent(WorldMapPanel);
            if (comp) return comp;
        }
        const node = new Node(PANEL_NAME);
        node.layer = parent.layer;
        node.addComponent(UITransform);
        // 開著時擋住觸控穿透到大廳；地圖自己的拖曳與按鈕是子節點，照常收到事件
        node.addComponent(BlockInputEvents);
        const w = node.addComponent(Widget);
        w.isAlignTop = true;
        w.isAlignBottom = true;
        w.isAlignLeft = true;
        w.isAlignRight = true;
        w.top = 0;
        w.bottom = 0;
        w.left = 0;
        w.right = 0;
        parent.addChild(node);
        node.active = false;
        return node.addComponent(WorldMapPanel);
    }

    get isOpen(): boolean {
        return this.node.active;
    }

    get isSeasonShowRunning(): boolean {
        return this._show?.running ?? false;
    }

    protected onLoad(): void {
        const root = this.node;
        // 底色（全螢幕暗色）
        const bgNode = child(root, 'bg', 0, 0);
        this._bg = bgNode.addComponent(Graphics);
        // 地圖內容（錨點置中，固定 1280×960）
        this._content = child(root, 'map', MAP_W, MAP_H);
        const terrainNode = child(this._content, 'terrain', MAP_W, MAP_H);
        this._terrain = terrainNode.addComponent(Sprite);
        fitSpriteToSize(this._terrain, MAP_W, MAP_H);
        const overlayNode = child(this._content, 'province_tint', MAP_W, MAP_H);
        this._overlay = overlayNode.addComponent(Sprite);
        fitSpriteToSize(this._overlay, MAP_W, MAP_H);
        this._cities = new WorldMapCityLayer(this._content);
        this._cities.setMapSize(MAP_W, MAP_H);
        this._cities.setFaceSource((id, holder) => this._lordFaces.frameFor(id, false, holder));
        this._cities.setProvinces(PROVINCE_SEEDS.map((p) => ({ ...p, name: tr(`world.province.${p.id}`, p.name) })));
        this._cities.setRangeCap(PROVINCE_RANGE_CAP_PX);
        this._frontier = new FrontierSilhouetteLayer(child(this._content, 'frontier', MAP_W, MAP_H));
        this._frontier.setMapSize(MAP_W, MAP_H);
        this._frontier.setNameResolver((id) => tr(`world.frontier.${id}`, TRIBE_NAMES[id] ?? id));
        this._frontier.setCityNameResolver((id) => {
            const c = this._geo?.cityById(id);
            return c ? cityName(c) : '';
        });
        const animHost = child(this._content, 'anim', MAP_W, MAP_H);
        this._anim = new WorldMapAnimLayer(animHost);
        this._anim.setMapSize(MAP_W, MAP_H);

        // 城資訊卡（掛在面板上，不跟著縮放）
        this._card = child(root, 'city_card', CARD_W, CARD_H);
        this._cardBg = this._card.addComponent(Graphics);
        this._cardName = this._labelChild(this._card, 'name', 20, 0, CARD_H / 2 - 22);
        this._cardOwner = this._labelChild(this._card, 'owner', 15, 0, 4);
        this._cardProv = this._labelChild(this._card, 'prov', 15, 0, -26);
        this._cardHist = this._labelChild(this._card, 'history', CARD_HIST_FONT, 0, 0);
        this._cardHist.lineHeight = CARD_HIST_LINE_H;
        this._cardHist.color = new Color(236, 214, 170, 255);
        if (intelOn()) {
            this._cardIntelBtn = mountUiButton(this._card, { id: 'worldMap.card.intel', role: 'tertiary', text: { key: 'intel.btn.scout', zhTW: '打探' } },
                (event) => { if (event.type === 'press') this._openIntelFromCard('intel'); });
            this._cardIntelBtn.node.active = false;
        }
        if (granaryOn()) {
            this._cardGranaryBtn = mountUiButton(this._card, { id: 'worldMap.card.granary', role: 'tertiary', text: { key: 'granary.btn.trade', zhTW: '買賣糧' } },
                (event) => { if (event.type === 'press') this._openIntelFromCard('granary'); });
            this._cardGranaryBtn.node.active = false;
        }
        this._layoutCard(0);
        this._card.active = false;

        // 上方標題列（地圖畫在它下面）、標題與關閉鈕
        this._bar = child(root, 'topBar').addComponent(Graphics);
        this._title = this._labelChild(root, 'title', 26, 0, 0);
        this._title.string = tr('world.map.title', '天下大地圖');
        const i18n = services().i18n;
        this._unsubLocale = i18n ? i18n.onLocaleChanged(() => this._onLocaleChanged()) : null;
        this._closeBtn = child(root, 'close', CLOSE_W, CLOSE_H);
        const closeBg = this._closeBtn.addComponent(Graphics);
        closeBg.fillColor = new Color(70, 52, 36, 240);
        closeBg.strokeColor = new Color(214, 188, 128, 255);
        closeBg.lineWidth = 2;
        closeBg.roundRect(-CLOSE_W / 2, -CLOSE_H / 2, CLOSE_W, CLOSE_H, 8);
        closeBg.fill();
        closeBg.stroke();
        const backLabel = this._labelChild(this._closeBtn, 'label', 18, 0, 0);
        backLabel.string = tr('ui.back', '返回');
        backLabel.color = new Color(255, 240, 210, 255);
        this._backLabel = backLabel;
        this._closeBtn.on(Node.EventType.TOUCH_END, () => {
            this.hide();
        });
        // 「季末演出」鈕：放在關閉鈕左側（相對關閉鈕定位，見 _layout）
        this._showBtn = child(root, 'seasonShowBtn', SHOW_BTN_W, CLOSE_H);
        const showBg = this._showBtn.addComponent(Graphics);
        showBg.fillColor = new Color(70, 52, 36, 240);
        showBg.strokeColor = new Color(214, 188, 128, 255);
        showBg.lineWidth = 2;
        showBg.roundRect(-SHOW_BTN_W / 2, -CLOSE_H / 2, SHOW_BTN_W, CLOSE_H, 8);
        showBg.fill();
        showBg.stroke();
        const showLabel = this._labelChild(this._showBtn, 'label', 18, 0, 0);
        showLabel.string = tr('world.map.seasonShow.btn', '季末演出');
        this._showLabel = showLabel;
        showLabel.color = new Color(255, 240, 210, 255);
        this._showBtn.on(Node.EventType.TOUCH_END, () => {
            if (this.onSeasonShowRequest) this.onSeasonShowRequest();
            else runSeasonShowDemo(this);
        });

        // 「自動演出」開關：換季時是否自動開季末天下（PROG-2-12294），放在季末演出鈕左側
        this._autoBtn = child(root, 'seasonAutoBtn', AUTO_BTN_W, CLOSE_H);
        const autoBg = this._autoBtn.addComponent(Graphics);
        autoBg.fillColor = new Color(70, 52, 36, 240);
        autoBg.strokeColor = new Color(214, 188, 128, 255);
        autoBg.lineWidth = 2;
        autoBg.roundRect(-AUTO_BTN_W / 2, -CLOSE_H / 2, AUTO_BTN_W, CLOSE_H, 8);
        autoBg.fill();
        autoBg.stroke();
        const autoLabel = this._labelChild(this._autoBtn, 'label', 16, 0, 0);
        autoLabel.color = new Color(255, 240, 210, 255);
        const refreshAuto = (): void => {
            autoLabel.string = isSeasonAutoShowOn()
                ? tr('world.map.seasonAuto.on', '換季自動演：開')
                : tr('world.map.seasonAuto.off', '換季自動演：關');
        };
        refreshAuto();
        this._refreshAutoText = refreshAuto;
        this._autoBtn.on(Node.EventType.TOUCH_END, () => {
            setSeasonAutoShowOn(!isSeasonAutoShowOn());
            refreshAuto();
        });

        // 「戰報」入口鈕：開關關著時不建立，頂列版面與現在完全相同
        const seasonOn = worldSeasonReportOn();
        if (WORLD_REPORT_ENABLED || seasonOn) {
            // 走共用按鈕（ui/kit），點擊由 press 事件進來
            this._reportHandle = mountUiButton(root, {
                id: 'worldMap.report', role: 'tertiary',
                text: seasonOn ? { key: 'world.season_report.title', zhTW: '天下季報' } : { key: 'world.map.report.btn', zhTW: '戰報' },
            }, (event) => { if (event.type === 'press') this._openReport(); });
            this._reportBtn = this._reportHandle.node;
        }

        root.on(Node.EventType.TOUCH_START, this._onTouchStart, this);
        root.on(Node.EventType.TOUCH_MOVE, this._onTouchMove, this);
        root.on(Node.EventType.TOUCH_END, this._onTouchEnd, this);
        root.on(Node.EventType.TOUCH_CANCEL, this._onTouchEnd, this);
        root.on(Node.EventType.MOUSE_WHEEL, this._onWheel, this);
    }

    protected onDestroy(): void {
        this._endWarShow();
        this._syncPageBackground(false);
        this._unsubLocale?.();
        this._unsubLocale = null;
        this._show?.dispose();
        this._show = null;
        this._releaseTerrain();
        this._lordFaces.dispose();
        this._releaseTerritory();
        this._releaseShowFrames();
        this._resScope?.dispose();
        this._resScope = null;
    }

    protected lateUpdate(): void {
        const ui = this.node.getComponent(UITransform);
        if (!ui || !this.node.active) return;
        this._keepOnTop();
        if (ui.width === this._lastW && ui.height === this._lastH) return;
        this._lastW = ui.width;
        this._lastH = ui.height;
        this._relayout();
        this._warHidden.forEach((n) => { n.active = false; }); // 重排版會把按鈕打開
    }

    /** 大廳其他浮層（今日三事、君主互動等）會自己抬到最上層；開著時保持在它們上面、提示條下面。 */
    private _keepOnTop(): void {
        const parent = this.node.parent;
        if (!parent) return;
        const toast = parent.getChildByName('ToastContainer');
        const last = parent.children.length - 1;
        if (toast && toast !== this.node) {
            if (toast.getSiblingIndex() === last && this.node.getSiblingIndex() === last - 1) return;
            this.node.setSiblingIndex(last);
            toast.setSiblingIndex(last);
        } else if (this.node.getSiblingIndex() !== last) {
            this.node.setSiblingIndex(last);
        }
    }

    /** 開啟面板；第一次開啟時載入底圖與遮罩。 */
    public show(): void {
        this.node.active = true;
        this._pointers.clear();
        this._lastW = -1;
        this._needCenter = true;
        this._requestAssets();
        this._relayout();
        this._rebuildOverlay();
    }

    /** 關閉面板；動畫整批停止並還回池。 */
    public hide(): void {
        // 「關閉」任何時候都要能關：前面哪一步出錯，面板都一定會被收起來
        this._seasonReport?.destroy();
        this._seasonReport = null;
        this._endWarShow();
        this._pointers.clear();
        this._closeAfterShow = false;
        try {
            this._syncPageBackground(false);
            this._show?.stop();
            this._releaseShowFrames();
            this._seasonFx?.stop();
            this._endOverlayFade();
            this._releaseTerrain();
            this._releaseTerritory();
            this._cities?.clearFaces();
            this._lordFaces.dispose();
            this._anim?.clear();
            this._hideCard();
        } finally {
            // 任何離開路徑（完成、跳過、關面板、出錯）都把清場淡掉的東西還原
            this._setChromeAlpha(1);
            this._showing = false;
            this.node.active = false;
        }
    }

    /** 季末演出清場：頂欄、標題、按鈕、州城標記與小人動態的不透明度（0＝淡出，1＝還原）。 */
    private _setChromeAlpha(a: number): void {
        const v = Math.round(255 * Math.max(0, Math.min(1, a)));
        const nodes: (Node | null | undefined)[] = [this._bar?.node, this._title?.node, this._closeBtn, this._showBtn, this._autoBtn, this._pBack, this._pShow, this._pHome];
        if (this._content) {
            for (const c of this._content.children) {
                if (c.name === 'frontier' || c.name === 'anim' || c.name === 'world_city_marks' || c.name.startsWith('world_province_')) nodes.push(c);
            }
        }
        for (const n of nodes) {
            if (!n || !n.isValid) continue;
            const op = n.getComponent(UIOpacity) ?? n.addComponent(UIOpacity);
            op.opacity = v;
        }
    }

    /** 設定邊疆部族邊緣剪影（rawFrontier 為 world-geo.v1.json 的 frontier 段；需先 setGeo 才有投影）。 */
    public setFrontier(rawFrontier: unknown, geo: WorldGeo): void {
        this._frontier?.setFrontier(parseFrontier(rawFrontier), (lon, lat) => geo.project(lon, lat));
    }

    /** 某部族剪影位置（0..1），供組邊疆事件動畫的路徑起點。 */
    public frontierPoint(tribeId: string): MapPt | null {
        return this._frontier?.silhouetteOf(tribeId) ?? null;
    }

    /** 部族剪影幅度與時間（frontier-sway.provisional.json 的內容）；壞值回預設。 */
    public setFrontierSwayParams(raw: unknown): void {
        this._swayRaw = raw;
        this._frontier?.setSwayParams(normalizeSwayParams(raw));
    }

    /**
     * 本季事件到手後更新部族剪影（涉事移向邊城並亮一下、被攻變淡、無事晃動）並記下資訊卡近況。
     * 只動顯示；找不到座標的部族視為沒事件。
     */
    public setFrontierSeason(events: readonly GradedFrontierEvent[]): void {
        if (!this._frontier) return;
        const geo = this._geo;
        const layer = this._frontier;
        const plans = planFrontierSway({
            tribeIds: layer.tribeIds(),
            events,
            homePt: (t) => layer.silhouetteOf(t),
            cityPt: (c) => geo?.cityPoint(c) ?? null,
        }, normalizeSwayParams(this._swayRaw));
        layer.applySway(plans);
        this._frontierRecent.clear();
        for (const p of plans) {
            if (!p.recent) continue;
            const arr = this._frontierRecent.get(p.recent.cityId) ?? [];
            arr.push({ tribeId: p.tribeId, kind: p.recent.kind, repelled: !!p.recent.repelled });
            this._frontierRecent.set(p.recent.cityId, arr);
        }
        if (this._selected && this._card?.active) this._showCard(this._selected);
    }

    /** 換地理資料（城的位置與名稱）。 */
    public setGeo(geo: WorldGeo | null): void {
        this._geo = geo;
        this._cities?.setGeo(geo);
        this._cities?.setDetail(this._zoom);
        this._refreshExiledMarks();
        this._tryCenter();
    }

    /**
     * 換勢力色：provinceColors 為州 id → 色（州色疊層）；cityOwners 為城 id → 旗色與名稱。
     * 未給的州或城維持無色。
     */
    public setOwnership(opts: {
        provinceColors?: Record<string, string>; cityOwners?: Record<string, CityOwnerMark>;
    }): void {
        if (opts.cityOwners) {
            this._owners = new Map(Object.entries(opts.cityOwners));
            this._pushOwners();
            this._rebuildOverlay();
            this._tryCenter();
        }
    }

    /** 地盤照這份城主表（與城旗同一份） */
    public setTerritoryBase(owners: Readonly<Record<string, string>>): void {
        this._terrBase = owners;
        this._rebuildOverlay();
    }

    /** 本季剛換手的城（金邊），下一季重開或重整時就換掉 */
    public setFreshCaptures(fresh: readonly CityCaptureRecord[]): void {
        this._terrFresh = fresh;
        this._rebuildOverlay();
    }

    private _territoryOwnerIds(): Record<string, string> {
        return { ...(this._terrBase ?? currentWorldTable('').cityOwner) };
    }

    private _pushOwners(): void {
        this._cities?.setOwners(this._warOwners ? new Map([...Array.from(this._owners), ...Object.entries(this._warOwners)]) : this._owners);
    }

    /** 戰事演出：在大地圖上演本季的仗；closeAfter＝演完按掉後連地圖一起關。 */
    public playWarShow(source: WarSource, season: number, closeAfter: boolean): void {
        if (this._war || !this.node.active || this.isSeasonShowRunning || !this._content) return;
        this._hideCard();
        this._endOverlayFade();
        this._war = new WorldWarShowLayer(this._warHost(), source, season, () => {
            this._endWarShow();
            if (closeAfter) this.hide();
            else this._rebuildOverlay();
        });
        this._warHidden = [this._closeBtn, this._showBtn, this._autoBtn, this._reportBtn, this._pBack, this._pShow, this._pHome]
            .filter((n): n is Node => !!n && n.active);
        this._warHidden.forEach((n) => { n.active = false; });
    }

    private _endWarShow(): void {
        if (!this._war) return;
        const war = this._war;
        this._war = null;
        this._warHidden.forEach((n) => { if (n.isValid) n.active = true; });
        this._warHidden = [];
        war.dispose();
    }

    private _warHost(): WorldWarHost {
        return {
            content: this._content!,
            root: this.node,
            mapW: MAP_W,
            mapH: MAP_H,
            territory: () => {
                this._rebuildOverlay();
                return this._terrCells && this._overlayTex ? { cells: this._terrCells, ids: this._terrGeo!.ids } : null;
            },
            owners: () => this._territoryOwnerIds(),
            fresh: () => this._terrFresh,
            showTerritory: (pixels) => {
                this._terrSig = '';
                this._overlayTex?.uploadData(pixels);
            },
            setOwnerOverride: (marks) => {
                this._warOwners = marks;
                this._pushOwners();
            },
            camera: (x, y, zoom) => {
                const ui = this.node.getComponent(UITransform)!;
                this._zoom = Math.max(ZOOM_MIN, Math.min(this._zoomMax(ui.height), zoom));
                this._panX = -x * this._fit * this._zoom;
                this._panY = -y * this._fit * this._zoom;
                this._clampPan(ui.width, ui.height);
                this._applyTransform();
            },
            cameraState: () => {
                const s = this._fit * this._zoom || 1;
                return { x: -this._panX / s, y: -this._panY / s, zoom: this._zoom };
            },
            view: () => {
                const ui = this.node.getComponent(UITransform)!;
                const inset = this._safeInsets(ui.width, ui.height);
                return { W: ui.width, H: ui.height, upp: this._unitsPerPt(ui.height), top: inset.top, bottom: inset.bottom };
            },
        };
    }

    /** 送入一件事件動畫（QA 掛鉤與正式事件共用）。 */
    public play(job: AnimJob | DisasterJob): boolean {
        // 面板關著時不自動打開（事件在背景發生時不該跳出大地圖）
        if (!this.node.active) return false;
        return this._anim?.play(job) ?? false;
    }

    /** 每幀由 update 驅動（動畫層內部 30 FPS 節流）。 */
    protected update(dt: number): void {
        if (!this.node.active) return;
        this._anim?.update(dt);
        this._tickOverlayFade(dt);
        this._show?.update(dt);
        this._war?.update(dt);
        if (this._showing) this._keepOnTop();
        this._cities?.refreshFaces();
        this._frontier?.tick(dt);
    }

    private _labelChild(parent: Node, name: string, size: number, x: number, y: number): Label {
        const n = new Node(name);
        n.layer = parent.layer;
        const label = n.addComponent(Label);
        label.fontSize = size;
        label.lineHeight = size + 4;
        label.color = new Color(255, 244, 220, 255);
        n.setPosition(x, y, 0);
        parent.addChild(n);
        return label;
    }

    /** 底圖每次開面板都經 provider 取用，關閉時歸還（卸載與 LRU 由 provider 負責）。 */
    private _requestTerrain(): void {
        if (this._terrainHeld) return;
        const token = ++this._terrainToken;
        void getMapTextureProvider()
            .acquire(TERRAIN_KEY)
            .then((sf) => {
                if (!sf) return;
                if (token !== this._terrainToken || !this._terrain || !this._terrain.isValid) {
                    getMapTextureProvider().release(TERRAIN_KEY);
                    return;
                }
                this._terrain.spriteFrame = sf;
                fitSpriteToSize(this._terrain, MAP_W, MAP_H);
                this._terrainHeld = true;
            });
    }

    private _releaseTerrain(): void {
        this._terrainToken++;
        if (!this._terrainHeld) return;
        this._terrainHeld = false;
        if (this._terrain && this._terrain.isValid) this._terrain.spriteFrame = null;
        getMapTextureProvider().release(TERRAIN_KEY);
    }

    private _requestAssets(): void {
        this._requestTerrain();
        if (this._assetsRequested) return;
        this._assetsRequested = true;
        // 州序走打包好的資料檔（tools_node/build-han13-labels.js 由 han13-mask.png 產生），不經瀏覽器解圖
        this._res.load<LabelsData>('data/hall-map/han13-labels', 'json').then((lease) => {
            if (!lease) return;
            const raw = decodeLabelsData(lease.asset);
            if (!raw) return;
            this._rawLabels = raw;
            this._rebuildOverlay();
        }, () => undefined);
        this._res.load<unknown>('data/world-geo.v1', 'json').then((lease) => {
            if (!lease) return;
            try {
                const geo = createWorldGeo(lease.asset);
                this._terrGeo = {
                    ids: geo.cities.map((c) => c.id), cities: geo.cities.map((c) => geo.cityPoint(c.id)!),
                    ridges: terrainRidges(lease.asset, (lon, lat) => geo.project(lon, lat)),
                };
            } catch {
                return;
            }
            this._rebuildOverlay();
        }, () => undefined);
    }

    /** 本面板的資源範圍（第一次用才建；關閉面板時 dispose 一次還清）。 */
    private _resScope: ResourceScope | null = null;
    private get _res(): ResourceScope {
        return this._resScope ??= services().resource.scope('WorldMapPanel');
    }

    /** 事件特寫借來的貼圖；離開地圖時歸還。 */
    private readonly _showLeases: Lease<Texture2D>[] = [];

    private _releaseShowFrames(): void {
        for (const lease of this._showLeases) lease.release();
        this._showLeases.length = 0;
        this._showFrames.clear();
    }

    /** 備好點州用的州序（去雜點、各州往外長一圈）；地盤色依歸屬畫成一張 RGBA 貼圖，歸屬沒變就不重畫。 */
    private _rebuildOverlay(): void {
        if (!this._overlay || !this._rawLabels) return;
        if (!this._labels) this._labels = growLabels(this._rawLabels, OVERLAY_W, OVERLAY_H, OVERLAY_GROW_PX);
        const geo = this._terrGeo;
        // 演出中像素由演出控制
        if (!geo || !this.node.active || (this._war && this._overlayTex)) return;
        const owners = this._territoryOwnerIds();
        const gold = goldCities(geo.ids, owners, this._terrFresh);
        const sig = `${geo.ids.map((id) => owners[id] ?? '').join()}|${Array.from(gold).join()}`;
        if (sig === this._terrSig && this._overlayTex) return;
        this._terrSig = sig;
        this._terrCells ??= computeTerritory({ cities: geo.cities, land: this._rawLabels, ridges: geo.ridges });
        const out = new Uint8Array(TERR_W * TERR_H * 4);
        paintTerritory(this._terrCells, geo.ids.map((id) => {
            const hex = NATION_COLORS[owners[id]];
            return hex ? hexRgb(hex) : null;
        }), out, undefined, gold);
        const tex = new Texture2D();
        tex.reset({ width: TERR_W, height: TERR_H, format: Texture2D.PixelFormat.RGBA8888 });
        tex.uploadData(out);
        const sf = new SpriteFrame();
        sf.texture = tex;
        const old = this._overlayTex;
        const oldFrame = this._overlay.spriteFrame;
        this._overlayTex = tex;
        this._overlay.spriteFrame = sf;
        fitSpriteToSize(this._overlay, MAP_W, MAP_H);
        if (this._ownerFx && old && oldFrame && this._beginOverlayFade(old, oldFrame)) return;
        // 舊貼圖與包它的 SpriteFrame 一起釋放，重畫州色不累積
        if (oldFrame && oldFrame.isValid) oldFrame.destroy();
        old?.destroy();
    }

    /** 離開地圖：地盤貼圖與格網全部放掉，下次開圖重算 */
    private _releaseTerritory(): void {
        this._endOverlayFade();
        const frame = this._overlay?.isValid ? this._overlay.spriteFrame : null;
        if (this._overlay?.isValid) this._overlay.spriteFrame = null;
        if (frame?.isValid) frame.destroy();
        this._overlayTex?.destroy();
        this._overlayTex = null;
        this._terrCells = null;
        this._terrSig = '';
    }

    /**
     * 把舊地盤色留在上面一層淡出。回傳 false＝這張舊圖沒被收下，由呼叫端釋放：
     * 同一刻連續換好幾次（全部略過）時保留最早那張，只漸變一次。
     */
    private _beginOverlayFade(tex: Texture2D, frame: SpriteFrame): boolean {
        if (!this._overlay || (this._fadeTex && this._fadeT === 0)) return false;
        this._endOverlayFade();
        const below = this._overlay.node;
        const node = child(below.parent!, 'province_tint_fade', MAP_W, MAP_H);
        node.setSiblingIndex(below.getSiblingIndex() + 1);
        this._fadeSprite = node.addComponent(Sprite);
        this._fadeSprite.spriteFrame = frame;
        fitSpriteToSize(this._fadeSprite, MAP_W, MAP_H);
        this._fadeTex = tex;
        this._fadeT = 0;
        this._applyOverlayFade();
        return true;
    }

    private _applyOverlayFade(): boolean {
        const f = crossFade(this._fadeT);
        const set = (s: Sprite | null, a: number): void => {
            if (s) (s.getComponent(UIOpacity) ?? s.addComponent(UIOpacity)).opacity = a;
        };
        set(this._overlay, f.next);
        set(this._fadeSprite, f.prev);
        return f.done;
    }

    private _tickOverlayFade(dt: number): void {
        if (!this._fadeTex) return;
        this._fadeT += dt;
        if (this._applyOverlayFade()) this._endOverlayFade();
    }

    /** 收掉淡出層並釋放舊貼圖；沒有在漸變時不做事。 */
    private _endOverlayFade(): void {
        if (!this._fadeTex) return;
        const op = this._overlay?.isValid ? this._overlay.getComponent(UIOpacity) : null;
        if (op) op.opacity = 255;
        const sprite = this._fadeSprite;
        if (sprite?.isValid) {
            const frame = sprite.spriteFrame;
            sprite.spriteFrame = null;
            frame?.destroy();
            sprite.node.destroy();
        }
        this._fadeTex.destroy();
        this._fadeSprite = null;
        this._fadeTex = null;
        this._fadeT = 0;
    }

    /** 整州換主（州底色的勢力變了）：演出中在該州跳一則通知；易主動態沒開時不做事。 */
    public noteProvinceFlip(flip: ProvinceFlip): void {
        if (!this._ownerFx || !this._geo) return;
        const seed = PROVINCE_SEEDS.find((p) => p.id === flip.provinceId);
        const pts = this._geo.cities.filter((c) => c.province === flip.provinceId)
            .map((c) => this._geo!.cityPoint(c.id)).filter((p): p is NonNullable<typeof p> => !!p);
        if (!seed || pts.length === 0) return;
        const x = pts.reduce((n, p) => n + p.x, 0) / pts.length;
        const y = pts.reduce((n, p) => n + p.y, 0) / pts.length;
        this._show?.noteProvinceFlip(flip, tr(`world.province.${seed.id}`, seed.name), (x - 0.5) * MAP_W, (0.5 - y) * MAP_H);
    }

    private _relayout(): void {
        const ui = this.node.getComponent(UITransform);
        if (!ui || !this._content || !this._bg) return;
        const W = ui.width;
        const H = ui.height;
        // 底層鋪滿不透明底（含安全區），縮小或直拿時上下不透出大廳
        const vs = view.getVisibleSize();
        const bg = opaqueBackdropSize(W, H, vs.width, vs.height);
        this._bg.clear();
        this._bg.fillColor = new Color(18, 14, 10, 255);
        this._bg.rect(-bg.w / 2, -bg.h / 2, bg.w, bg.h);
        this._bg.fill();
        const portrait = W < H;
        // 轉向（或直式改尺寸）時保留畫面中心的地圖點
        const keep = this._portrait !== null && (portrait || this._portrait);
        const prevScale = this._fit * this._zoom;
        const center = { x: -this._panX / prevScale, y: -this._panY / prevScale };
        this._portrait = portrait;
        this._cities?.setPortrait(portrait);
        this._applySeasonFx();
        const barH = this._layoutButtons(W, H);
        this._barH = barH;
        this._fit = coverFit(W, H, barH, MAP_W, MAP_H);
        this._zoom = Math.max(ZOOM_MIN, portrait ? Math.min(this._zoomMax(H), this._zoom) : this._zoom);
        if (keep) {
            this._panX = -center.x * this._fit * this._zoom;
            this._panY = -center.y * this._fit * this._zoom;
        }
        this._clampPan(W, H);
        this._applyTransform();
        this._drawBar(W, H, barH);
        this._layoutCard(this._cardLines);
        this._syncPageBackground(portrait);
        // 只有確定是橫式才取消（剛掛上時節點可能還是預設的正方形大小）
        if (W > H) this._needCenter = false;
        this._tryCenter();
    }

    private _zoomMax(H: number): number {
        return this._portrait ? portraitZoomMax(this._fit, this._unitsPerPt(H)) : ZOOM_MAX;
    }

    /** 直式開圖：地理與持有者到齊後把玩家城放到畫面中央（沒有玩家城就置中）。 */
    private _tryCenter(): void {
        if (!this._needCenter || !this._portrait || this._showing || !this.node.active) return;
        if (!this._geo || !this._cities || this._owners.size === 0) return;
        this._needCenter = false;
        const home = this._cities.homeCityPosition();
        this._centerOn(home?.x ?? 0, home?.y ?? 0);
    }

    /** 直式時安全區露出的網頁底色換成瓷白／地圖緣色；離開直式還原。 */
    private _syncPageBackground(portrait: boolean): void {
        const body = typeof document !== 'undefined' ? document.body : null;
        if (!body?.style) return;
        if (portrait && this.node.active) {
            if (this._pageBg === null) this._pageBg = body.style.background;
            body.style.background = PAGE_BG;
        } else if (this._pageBg !== null) {
            body.style.background = this._pageBg;
            this._pageBg = null;
        }
    }

    /** 標題列底色與標題：橫式置中，直式靠左（讓出右上按鈕）。 */
    private _drawBar(W: number, H: number, barH: number): void {
        const g = this._bar;
        const portrait = W < H;
        const upp = this._unitsPerPt(H);
        if (g) {
            g.clear();
            g.fillColor = portrait ? new Color(244, 242, 236, 255) : new Color(38, 27, 18, 255);
            g.rect(-W / 2, H / 2 - barH, W, barH);
            g.fill();
            g.strokeColor = new Color(214, 188, 128, 255);
            g.lineWidth = portrait ? Math.max(1, upp) : 3;
            g.moveTo(-W / 2, H / 2 - barH);
            g.lineTo(W / 2, H / 2 - barH);
            g.stroke();
        }
        const t = this._title;
        if (!t) return;
        t.fontSize = Math.round(Math.max(26, TITLE_PT * upp));
        t.lineHeight = t.fontSize + 4;
        t.color = portrait ? new Color(22, 66, 84, 255) : new Color(255, 244, 220, 255);
        t.node.getComponent(UITransform)?.setAnchorPoint(0.5, 0.5);
        t.node.setPosition(0, portrait ? this._skipAnchor.y : this._closeBtn?.position.y ?? H / 2 - barH / 2, 0);
    }

    /** 螢幕一點（CSS px）等於幾個設計單位；取不到時當 1。 */
    private _unitsPerPt(H: number): number {
        // 直式用畫布高（window.innerHeight 含安全區，字會只有約九成大）
        const width = this.node.getComponent(UITransform)?.width ?? 0;
        const canvasH = width < H ? game?.canvas?.clientHeight ?? 0 : 0;
        const ih = canvasH > 0 ? canvasH : typeof window !== 'undefined' ? window.innerHeight : 0;
        return ih > 0 ? H / ih : 1;
    }

    /** 安全區內縮（設計單位）；取不到時為 0。 */
    private _safeInsets(W: number, H: number): { top: number; right: number; bottom: number } {
        try {
            const r = sys.getSafeAreaRect();
            const vs = view.getVisibleSize();
            if (!r || !(vs.width > 0) || !(vs.height > 0)) return { top: 0, right: 0, bottom: 0 };
            const sx = W / vs.width;
            const sy = H / vs.height;
            return {
                top: Math.max(0, (vs.height - (r.y + r.height)) * sy),
                right: Math.max(0, (vs.width - (r.x + r.width)) * sx),
                bottom: Math.max(0, r.y * sy),
            };
        } catch {
            return { top: 0, right: 0, bottom: 0 };
        }
    }

    /** 關閉／演出鈕：避開安全區與螢幕頂端手勢區，點擊範圍至少 44 點；回傳標題列高度。 */
    private _layoutButtons(W: number, H: number): number {
        const inset = this._safeInsets(W, H);
        const upp = this._unitsPerPt(H);
        if (W < H) return this._layoutPortraitButtons(W, H, upp, inset);
        for (const n of [this._pBack, this._pShow, this._pHome]) if (n) n.active = false;
        if (this._closeBtn) this._closeBtn.active = true;
        const m = buttonMetrics(upp, CLOSE_H, 18);
        const lay = layoutTopBar({
            W,
            H,
            unitsPerPt: upp,
            safeTop: inset.top,
            safeRight: inset.right,
            safeBottom: inset.bottom,
            widths: this._reportBtn ? [m.drawH, SHOW_BTN_W * m.k, AUTO_BTN_W * m.k, REPORT_BTN_W * m.k] : [m.drawH, SHOW_BTN_W * m.k, AUTO_BTN_W * m.k],
            drawH: m.drawH,
        });
        const put = (n: Node | null, r: BtnRect, baseW: number, baseFont: number): void => {
            if (!n) return;
            n.getComponent(UITransform)?.setContentSize(r.w, r.h);
            n.setPosition(r.x, r.y, 0);
            // 畫出來的鈕（手機放大；電腦維持原樣）與字級；✕ 鈕是正方形
            const drawW = baseW * m.k;
            const g = n.getComponent(Graphics);
            if (g) {
                g.clear();
                g.fillColor = new Color(70, 52, 36, 240);
                g.strokeColor = new Color(214, 188, 128, 255);
                g.lineWidth = 2;
                g.roundRect(-drawW / 2, -m.drawH / 2, drawW, m.drawH, 8 * Math.min(m.k, 2));
                g.fill();
                g.stroke();
            }
            const lb = n.getChildByName('label')?.getComponent(Label);
            if (lb) {
                lb.fontSize = Math.round(baseFont * m.fontK);
                lb.lineHeight = lb.fontSize + 4;
            }
        };
        put(this._closeBtn, lay.close, CLOSE_W, 18);
        put(this._showBtn, lay.show, SHOW_BTN_W, 18);
        put(this._autoBtn, lay.auto, AUTO_BTN_W, 16);
        if (this._reportBtn) {
            if (lay.report) this._reportHandle?.place(lay.report.x, lay.report.y, lay.report.w, lay.report.h);
            this._reportBtn.active = !!lay.report && !this._showing;
        }
        // 直式寬度放不下三顆加標題：收起「自動演」開關
        if (this._autoBtn) this._autoBtn.active = W >= H && !this._showing;
        // 天下征戰開局表開著時藏起範例的「季末演出」鈕（它會改地圖城色）
        if (this._showBtn) this._showBtn.active = !this._showing && !worldTableOn();
        if (this._title) this._title.node.active = !this._showing;
        return lay.barH;
    }

    /** 直式：返回固定左下、季末演出右下、「回我城」在其上；自動演開關收起。 */
    private _layoutPortraitButtons(W: number, H: number, upp: number, inset: { top: number; bottom: number }): number {
        const c = portraitChrome({ W, H, unitsPerPt: upp, safeTop: inset.top, safeBottom: inset.bottom });
        this._ensurePortraitButtons();
        const put = (n: Node | null, r: BtnRect): void => {
            if (!n) return;
            n.getComponent(UITransform)?.setContentSize(r.w, r.h);
            n.setPosition(r.x, r.y, 0);
            const lb = n.getChildByName('label')?.getComponent(Label);
            if (lb) {
                lb.fontSize = Math.round(15 * upp);
                lb.lineHeight = lb.fontSize + 4;
            }
        };
        put(this._pBack, c.back);
        put(this._pShow, c.show);
        put(this._pHome, c.home);
        if (this._pReport) {
            put(this._pReport, c.report);
            this._pReport.active = !this._showing;
        }
        for (const n of [this._closeBtn, this._showBtn, this._autoBtn, this._reportBtn]) if (n) n.active = false;
        // 天下季報的共用按鈕直橫共用同一顆
        if (this._reportBtn && worldSeasonReportOn()) {
            this._reportHandle?.place(c.report.x, c.report.y, c.report.w, c.report.h);
            this._reportBtn.active = !this._showing;
        }
        if (this._pBack) this._pBack.active = true;
        if (this._pShow) this._pShow.active = !this._showing && !worldTableOn();
        if (this._title) this._title.node.active = !this._showing;
        this._cardBottom = c.cardBottom;
        this._skipAnchor = c.skip;
        return c.barH;
    }

    /** 直式三顆白瓷鈕（第一次進直式才建）；按鈕上起手的觸控不往面板冒泡，拖圖不會誤觸。 */
    private _ensurePortraitButtons(): void {
        if (this._pBack) return;
        const make = (name: string, text: string, kind: 'square' | 'sub', onTap: () => void): Node => {
            const n = child(this.node, name, 48, 48);
            const label = this._labelChild(n, 'label', 18, 0, 0);
            label.string = text;
            label.color = new Color(22, 66, 84, 255);
            const stop = (e: EventTouch): void => { e.propagationStopped = true; };
            for (const type of [Node.EventType.TOUCH_START, Node.EventType.TOUCH_MOVE, Node.EventType.TOUCH_CANCEL]) n.on(type, stop);
            n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                stop(e);
                onTap();
            });
            MaterialPlate.attach(n, { material: 'porcelain', kind });
            return n;
        };
        this._pBack = make('closePortrait', tr('ui.back', '返回'), 'square', () => this.hide());
        this._pShow = make('seasonShowPortrait', tr('world.map.seasonShow.btn', '季末演出'), 'sub', () => {
            if (this.onSeasonShowRequest) this.onSeasonShowRequest();
            else runSeasonShowDemo(this);
        });
        this._pHome = make('homeCityPortrait', tr('world.map.homeCity', '回我城'), 'sub', () => {
            const home = this._cities?.homeCityPosition();
            if (home) this._centerOn(home.x, home.y);
        });
        this._pHome.active = false;
        // 戰報入口（直式）：沿用同一瓷白按鈕元件；開關關著不建立
        if (WORLD_REPORT_ENABLED && !worldSeasonReportOn()) this._pReport = make('worldReportPortrait', tr('world.map.report.btn', '戰報'), 'sub', () => this._openReport());
    }

    /** 戰報：有外接的 onWorldReportRequest 就交給它；否則開本面板內的戰報畫面（沒資料顯示「目前沒有戰報」）。 */
    private _openReport(): void {
        if (this.onWorldReportRequest) { this.onWorldReportRequest(); return; }
        if (worldSeasonReportOn()) {
            this._seasonReport ??= openWorldSeasonReport(this.node, () => { this._seasonReport = null; });
            return;
        }
        if (!WORLD_REPORT_ENABLED) return;
        if (!this._reportOverlay) this._reportOverlay = new WorldReportOverlay(this.node, () => { /* 關閉後無需動作 */ });
        const ui = this.node.getComponent(UITransform);
        this._reportOverlay.open(ui?.width ?? 0, ui?.height ?? 0, this._reportView ?? { battles: [], transfers: [] }, reportTextOf());
    }

    private _refreshHomeButton(): void {
        const btn = this._pHome;
        const ui = this.node.getComponent(UITransform);
        if (!btn || !ui) return;
        btn.active = !!this._portrait && !this._showing && !this._war && !this._card?.active
            && homeButtonVisible(this._cities?.homeCityPosition() ?? null, this._panX, this._panY, this._fit * this._zoom, ui.width, ui.height, this._barH);
    }

    private _applyTransform(): void {
        if (!this._content) return;
        const s = this._fit * this._zoom;
        this._content.setScale(s, s, 1);
        this._content.setPosition(this._panX, this._panY - this._barH / 2, 0);
        this._cities?.setDetail(this._zoom);
        // 牌子節點已除以 zoom 抵銷縮放，這裡只給 fit；再乘 zoom 會重複放大（v55 直式州牌大 2.3 倍疊成一團）
        const ui = this.node.getComponent(UITransform);
        if (ui) {
            const upp = this._unitsPerPt(ui.height);
            this._cities?.setLabelBoost(this._portrait
                ? cityLabelBoost(upp, this._fit, OWNER_FONT, PORTRAIT_LABEL_PT)
                : cityLabelBoost(upp, this._fit, LABEL_FONT));
        }
        this._refreshHomeButton();
    }

    private _clampPan(W: number, H: number): void {
        const s = this._fit * this._zoom;
        const maxX = Math.max(0, (MAP_W * s - W) / 2);
        const maxY = Math.max(0, (MAP_H * s - (H - this._barH)) / 2);
        this._panX = Math.max(-maxX, Math.min(maxX, this._panX));
        this._panY = Math.max(-maxY, Math.min(maxY, this._panY));
    }

    private _setZoom(z: number): void {
        const ui = this.node.getComponent(UITransform);
        this._zoom = Math.max(ZOOM_MIN, Math.min(this._zoomMax(ui?.height ?? 0), z));
        if (ui) this._clampPan(ui.width, ui.height);
        this._applyTransform();
    }

    private _onTouchStart(e: EventTouch): void {
        e.propagationStopped = true; // 天下大地圖開著時，觸控不穿透到大廳
        const id = e.getID();
        const loc = e.getUILocation();
        this._pointers.start(id, loc.x, loc.y, Date.now());
        if (this._pointers.size === 1) this._moved = 0;
        if (this._pointers.size === 2) {
            this._pinchDist = this._pointerDist();
            // 直式：雙指過後不算點城
            if (this._portrait) this._moved = tapSlopUi(this._unitsPerPt(this.node.getComponent(UITransform)?.height ?? 0)) + 1;
        }
    }

    private _onTouchMove(e: EventTouch): void {
        e.propagationStopped = true; // 大地圖開著時，移動與滾輪也不穿透到大廳（與按下／放開一致）
        const id = e.getID();
        const prev = this._pointers.get(id);
        if (!prev) return;
        if (this._war) return; // 演出中不拖曳縮放
        const loc = e.getUILocation();
        const cur = new Vec2(loc.x, loc.y);
        const midBefore = this._portrait && this._pointers.size === 2 ? this._pointerMid() : null;
        this._pointers.move(id, cur.x, cur.y, Date.now());
        const ui = this.node.getComponent(UITransform);
        if (!ui) return;
        if (this._pointers.size === 1) {
            const dx = cur.x - prev.x;
            const dy = cur.y - prev.y;
            this._moved += Math.abs(dx) + Math.abs(dy);
            this._panX += dx;
            this._panY += dy;
            if (this._moved > tapSlopUi(this._unitsPerPt(ui.height))) this._needCenter = false;
            this._clampPan(ui.width, ui.height);
            this._applyTransform();
        } else if (this._pointers.size === 2) {
            const d = this._pointerDist();
            const ratio = this._pinchDist > 0 && d > 0 ? d / this._pinchDist : 1;
            this._needCenter = false;
            if (midBefore) this._pinchAt(midBefore, this._pointerMid(), ratio, ui);
            else if (ratio !== 1) this._setZoom(this._zoom * ratio);
            this._pinchDist = d;
            this._moved += tapSlopUi(this._unitsPerPt(ui.height)) + 1;
        }
    }

    private _onTouchEnd(e: EventTouch): void {
        e.propagationStopped = true; // 天下大地圖開著時，觸控不穿透到大廳
        const id = e.getID();
        const wasSingle = this._pointers.size === 1 && this._pointers.has(id);
        const loc = e.getUILocation();
        this._pointers.end(id);
        const ui = this.node.getComponent(UITransform);
        if (this._war) {
            if (wasSingle) this._war.tap(); // 點任何地方：加速 → 跳過 → 關閉
            return;
        }
        if (!wasSingle || this._moved > tapSlopUi(this._unitsPerPt(ui?.height ?? 0))) return;
        // e.target 不是面板本身代表點到了卡片或按鈕，不當作點地圖
        if (!mapTapAccepted(e.target === this.node, this._isUnderMap(e.target))) return;
        if (this._show?.running) {
            this._show.onBlankTap();
            return;
        }
        // 資訊卡與標題列沒有自己接觸控，蓋住的城不能被點到
        if (this._coveredAt(loc.x, loc.y)) return;
        this._pickAt(loc.x, loc.y);
    }

    /** 這一點是不是落在標題列或開著的資訊卡上。 */
    private _coveredAt(uiX: number, uiY: number): boolean {
        const ui = this.node.getComponent(UITransform);
        if (!ui) return false;
        const p = ui.convertToNodeSpaceAR(new Vec3(uiX, uiY, 0));
        if (p.y >= ui.height / 2 - this._barH) return true;
        const card = this._card?.active ? this._card.getComponent(UITransform) : null;
        if (!card) return false;
        const at = this._card!.position;
        return Math.abs(p.x - at.x) <= card.width / 2 && Math.abs(p.y - at.y) <= card.height / 2;
    }

    private _onWheel(e: EventMouse): void {
        e.propagationStopped = true; // 大地圖開著時，滾輪縮放不穿透到大廳
        const dy = e.getScrollY();
        if (dy === 0 || this._war) return;
        this._needCenter = false;
        this._setZoom(dy > 0 ? this._zoom / WHEEL_STEP : this._zoom * WHEEL_STEP);
    }

    private _pointerDist(): number {
        const pts = this._pointers.values();
        if (pts.length < 2) return 0;
        return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }

    private _pointerMid(): { x: number; y: number } {
        const [a, b] = this._pointers.values();
        const p = this.node.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3((a.x + b.x) / 2, (a.y + b.y) / 2, 0));
        return { x: p.x, y: p.y };
    }

    /** 直式雙指：以兩指中點為錨縮放並跟著中點平移。 */
    private _pinchAt(before: { x: number; y: number }, after: { x: number; y: number }, ratio: number, ui: UITransform): void {
        const s0 = this._fit * this._zoom;
        this._zoom = Math.max(ZOOM_MIN, Math.min(this._zoomMax(ui.height), this._zoom * ratio));
        const pan = anchoredPan(before, after, { x: this._panX, y: this._panY }, s0, this._fit * this._zoom, this._barH);
        this._panX = pan.x;
        this._panY = pan.y;
        this._clampPan(ui.width, ui.height);
        this._applyTransform();
    }

    /** 點在地圖內容（含地圖外的州牌）底下的節點。 */
    private _isUnderMap(target: Node): boolean {
        for (let n: Node | null = target; n; n = n.parent) if (n === this._content) return true;
        return false;
    }

    private _pickAt(uiX: number, uiY: number): void {
        const ui = this._content?.getComponent(UITransform);
        if (!ui || !this._cities) return;
        const local = ui.convertToNodeSpaceAR(new Vec3(uiX, uiY, 0));
        const scale = this._fit * this._zoom;
        const cityR = pickRadiusUi(this._unitsPerPt(this.node.getComponent(UITransform)?.height ?? 0)) / scale;
        // 同一點先看邊疆、再看州牌框、城，最後看州範圍（resolveMapPick 定優先序）
        const frontierId = frontierCardOn() ? this._frontierHitAt(local.x, local.y, cityR) : null;
        // 點到流亡小頭像：開原城的城卡（同點城的行為）
        const exileCityId = frontierId === null ? this._cities.exileAt(local.x, local.y) : null;
        if (exileCityId !== null) {
            const oc = this._cities.allCities().find((c) => c.id === exileCityId);
            if (oc) {
                if (this._openCityCardPage(oc)) return;
                this._showCard(oc);
                return;
            }
        }
        const labelId = this._cities.labelAt(local.x, local.y);
        // 只點得到目前畫得出來的城（名字縮放隱藏、無流亡標記的城不算）
        const city = this._cities.nearestDrawnCity(local.x, local.y, cityR);
        const provId = labelId ?? this._cities.provinceAt(local.x, local.y, PROVINCE_PICK_PX / scale);
        const pick = resolveMapPick({ frontier: frontierId !== null, label: labelId !== null, city: city !== null, province: provId !== null });
        switch (pick) {
            case 'frontier':
                if (this._openFrontierCard(frontierId!)) return;
                break;
            case 'city':
                if (this._openCityCardPage(city!)) return;
                this._showCard(city!);
                return;
            case 'province':
                if (this._openProvinceCityList(provId!)) return;
                // 名單功能關閉（旗標）或開不了時，點到城仍開城卡，不做死點
                if (city !== null) {
                    if (this._openCityCardPage(city)) return;
                    this._showCard(city);
                    return;
                }
                break;
            default:
                break;
        }
        this._hideCard();
    }

    /** 點邊疆部族剪影：最近且在半徑內就開部族說明卡（沿用城池卡模板），回傳是否承接。 */
    /** 點中的邊疆部族 id（半徑內最近者）；沒有回 null。 */
    private _frontierHitAt(x: number, y: number, radius: number): string | null {
        const pts: FrontierPoint[] = [];
        for (const id of Object.keys(TRIBE_NAMES)) {
            const p = this.frontierPoint(id);
            if (p) pts.push({ id, x: (p.x - 0.5) * MAP_W, y: (0.5 - p.y) * MAP_H });
        }
        return nearestFrontier(x, y, pts, radius);
    }

    private _openFrontierCard(hit: string): boolean {
        const tribe = (raidsJson as { tribes: Record<string, { provinces: string[] }> }).tribes[hit];
        const provs = (tribe?.provinces ?? []).map((pid) => {
            const pr = PROVINCES.find((q) => q.id === pid);
            return pr ? tr(`world.province.${pr.id}`, pr.name) : pid;
        });
        const input = frontierCardInput(
                tr(`world.frontier.${hit}`, TRIBE_NAMES[hit] ?? hit), provs, [], tr('world.map.card.frontierOwner', '邊疆部族'),
            );
        const page = openCityCardPage(this.node, { input, labels: this._cardLabels(), enabled: true, onClosed: () => { this._selected = null; } });
        return page !== null;
    }

    /** 點州牌開州→城池名單（開關預設關，關著回 false，照舊）；點城後關名單再開城池卡。 */
    private _openProvinceCityList(provId: string): boolean {
        if (!cityListEntryOn() || !this._cities) return false;
        const all = this._cities.allCities();
        const view = this._provinceListView(provId);
        const page = openCityListPage(this.node, {
            ...view,
            back: tr('ui.back', '返回'),
            empty: tr('world.citylist.empty', '這州還沒有城池'),
            enabled: true,
            switchProvince: (id) => this._provinceListView(id),
            onPick: (cityId) => {
                const c = all.find((q) => q.id === cityId);
                if (c && !this._openCityCardPage(c)) this._showCard(c);
            },
            onClosed: () => { this._selected = null; },
        });
        return page !== null;
    }

    /** 某州的名單內容：標題、城（含勢力色、兵糧簡述）、前後州導覽（循環）。 */
    private _provinceListView(provId: string): { title: string; cities: CityListEntry[]; strip: CityListStrip } {
        const all = this._cities ? this._cities.allCities() : [];
        const idx = Math.max(0, PROVINCES.findIndex((p) => p.id === provId));
        const prov = PROVINCES[idx];
        const n = PROVINCES.length;
        const pname = (p: { id: string; name: string } | undefined) => (p ? tr(`world.province.${p.id}`, p.name) : provId);
        const garrison = garrisonIndex(garrisonJson);
        const cities = citiesOfProvince(all, provId).map((c) => ({ id: c.id, name: cityName(c), color: this._owners.get(c.id)?.colorHex, grain: grainText(garrison.get(c.id), tr) }));
        const prev = PROVINCES[(idx - 1 + n) % n];
        const next = PROVINCES[(idx + 1) % n];
        return {
            title: tr('world.citylist.title', '{0}｜城池名單（共 {1} 城）').replace('{0}', pname(prov)).replace('{1}', String(cities.length)),
            cities,
            strip: { prev: { id: prev.id, name: pname(prev) }, next: { id: next.id, name: pname(next) }, label: pname(prov) },
        };
    }

    /** 說明卡文字（城池與邊疆部族共用）。 */
    private _cardLabels(): CityCardLabels {
        return {
                owner: tr('world.map.card.owner', '持有'),
                ownerNone: tr('world.map.owner.none', '無主'),
                ownerSome: tr('world.map.owner.some', '有主'),
                province: tr('world.map.card.province', '州'),
                exiled: tr('world.map.card.exiled', '流亡君主駐此'),
                sub: tr('world.map.card.sub', '城池說明'),
                back: tr('world.map.card.back', '返回'),
                history: tr('world.map.card.history', '易主與邊境紀錄'),
                older: tr('world.map.card.older', '更早 {n} 則未列'),
                population: tr('world.map.card.population', '人口'),
                garrison: tr('world.map.card.garrison', '守軍'),
                grain: tr('world.map.card.grain', '兵糧'),
        };
    }

    /** 點城說明卡新頁（開關預設關）：開著時承接並回傳 true，關著回 false 走舊卡。只整理現有資料，不新增事實。 */
    private _openCityCardPage(city: WorldCity): boolean {
        const owner = this._owners.get(city.id);
        const prov = PROVINCES.find((p) => p.id === city.province);
        const hist = this._history.get(city.id) ?? [];
        const lord = exiledLordAt(this._exiled, city.province);
        const frontierLines = this._frontierLinesOf(city.id);
        const page = openCityCardPage(this.node, {
            input: {
                name: cityName(city),
                ownerName: owner?.name ?? null,
                hasOwner: !!owner,
                province: prov ? tr(`world.province.${prov.id}`, prov.name) : city.province,
                exiledLord: lord ? (nationName(lord) ?? lord) : null,
                lines: [...frontierLines, ...hist, ...(this._recentEv.get(city.id) ?? [])],
                stats: { population: null, ...garrisonCardStats(garrisonIndex(garrisonJson).get(city.id), tr('world.map.card.provisional', '暫定'), tr) },
            },
            labels: this._cardLabels(),
            onClosed: () => { this._selected = null; },
        });
        if (page) this._selected = city;
        return page !== null;
    }

    private _showCard(city: WorldCity): void {
        if (!this._card || !this._cardName || !this._cardOwner || !this._cardProv) return;
        this._selected = city;
        const owner = this._owners.get(city.id);
        const prov = PROVINCES.find((p) => p.id === city.province);
        this._cardName.string = cityName(city);
        // 持有者有色但沒帶名字（本期只有州色）時寫「有主」，不可誤寫成無主
        const ownerText = owner ? (owner.name ?? tr('world.map.owner.some', '有主')) : tr('world.map.owner.none', '無主');
        this._cardOwner.string = tr('world.map.card.ownerLine', '持有：{0}').replace('{0}', ownerText);
        const provText = prov ? tr(`world.province.${prov.id}`, prov.name) : city.province;
        this._cardProv.string = tr('world.map.card.provinceLine', '州：{0}').replace('{0}', provText);
        const hist = this._history.get(city.id) ?? [];
        // 流亡君主所在州：州座仍在、勢力失城（PROG-2-12300），資訊卡標在最上面
        const lord = exiledLordAt(this._exiled, city.province);
        const frontierLines = this._frontierLinesOf(city.id);
        const recentEv = this._recentEv.get(city.id) ?? [];
        // 流亡標記的原城：只寫原城，不寫投靠誰
        const noteLines = this._isExileOrigin(city.id) ? [tr('world.map.exile.origin', '原城：{0}').replace('{0}', cityName(city))] : [];
        // 城主轉移：開關開且該城有紀錄、名字都查得到時才顯示「舊主 → 新主」
        const transferLines = transferCardLine(WORLD_REPORT_ENABLED, this._reportView, city.id, tr('world.report.transfer.line', '{0} → {1}'));
        const lines = [...(lord ? [tr('world.map.card.exiledLine', '流亡君主駐此：{0}').replace('{0}', nationName(lord) ?? lord)] : []), ...noteLines, ...(transferLines ? [transferLines] : []), ...frontierLines, ...hist, ...recentEv];
        if (this._cardHist) this._cardHist.string = lines.join('\n');
        // 按鈕列：己方城給買賣糧，其餘（敵方、無主）給打探；開關關著兩顆都不出現
        const mine = owner?.nationId === PLAYER_OWNER_ID;
        if (this._cardIntelBtn) this._cardIntelBtn.node.active = !mine;
        if (this._cardGranaryBtn) this._cardGranaryBtn.node.active = mine;
        this._layoutCard(lines.length);
        this._card.active = true;
        this._refreshHomeButton();
    }

    /** 近況行：部族＋行動，走翻譯鍵整句組（語序由譯文決定）。 */
    private _frontierLinesOf(cityId: string): string[] {
        return (this._frontierRecent.get(cityId) ?? []).map((p) => {
            const tribe = tr(`world.frontier.${p.tribeId}`, TRIBE_NAMES[p.tribeId] ?? p.tribeId);
            const act = p.repelled
                ? tr('world.frontier.recent.repelled', '被擊退')
                : tr(`world.frontier.recent.${p.kind}`, ACT_NAMES[p.kind] ?? '來犯');
            return tr('world.frontier.recent.line', '本季{0}{1}').replace('{0}', tribe).replace('{1}', act);
        });
    }

    /** 語系切換：標題、按鈕、州名、城名、卡片重畫（不重建節點）。 */
    private _onLocaleChanged(): void {
        if (this._title) this._title.string = tr('world.map.title', '天下大地圖');
        if (this._showLabel) this._showLabel.string = tr('world.map.seasonShow.btn', '季末演出');
        if (this._backLabel) this._backLabel.string = tr('ui.back', '返回');
        this._refreshAutoText?.();
        const portraitText: [Node | null, string][] = [
            [this._pBack, tr('ui.back', '返回')], [this._pShow, tr('world.map.seasonShow.btn', '季末演出')], [this._pHome, tr('world.map.homeCity', '回我城')],
        ];
        for (const [n, text] of portraitText) {
            const lb = n?.getChildByName('label')?.getComponent(Label);
            if (lb) lb.string = text;
        }
        this._cities?.setProvinces(PROVINCE_SEEDS.map((p) => ({ ...p, name: tr(`world.province.${p.id}`, p.name) })));
        this._cities?.refreshNames();
        if (this._selected && this._card?.active) this._showCard(this._selected);
    }

    /** 依易主紀錄行數重畫卡片底並重排文字（沒有紀錄時維持原高度，不留空段落）。 */
    private _layoutCard(histLines: number): void {
        if (!this._card || !this._cardBg) return;
        this._cardLines = histLines;
        // 直式：字級與卡片依 upp 放大到約 14 點，置於下方置中；橫式 k＝1，維持左下角原位（加高往上長）
        const parentUi = this.node.getComponent(UITransform);
        const W = parentUi?.width ?? 0;
        const H = parentUi?.height ?? 0;
        const upp = this._unitsPerPt(H);
        const portrait = W < H;
        const edge = portrait ? CARD_EDGE * upp : CARD_EDGE;
        const k = cardScale(W, H, upp, CARD_W, CARD_HIST_FONT, edge);
        const cw = CARD_W * k;
        // 按鈕列高度（開關關著為 0，版面與原來一致）
        const row = (intelOn() || granaryOn()) ? CARD_BTN_ROW : 0;
        const h = (histLines > 0 ? CARD_H + histLines * CARD_HIST_LINE_H + 8 : CARD_H) * k + row;
        const ui = this._card.getComponent(UITransform);
        if (ui) ui.setContentSize(cw, h);
        const g = this._cardBg;
        g.clear();
        g.fillColor = new Color(40, 30, 22, 232);
        g.strokeColor = new Color(214, 188, 128, 255);
        g.lineWidth = 2;
        g.roundRect(-cw / 2, -h / 2, cw, h, 10 * k);
        g.fill();
        g.stroke();
        // 字級（橫式等於原設計字級）與位置
        // 超寬自動縮字：各行放不下時縮到可讀下限（直式 14 點、橫式 0.7 倍），不溢出卡片
        const textW = (cw - 2 * 10 * k) / CARD_TEXT_SLOT_RATIO;
        const fitLabel = (lb: Label | null, base: number, texts: readonly string[], y: number): void => {
            if (!lb) return;
            const pt = base * k;
            const size = Math.round(cardTextFont(texts, pt, textW, cardFloorFont(portrait, upp, pt)));
            lb.fontSize = size;
            lb.lineHeight = size + 4;
            lb.node.setPosition(0, y, 0);
        };
        fitLabel(this._cardName, 20, [this._cardName?.string ?? ''], h / 2 - 22 * k);
        fitLabel(this._cardOwner, 15, [this._cardOwner?.string ?? ''], h / 2 - 48 * k);
        fitLabel(this._cardProv, 15, [this._cardProv?.string ?? ''], h / 2 - 78 * k);
        if (this._cardHist) {
            this._cardHist.node.active = histLines > 0;
            const histTexts = (this._cardHist.string ?? '').split('\n');
            const histPt = CARD_HIST_FONT * k;
            const histSize = Math.round(cardTextFont(histTexts, histPt, textW, cardFloorFont(portrait, upp, histPt)));
            this._cardHist.fontSize = histSize;
            this._cardHist.lineHeight = CARD_HIST_LINE_H * k;
            this._cardHist.node.setPosition(0, -h / 2 + row + (histLines * CARD_HIST_LINE_H * k) / 2 + 8 * k, 0);
        }
        // 按鈕列貼在卡片最下方，單顆置中
        for (const btn of [this._cardIntelBtn, this._cardGranaryBtn]) {
            btn?.place(0, -h / 2 + row / 2, CARD_BTN_SIZE, CARD_BTN_SIZE);
        }
        if (parentUi) {
            const c = cardCenter(W, H, cw, h, edge, portrait);
            // 直式：墊高到返回／季末演出兩鈕上方
            this._card.setPosition(c.x, portrait ? -H / 2 + this._cardBottom + h / 2 : c.y, 0);
        }
    }

    /**
     * 資訊卡的近 3 季易主紀錄（城 id → 已組好的文字行，新的在前）；沒給或空陣列的城不顯示該段。
     * 卡片正開著時立即更新。
     */
    public setExiledLords(lords: readonly ExiledLord[]): void {
        this._exiled = lords;
        this._refreshExiledMarks();
        if (this._selected && this._card?.active) this._showCard(this._selected);
    }

    /** 換季事件城（城 id 清單）：地圖城旁畫小標記；只重畫。 */
    public setCityEvents(cityIds: readonly string[]): void {
        this._cities?.setEventCities(cityIds);
    }

    /** 地圖上流亡標記跟著流亡清單與地理資料走（兩者任一先到都會重算）。 */
    private _refreshExiledMarks(): void {
        const notes = exileNotesOf(this._exiled, this._geo?.cities ?? []);
        this._cities?.setExiledCities(notes.map((n) => ({ cityId: n.originCityId, nationId: n.nationId })));
    }

    /** 這座城是否為某位流亡君主的原城（有流亡標記）。 */
    private _isExileOrigin(cityId: string): boolean {
        return exileNotesOf(this._exiled, this._geo?.cities ?? []).some((n) => n.originCityId === cityId);
    }

    /** 戰報資料（城主轉移）；開關關著時不影響畫面。 */
    public setWorldReportView(view: WorldReportView | null): void {
        this._reportView = view;
        if (this._selected && this._card?.active) this._showCard(this._selected);
    }

    public setCityOwnerHistory(lines: Readonly<Record<string, readonly string[]>>): void {
        this._history = new Map(Object.entries(lines));
        if (this._selected && this._card?.active) this._showCard(this._selected);
    }

    /** 資訊卡的近三季大事（城 id → 文字行）；沒給或空陣列的城不顯示該段。卡片正開著時立即更新。 */
    public setCityRecentEvents(lines: Readonly<Record<string, readonly string[]>>): void {
        this._recentEv = new Map(Object.entries(lines));
        if (this._selected && this._card?.active) this._showCard(this._selected);
    }

    /** 掛上城卡按鈕的回呼（WorldMapEntry 用來開 IntelGranaryPanel）。 */
    public setIntelOpener(fn: ((kind: 'intel' | 'granary', cityId: string) => void) | null): void {
        this._intelOpener = fn;
    }

    private _openIntelFromCard(kind: 'intel' | 'granary'): void {
        if (this._selected && this._intelOpener) this._intelOpener(kind, this._selected.id);
    }

    private _hideCard(): void {
        this._selected = null;
        if (this._card) this._card.active = false;
        this._refreshHomeButton();
    }

    /**
     * 開啟季末天下演出（PROG-2-12240）：打開面板、地圖回到全圖，依腳本演七段。
     * 腳本由 buildShowScript 產生（吃 SeasonShowPlanner／Headlines／Rumor 的輸出）；由 WorldMapEntry.openSeasonShow 呼叫。
     */
    public openSeasonShow(input: ShowScriptInput, extra: Pick<SeasonShowStartOptions, 'seasonLabel' | 'onFinish' | 'onAction' | 'onCityCaptured'>): SeasonParadeLayer | null {
        const script = buildShowScript(input);
        if (!script.plan.enabled) return null;
        if (!this.node.active) this.show();
        this.setFrontierSeason(input.graded);
        if (!this._content) return null;
        if (!this._show) {
            this._show = new SeasonParadeLayer({
                root: this.node,
                content: this._content,
                mapW: MAP_W,
                mapH: MAP_H,
                geo: () => this._geo,
                mapScale: () => this._fit * this._zoom,
                resetView: () => this.resetView(),
                unitsPerPt: () => this._unitsPerPt(this.node.getComponent(UITransform)?.height ?? 0),
                frame: () => this._showFrame(),
                owners: () => this._owners,
                centerOn: (x, y) => this._centerOn(x, y),
                panNow: () => {
                    const s = this._fit * this._zoom;
                    return { x: -this._panX / s, y: -this._panY / s };
                },
                setShowing: (on) => this._setShowing(on),
                chromeFade: (a) => this._setChromeAlpha(a),
                zoomTo: (z) => this._showZoom(z),
                portrait: async (id) => (await borrowGeneralBust(id)) ?? borrowGeneralPortrait(id),
                texture: (path, inset) => this._showTexture(path, inset),
                done: () => { if (this._closeAfterShow) this.hide(); },
            });
        }
        this._ownerFx = ownerChangeFxOn(input.tuning);
        this._show.start({ script, tuning: input.tuning, ...extra, onCityCaptured: extra.onCityCaptured ?? this.onCityCaptured ?? undefined });
        return this._show;
    }

    /** 事件特寫的既有貼圖（meta 是 texture 型，包成 SpriteFrame；同一路徑只包一次） */
    private readonly _showFrames = new Map<string, Promise<SpriteFrame | null>>();

    private _showTexture(path: string, inset: number): Promise<SpriteFrame | null> {
        let hit = this._showFrames.get(path);
        if (!hit) {
            hit = this._res.load<Texture2D>(path, 'texture').then((lease) => {
                if (!lease) return null;
                this._showLeases.push(lease);
                const frame = new SpriteFrame();
                frame.texture = lease.asset;
                frame.insetLeft = frame.insetRight = frame.insetTop = frame.insetBottom = inset;
                return frame;
            }, () => {
                this._showFrames.delete(path);
                return null;
            });
            this._showFrames.set(path, hit);
        }
        return hit;
    }

    /** 事件特寫推鏡：相對全圖的倍率，平移夾回邊界 */
    private _showZoom(z: number): void {
        const ui = this.node.getComponent(UITransform);
        this._zoom = z;
        if (ui) this._clampPan(ui.width, ui.height);
        this._applyTransform();
    }

    private _showFrame(): { W: number; H: number; barH: number; closeX: number; closeY: number; closeW: number } {
        const ui = this.node.getComponent(UITransform);
        const close = this._closeBtn;
        // 直式返回鍵在左下：跳過鈕與標題改用右上虛擬點當錨
        if (this._portrait) return { W: ui?.width ?? 0, H: ui?.height ?? 0, barH: this._barH, closeX: this._skipAnchor.x, closeY: this._skipAnchor.y, closeW: 0 };
        return {
            W: ui?.width ?? 0,
            H: ui?.height ?? 0,
            barH: this._barH,
            closeX: close?.position.x ?? 0,
            closeY: close?.position.y ?? 0,
            closeW: close?.getComponent(UITransform)?.width ?? 0,
        };
    }

    /** 把地圖內容座標 (x, y) 移到畫面中央（超出邊界時夾住）。 */
    private _centerOn(x: number, y: number): void {
        const ui = this.node.getComponent(UITransform);
        if (!ui) return;
        const s = this._fit * this._zoom;
        this._panX = -x * s;
        this._panY = -y * s;
        this._clampPan(ui.width, ui.height);
        this._applyTransform();
    }


    /** 這次演出是自己把大地圖打開的：按「完成」就收掉地圖，讓底下的戰報出來 */
    public closeWhenShowDone(): void {
        this._closeAfterShow = true;
    }

    /** 季節特效入口：season 來自 GameClock.currentSeason（1 春 2 夏 3 秋 4 冬）；未知傳 null。 */
    public setSeasonFx(seasonIndex: number | null): void {
        this._seasonIndex = seasonIndex;
        this._applySeasonFx();
    }

    /** 演出中、面板關閉時收起；直橫轉向時重鋪滿。特效節點不接收點擊。 */
    private _applySeasonFx(): void {
        const ui = this.node.getComponent(UITransform);
        const effects = worldSeasonFxEffects({
            enabled: WORLD_SEASON_FX_ON,
            seasonIndex: this.node.active && !this._showing ? this._seasonIndex : null,
            weather: null,
            dateKey: '',
        });
        if (!ui || effects.length === 0 || !this._content) {
            this._seasonFx?.stop();
            return;
        }
        if (!this._seasonFx) {
            const n = new Node('WorldSeasonFx');
            n.layer = this.node.layer;
            n.addComponent(UITransform);
            this.node.addChild(n);
            // 疊在地圖內容之上、頂欄與按鈕之下；全圖半透明，不擋字
            if (this._content.parent === this.node) n.setSiblingIndex(this._content.getSiblingIndex() + 1);
            this._seasonFx = n.addComponent(AmbientWeatherLayer);
        }
        this._seasonFx.node.getComponent(UITransform)?.setContentSize(ui.width, ui.height);
        this._seasonFx.show(effects, ui.width, ui.height, true);
    }

    private _setShowing(on: boolean): void {
        this._showing = on;
        this._applySeasonFx();
        if (!on) this._setChromeAlpha(1);
        // 季末演出照原本鋪滿畫面、逐城平移；結束回到看得到全圖
        this._zoom = ZOOM_MIN;
        if (on) this._hideCard();
        this._frontier?.setArrowsHidden(on);
        const ui = this.node.getComponent(UITransform);
        if (ui) this._layoutButtons(ui.width, ui.height);
        if (ui) this._clampPan(ui.width, ui.height);
        this._applyTransform();
        if (!on) this._tryCenter();
    }

    /** 季末演出圖層（QA 與測試用）。 */
    get seasonShow(): SeasonParadeLayer | null {
        return this._show;
    }

    /** 地圖回到全圖（不縮放、不平移）。 */
    public resetView(): void {
        this._zoom = ZOOM_MIN;
        this._panX = 0;
        this._panY = 0;
        // 直式：回全圖後重新對準玩家城（relayout 內執行）
        this._needCenter = true;
        this._relayout();
    }

    // --- QA 掛鉤（WorldMapQaTarget） ---
    public open(): void {
        this.show();
    }

    public close(): void {
        this.hide();
    }

    /** 開面板時 Canvas 上不存在就建立（QA 用）。 */
    public static mountOnCanvas(): WorldMapPanel | null {
        const canvas = find('Canvas');
        return canvas ? WorldMapPanel.ensure(canvas) : null;
    }

    /** 目前選到的城（測試與 QA 用）。 */
    get selectedCityId(): string | null {
        return this._selected?.id ?? null;
    }

    get animRunning(): number {
        return this._anim?.runningCount ?? 0;
    }
}

/** 模組載入時註冊 QA 掛鉤（7456 console：__worldMapQa.open()／play(job)）。 */
installWorldMapQaHook(() => WorldMapPanel.mountOnCanvas());

/** ?seasonShowDemo=1 時自動演一輪季末天下演出（7456 驗收）。 */
/**
 * 示範入口經由 WorldMapEntry.open() 開面板，才會接上 onCityCaptured（易主換色與紀錄）。
 * 只掛裸面板時，演出播到失城就沒人接，易主卡永遠沒紀錄（PROG-2-12283）。
 */
installSeasonShowDemoHook(() => {
    const canvas = find('Canvas');
    if (!canvas) return null;
    const entry = new WorldMapEntry(canvas);
    const panel = entry.open();
    // 示範沒有大廳勢力圖：許昌原屬曹魏，失城改劉備才有「魏→蜀」（PROG-2-12285）
    if (panel) entry.seedCityOwner('xuchang', 'wei');
    return panel;
});

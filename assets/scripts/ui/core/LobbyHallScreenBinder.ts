// @spec-source → 大廳系統規格書 doc_spec_0002 E-6；UI-2-0149（UI-2-0123 子項）：幕府大廳另開入口
/**
 * LobbyHallScreenBinder — 把 lobby-hall-screen 的 runtime 行為接到已建好的畫面上。
 *
 * - 以 _ucufId 找右下角推進一季鈕、底部五鈕與場景面板（任務牆、祭壇、世家，UI-2-0152），點擊轉成注入的動作
 *   （畫面轉出的是 panel，不是 Button，所以直接聽 TOUCH_END）。
 * - 依季節序號與當地小時解析主題（HallTheme），交給 LobbyHallThemeApplier／LobbyHallThemeNodeView 套到節點。
 * - 在畫面根節點下加一層季節粒子（HallSeasonFxLayer），換季時重撒。
 * - 沙盤群組之後、粒子之下加一層 Q 版武將人群（HallStageCrowd＋LobbyHallStageController，UI-2-0150），
 *   開啟期間每隔 STAGE_TICK_SEC 秒 tick 一次（點位本身 60 秒才輪換）。
 * - 以 sandbox 為勢力圖視窗、map-ping 為事件標記掛 HallMapTurnPlayer，換季時播聚焦序列（UI-2-0151）。
 * LobbyScene 只負責掛 host、載設定檔、把動作接到既有流程。
 * Unity 對照：像掛在大廳 Canvas 上的 Presenter，持有主題綁定器與粒子層，按鈕事件往外拋。
 */
import { Label, Layout, Node, Sprite, UITransform, Widget, view } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { withTapSfx } from './UiTapSfx';
import { loadGeneralAvatar } from './GeneralAvatarLoader';
import { bindAvatarTalk, unbindAvatarTalk } from './AvatarTalkBubble';
import type { HallMapEvent, HallMapLayout, HallMapTurnStep } from '../../core/systems/HallMapFocusPlanner';
import { hallBgLandscapeScale, hallBgPortraitRect } from '../../core/systems/HallBackgroundFit';
import { HallBubbleState } from '../../core/systems/HallBubbleState';
import { clampWalkFloor, landscapeMaxFootY, landscapeSideMargin, landscapeStageFootY, resolveHallLandscapeChrome, resolveHallLandscapeText, resolveHallStreetBottom, setHallHonorGap, setHallStreetBottom, setHallStreetChrome, type HallLandscapeChrome, type LandscapeStageOptions } from '../../core/systems/HallLandscapeChrome';
import { STREET_ENTRY_LAYOUT } from './LobbyEntryLayout';
import { cssPerDesignUnit } from './ShortLandscapeText';
import { HallLandscapeFit, HallPortraitFit, HallThemeConfig, resolveHallTheme } from '../../core/systems/HallTheme';
import type { HallSeason, HallSeasonFxConfig } from '../../core/systems/HallSeasonFx';
import type { HallStageCast } from '../../core/systems/HallStageDirector';
import { LOBBY_HALL_WALL_PIN_TEXT, type LobbyHallWallView } from '../../core/systems/LobbyHallWallView';
import type { LobbyHallAltarView } from './LobbyHallAltarView';
import type { HallStageDecor } from '../../core/systems/HallStageCrowdPose';
import type { HallStageLayout } from '../../core/systems/HallStagePlanner';
import { HallActiveMissionStrip } from '../components/HallActiveMissionStrip';
import type { PinnedMissionView } from '../../core/mission/MissionReactionCards';
import { HallMapTurnPlayer } from '../components/HallMapTurnPlayer';
import { HallMapOwnerLayer } from '../components/HallMapOwnerLayer';
import type { HallMapOwnerMark } from '../../core/systems/HallMapOwnership';
import { HallSeasonFxLayer } from '../components/HallSeasonFxLayer';
import { HallSunBeamLayer } from '../components/HallSunBeamLayer';
import { AmbientWeatherLayer } from '../components/AmbientWeatherLayer';
import { parseForcedWeather, resolveAmbientPlan } from '../../core/systems/AmbientWeatherFx';
import { deriveHallWeather, hallWeatherDateKey, hallWeatherProvince } from '../../core/systems/HallWeather';
import { hallPortraitWander } from '../../core/systems/HallPortraitLayout';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { uiPx } from '../kit/UiKitNodes';
import { landscapeTalkPlace, type LandscapeTalkPlace } from '../../shared/LandscapeTalkPlace';
import { talkDialogLayout } from '../../shared/TalkDialogLayout';
import { dressTalkDialog, UI_TALK_BACK } from '../kit/UiTalkDialog';
import { talkSeconds } from '../../shared/TalkDialogLayout';
import { UiRunningBar } from '../kit/UiRunningBar';
import { HallStageCrowd } from '../components/HallStageCrowd';
import { hallCrowdReactionOf } from '../../core/systems/HallCrowdReaction';
import type { HallPairPoint } from '../../core/systems/HallPairTalk';
import { LobbyHallStageController } from './LobbyHallStageController';
import type { HallWanderData } from '../../shared/lobby/wanderSupport';
import { LobbyHallThemeApplier } from './LobbyHallThemeApplier';
import { LobbyHallThemeNodeView } from './LobbyHallThemeNodeView';
import { findUcufNode } from './UcufNodeLookup';
import { dressLobbyHall } from './LobbyMaterialSkin';
import { WorldMapEntry } from '../world/WorldMapEntry';
import { mountSeasonAutoShow } from '../world/SeasonCycleMount';
import { GAME_SESSION_EVENTS } from '../../core/managers/GameSession';
import { peekOrientation } from './OrientationManager';
import { ensurePortraitAvatarSprite, mountPortraitHudIcons, placePortraitHallTime, setDockBadge, setPortraitAvatarFrame, type PortraitHudIconDeps } from './LobbyPortraitHud';

/** 底部導覽列比按鈕多出的高度（版面原本 84 對 76） */
const DOCK_ROW_PAD = 8;
/** 底部導覽距畫面底（版面 lobby-hall-screen.dock 的 widget.bottom） */
const DOCK_BOTTOM = 24;

/** 任務牆牆頭計數字樣的最小寬度（容得下「未接取 4・進行中 2 件」） */
const WALL_COUNT_MIN_WIDTH = 170;
/** 勢力圖演出的跳過列：設計座標，頂端距離與寬高待整合建置截圖確認 */
const MAP_SKIP_BAR_TOP = 150;
const MAP_SKIP_BAR_WIDTH = 340;
const MAP_SKIP_BAR_HEIGHT = 48;
const MAP_SKIP_BTN_WIDTH = 150;
const MAP_SKIP_BTN_GAP = 20;

/** 直屏牆面最多顯示的任務卡數 */
const WALL_PORTRAIT_MAX_ROWS = 3;
/** 橫屏牆面最多顯示的任務卡數：第 4 張會被底部「展開軍務牆／內政牆」鈕蓋住第二行，其餘走展開 */
const WALL_LANDSCAPE_MAX_ROWS = 3;

export type LobbyHallDockId = 'sortie' | 'generals' | 'domestic' | 'training' | 'shop';

export const LOBBY_HALL_DOCK_IDS: readonly LobbyHallDockId[] = ['sortie', 'generals', 'domestic', 'training', 'shop'];

/** 場景面板：設計稿 data-ucuf-id 的後綴 */
export type LobbyHallPanelId = 'wall-left' | 'wall-right' | 'altar' | 'clan';

export const LOBBY_HALL_PANEL_IDS: readonly LobbyHallPanelId[] = ['wall-left', 'wall-right', 'altar', 'clan'];

/** 左右任務牆 */
export type LobbyHallWallId = 'wall-left' | 'wall-right';
export const LOBBY_HALL_WALL_IDS: readonly LobbyHallWallId[] = ['wall-left', 'wall-right'];

/** 牆面節點結構（設計稿順序）：牆頭、任務列…、頁尾（「展開軍務牆」）；牆頭與頁尾不算任務列 */
export function splitWallNodes(wall: Node): { head: Node | null; rows: Node[]; footer: Node | null } {
    const [head, ...rest] = wall.children;
    if (!head || rest.length === 0) return { head: head ?? null, rows: [], footer: null };
    return { head, rows: rest.slice(0, rest.length - 1), footer: rest[rest.length - 1] };
}

/** 人群 tick 間隔（秒）；點位 60 秒才輪換，這裡只是檢查頻率 */
export const STAGE_TICK_SEC = 5;

/** 點到在場武將後，泡泡要顯示的內容（由 LobbyScene 依自薦任務／聊天台詞決定） */
export interface HallActorTapView {
    /** 泡泡抬頭：「{name}：」 */
    name: string;
    text: string;
    /** 有值＝這位武將正在自薦任務：泡泡顯示「交給你／再議」，按「交給你」才呼叫 onAccept；沒有就是單純聊天（不顯示選項、自動收起） */
    volunteer?: { onAccept: () => void; /** 按「再議」才呼叫（逾時收起不算）；閒置提案用來記「下次吧」 */ onDecline?: () => void; /** 覆寫「交給你」字樣（晉升導流用） */ acceptLabel?: string; /** 覆寫「再議」字樣 */ declineLabel?: string };
}

/** 聊天泡泡停留秒數取自設定檔 bubbleSeconds；自薦任務要讓玩家有時間決定，停久一點 */
export const VOLUNTEER_BUBBLE_SEC = 8;

export interface LobbyHallStageDepsInput {
    readonly layout: HallStageLayout;
    readonly decor: HallStageDecor;
    readonly refreshSpots: (nowSec: number) => void;
    readonly cast: () => HallStageCast;
    readonly nowSec: () => number;
    /** 走動設定（data/hall-map/hall-wander.json）；null 或沒給時人群維持原本的靜態小人 */
    readonly wander?: HallWanderData | null;
    /** 點到武將時決定泡泡內容；回傳 null 就不開泡泡 */
    readonly onActorTap?: (generalId: string) => HallActorTapView | null;
    /** 舞台互聊前問一次：大廳上方開著面板、開場中就不說 */
    readonly canPairTalk?: () => boolean;
}

export interface LobbyHallScreenDeps {
    readonly themeConfig: HallThemeConfig | null;
    readonly fxConfig: HallSeasonFxConfig | null;
    /** 右下角「推進一季」鈕（PROG-2-9953，手機拇指位置）（PROG-2-9116：大廳不會關閉，原本的返回鈕沒有作用，改成換季入口） */
    readonly onAdvanceSeason: () => void;
    /** 點名牌（主將名／官職行）：宿主在沒有主將時開選人畫面 */
    readonly onNameplate?: () => void;
    readonly onDock: (id: LobbyHallDockId) => void;
    /** 場景面板點擊；未提供時面板不接點擊 */
    readonly onPanel?: (id: LobbyHallPanelId) => void;
    /** 點牆上第 rowIndex 張任務卡（與 setWall 的列順序一致）；未提供時只有整面牆可點（PROG-2-9123） */
    readonly onWallRow?: (wall: LobbyHallWallId, rowIndex: number) => void;
    /** 點牆底的「展開軍務牆／內政牆」 */
    readonly onWallExpand?: (wall: LobbyHallWallId) => void;
    /** 點牆下緣置頂的進行中任務晶片（PROG-2-9966）：開該任務詳情 */
    readonly onWallActive?: (missionId: string) => void;
    /** 人群設定；設定檔沒載到時為 null，不建人群層 */
    readonly stage?: LobbyHallStageDepsInput | null;
    /** 勢力圖三態版面；沒載到時為 null，不掛地圖播放 */
    readonly mapLayout?: HallMapLayout | null;
    /** 勢力圖演出的跳過鈕文字（由場景用 i18n 給）；沒給就不建跳過列 */
    readonly mapSkipLabels?: { readonly skip: string; readonly skipAll: string } | null;
}

export interface LobbyHallTopbarView {
    /** 金＝國家公庫（軍務／政務／外交） */
    gold?: number | string;
    /** 銀兩＝家族（商業／民生任務、婚嫁、學府） */
    silver?: number | string;
    gems?: number | string;
    food?: number | string;
    troops?: number | string;
    officerSubtitle?: string;
    /** 直屏頂列：主將名（粗體大字）與「官職 X · 勢力」一行；橫屏不用 */
    portraitLeadName?: string;
    portraitOfficerLine?: string;
    /** 橫屏名牌上行：玩家勢力名 */
    factionName?: string;
    timeLabel?: string;
    /** 世家總覽卡片兩行字（取代設計稿示意文字） */
    clanSubtitle?: string;
    clanLine?: string;
}

/** 節點本身或第一個子節點上的 Label 套字；找不到 Label 時不動 */
function setText(node: Node | null | undefined, text: string): void {
    if (!node) return;
    const label = node.getComponent(Label) ?? node.children[0]?.getComponent(Label) ?? null;
    if (!label) return;
    const charMode = Label.CacheMode?.CHAR ?? 2;
    const noneMode = Label.CacheMode?.NONE ?? 0;
    if (label.cacheMode === charMode) {
        label.cacheMode = noneMode;
    }
    label.string = text;
}

/** 任務資料還沒就緒時牆頭計數處顯示的字樣 */
export const HALL_WALL_LOADING_TEXT = '整理軍情中…';

/** 綁定器自建、緊接在沙盤後面的圖層節點名稱 */
const LAYER_NAMES: readonly string[] = ['HallStageCrowd', 'HallSeasonFx'];

/** 版面裡沙盤群組（sandbox-group）的固定尺寸 */
const HALL_SANDBOX_WIDTH = 1920;
const HALL_SANDBOX_HEIGHT = 1080;

/** 計算大廳底欄子選單的水平置中偏移，使選單對齊觸發按鈕且不超出大廳左右邊界。 */
export function computeSubMenuCenterX(
    dockCenterX: number,
    hallWidth: number,
    menuWidth: number,
    margin = 24,
): number {
    if (!Number.isFinite(dockCenterX) || !Number.isFinite(hallWidth) || hallWidth <= 0) return 0;
    const safeMenuW = Number.isFinite(menuWidth) && menuWidth > 0 ? menuWidth : 0;
    const halfLimit = Math.max(0, hallWidth / 2 - safeMenuW / 2 - margin);
    return Math.max(-halfLimit, Math.min(halfLimit, dockCenterX));
}

export class LobbyHallScreenBinder {
    private readonly _applier: LobbyHallThemeApplier;
    private _fx: HallSeasonFxLayer | null = null;
    private _fxSeason: HallSeason | null = null;
    private _crowd: HallStageCrowd | null = null;
    private _sunBeams: HallSunBeamLayer | null = null;
    private _weatherFx: AmbientWeatherLayer | null = null;
    private _stage: LobbyHallStageController | null = null;
    private _bubbleTimer: ReturnType<typeof setTimeout> | null = null;
    /** 泡泡同一時間只有一個：誰開著、計時代號（連點不疊、舊計時不誤關） */
    private readonly _bubble = new HallBubbleState();
    /** 設計稿原本的選項字樣（「交給你／再議」），被晉升導流覆寫後用來還原 */
    private _choiceDefaults: { accept: string; decline: string } | null = null;
    /** 「交給你」要做什麼；泡泡收起時清空 */
    private _bubbleAccept: (() => void) | null = null;
    private _bubbleDecline: (() => void) | null = null;
    private _talkButtons: UiButtonHandle[] = [];
    private _map: HallMapTurnPlayer | null = null;
    /** 勢力圖州色圖層（PROG-2-10479）：掛在地圖 content 節點上 */
    private _mapOwners: HallMapOwnerLayer | null = null;
    /** 點迷你勢力圖開天下大地圖疊層（PROG-2-12206） */
    private readonly _worldMap = new WorldMapEntry(this._screenRoot);
    private readonly _tickStage = (): void => {
        if (this._stage && this._deps.stage) this._stage.tick(this._deps.stage.nowSec());
    };

    /** screenRoot：畫面根節點（layout root，例如 LobbyHallScreen）。 */
    constructor(private readonly _screenRoot: Node, private readonly _deps: LobbyHallScreenDeps) {
        this._applier = new LobbyHallThemeApplier(new LobbyHallThemeNodeView(_screenRoot));
        this._fitBackground();
        this._bindTap('lobby-hall-screen.back', () => _deps.onAdvanceSeason());
        this._bindNameplate();
        for (const id of LOBBY_HALL_DOCK_IDS) this._bindTap(`lobby-hall-screen.dock-${id}`, () => _deps.onDock(id));
        const onPanel = _deps.onPanel;
        if (onPanel) for (const id of LOBBY_HALL_PANEL_IDS) this._bindTap(`lobby-hall-screen.${id}`, () => onPanel(id));
        this._bindWallTargets();
        this._bindTap('lobby-hall-screen.sandbox', () => this._worldMap.open());
        // 換季自動演季末天下（PROG-2-12294）：地圖資料載入後才掛 sink
        try {
            // 直屏先跳過天下地圖演出，換季只給文字季報（總 PM 12/16）；勢力圖可由左側小鈕手動開，所以歸屬照樣要更新
            mountSeasonAutoShow(
                services().session, this._worldMap,
                (fn) => { services().event.on(GAME_SESSION_EVENTS.WorldSeasonReport, fn); },
                () => peekOrientation() !== 'portrait',
            );
        } catch {
            /* 季序旁路掛不上不擋大廳（測試環境或服務未就緒） */
        }
        if (WorldMapEntry.demoFlagged()) setTimeout(() => this._worldMap.runDemoIfFlagged(), 1500);
        // QA 掛鉤（?qaWorldMap=1，僅預覽模式）：進大廳後自動開天下大地圖
        if (WorldMapEntry.qaOpenFlagged()) setTimeout(() => this._worldMap.open(), 1500);
        // 設計稿牆上寫死的範例任務不可被玩家看到或點到：真任務資料到之前先收成載入狀態（PROG-2-9130）
        this.setWallsLoading();
        this._bindBubbleChoices();
        if (_deps.mapLayout) this._map = this._createMapPlayer(_deps.mapLayout);
        if (this._map && _deps.mapSkipLabels) this._createMapSkipBar(this._map, _deps.mapSkipLabels);
        if (_deps.stage) this._createStage(_deps.stage);
        if (_deps.fxConfig) this._fx = this._createFxLayer(_deps.fxConfig);
    }

    /** 視窗比 16:9 寬時放大底圖蓋滿左右，不拉寬變形 */
    private _fitBackground(): void {
        const bg = findUcufNode(this._screenRoot, 'lobby-hall-screen.hall-bg');
        if (!bg) return;
        const size = view.getVisibleSize();
        if (peekOrientation() === 'portrait') return; // 直屏等主題決定用哪張圖後再擺（_fitPortrait）
        const scale = hallBgLandscapeScale(size.width, size.height);
        bg.setScale(scale, scale, 1);
    }

    /** 直屏：整張背景等比放大裁切（不拉寬變形），停掉版面的四邊貼齊改由程式給尺寸；人群跟著下移 */
    private _fitPortrait(fit: HallPortraitFit): void {
        const size = view.getVisibleSize();
        const bg = findUcufNode(this._screenRoot, 'lobby-hall-screen.hall-bg');
        if (bg) {
            const widget = bg.getComponent(Widget);
            if (widget) widget.enabled = false;
            const sprite = bg.getComponent(Sprite);
            if (sprite) sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            const rect = hallBgPortraitRect(size.width, size.height, fit.zoom, fit.aspect);
            bg.getComponent(UITransform)?.setContentSize(rect.width, rect.height);
            bg.setScale(1, 1, 1);
            bg.setPosition(0, rect.y, 0);
        }
        this._crowd?.node.setPosition(0, -size.height * fit.crowdDropRatio, 0);
    }

    /** 橫屏：底圖在 cover 倍率上再乘資料檔 zoom（只改 scale，位置沿用版面）；人群跟著下移 */
    private _fitLandscape(fit: HallLandscapeFit): void {
        const size = view.getVisibleSize();
        const bg = findUcufNode(this._screenRoot, 'lobby-hall-screen.hall-bg');
        if (bg) {
            const scale = hallBgLandscapeScale(size.width, size.height, fit.zoom);
            bg.setScale(scale, scale, 1);
        }
        this._crowd?.node.setPosition(0, -size.height * fit.crowdDropRatio, 0);
    }

    /** 橫屏版面：左右兩側的版面名稱（用節點名找；這些節點的左右邊距要不小於安全區） */
    private static readonly SIDE_NODES: readonly string[] = ['LobbyHallScreen_div_3', 'LobbyHallScreen_section_1', 'LobbyHallScreen_section_2', 'LobbyHallScreen_div_61', 'LobbyHallScreen_div_67', 'LobbyHallScreen_div_16'];
    /** 節點名 → 版面原始左右邊距（避免重複套用時越加越大） */
    private readonly _sideBase = new Map<string, { left: number; right: number }>();
    private readonly _fontBase = new Map<Node, number>();

    /** 橫屏：底部導覽放大、字級跟著放大、左右安全區、告知「出去逛逛」放大倍率；只在橫屏分支呼叫 */
    private _applyLandscapeChrome(cfg: NonNullable<NonNullable<HallThemeConfig['landscape']>['chrome']>): void {
        const frame = view.getFrameSize();
        const design = view.getDesignResolutionSize();
        const scale = cssPerDesignUnit(frame.width, frame.height, design.width, design.height);
        const chrome = resolveHallLandscapeChrome(cfg, scale);
        setHallStreetChrome(chrome.streetScale, chrome.sideInset);
        setHallHonorGap(cfg.honorWallGap);
        // 矮螢幕：逛逛鈕抬高，讓「推進一季」上方有間距（0 = 沿用版面預設）
        setHallStreetBottom(resolveHallStreetBottom(cfg, scale, chrome.streetScale, STREET_ENTRY_LAYOUT.bottomFrac * design.height));
        this._applyLandscapeSides(chrome);
        this._applyLandscapeDock(chrome);
        this._applyLandscapeText(resolveHallLandscapeText(cfg, scale));
    }

    /** Short landscape only (empty list otherwise): resize nodes and raise fonts, then re-run widgets and layouts */
    private _applyLandscapeText(specs: ReturnType<typeof resolveHallLandscapeText>): void {
        const touched: Node[] = [];
        for (const spec of specs) {
            const node = this._findDescendantByName(this._screenRoot, spec.name);
            if (!node) continue;
            const transform = node.getComponent(UITransform);
            if (transform) transform.setContentSize(spec.width ?? transform.width, spec.height ?? transform.height);
            const widget = node.getComponent(Widget);
            if (widget) {
                if (spec.top !== undefined && widget.isAlignTop) widget.top = spec.top;
                if (spec.bottom !== undefined && widget.isAlignBottom) widget.bottom = spec.bottom;
                if (spec.right !== undefined && widget.isAlignRight) widget.right = spec.right;
            }
            const parent = node.parent?.getComponent(UITransform);
            if (transform && parent && spec.alignLeft !== undefined) node.setPosition(spec.alignLeft + transform.width / 2 - parent.width / 2, node.position.y, 0);
            if (transform && parent && spec.alignRight !== undefined) node.setPosition(parent.width / 2 - spec.alignRight - transform.width / 2, node.position.y, 0);
            const layout = node.getComponent(Layout);
            if (layout && spec.padLeft !== undefined) layout.paddingLeft = spec.padLeft;
            if (layout && spec.padTop !== undefined) layout.paddingTop = spec.padTop;
            const label = node.getComponent(Label);
            if (label && spec.font !== undefined) {
                label.fontSize = spec.font;
                label.lineHeight = spec.font + 4;
                if (spec.clip) label.overflow = Label.Overflow.CLAMP;
            }
            touched.push(node);
        }
        for (const node of touched) node.getComponent(Widget)?.updateAlignment();
        for (const node of touched) for (const child of node.children) if (child.name.endsWith('_baseSkin')) child.getComponent(Widget)?.updateAlignment();
        for (const node of touched) node.getComponent(Layout)?.updateLayout();
        for (const node of touched) node.parent?.getComponent(Layout)?.updateLayout();
    }

    private _applyLandscapeSides(chrome: Readonly<HallLandscapeChrome>): void {
        for (const name of LobbyHallScreenBinder.SIDE_NODES) {
            const node = this._findDescendantByName(this._screenRoot, name);
            const widget = node?.getComponent(Widget);
            if (!node || !widget) continue;
            let base = this._sideBase.get(name);
            if (!base) {
                base = { left: widget.left, right: widget.right };
                this._sideBase.set(name, base);
            }
            if (widget.isAlignLeft) widget.left = landscapeSideMargin(base.left, chrome);
            if (widget.isAlignRight) widget.right = landscapeSideMargin(base.right, chrome);
            widget.updateAlignment();
        }
    }

    private _applyLandscapeDock(chrome: Readonly<HallLandscapeChrome>): void {
        const dock = findUcufNode(this._screenRoot, 'lobby-hall-screen.dock');
        if (!dock) return;
        const rowHeight = chrome.dockHeight + DOCK_ROW_PAD;
        dock.getComponent(UITransform)?.setContentSize(dock.getComponent(UITransform)?.contentSize.width ?? 0, rowHeight);
        for (const id of LOBBY_HALL_DOCK_IDS) {
            const btn = findUcufNode(this._screenRoot, `lobby-hall-screen.dock-${id}`);
            if (!btn) continue;
            btn.getComponent(UITransform)?.setContentSize(chrome.dockWidth, chrome.dockHeight);
            for (const label of btn.getComponentsInChildren(Label)) {
                label.node.getComponent(UITransform)?.setContentSize(chrome.dockWidth, chrome.dockHeight);
                const base = this._fontBase.get(label.node) ?? label.fontSize;
                this._fontBase.set(label.node, base);
                label.fontSize = Math.round(base * chrome.dockFontScale);
                label.lineHeight = Math.round(Math.max(label.lineHeight, label.fontSize + 4));
            }
        }
        dock.getComponent(Layout)?.updateLayout();
        dock.getComponent(Widget)?.updateAlignment();
    }

    /** 顯示或隱藏場景面板（例如家族系統未解鎖時隱藏世家） */
    setPanelVisible(id: LobbyHallPanelId, visible: boolean): void {
        const node = findUcufNode(this._screenRoot, `lobby-hall-screen.${id}`);
        if (node) node.active = visible;
    }

    /** 依節點名稱深度優先尋找子孫節點 */
    /** 直屏名牌：主將名在上（大字、粗體、單行截斷）、官職行在下（小字），兩行互不重疊 */
    private _stackPortraitNameplate(): void {
        const name = this._findDescendantByName(this._screenRoot, 'LobbyHallScreen_div_6');
        const office = this._findDescendantByName(this._screenRoot, 'LobbyHallScreen_div_7');
        const box = name?.parent;
        const boxSize = box?.getComponent(UITransform);
        if (!name || !office || !box || !boxSize) return;
        const nameLabel = name.getComponent(Label);
        const officeLabel = office.getComponent(Label);
        if (nameLabel) {
            nameLabel.isBold = true;
            nameLabel.fontSize = 36;
            nameLabel.lineHeight = 42;
            nameLabel.overflow = Label.Overflow.CLAMP;
        }
        if (officeLabel) {
            officeLabel.fontSize = 24;
            officeLabel.lineHeight = 30;
            officeLabel.overflow = Label.Overflow.CLAMP;
        }
        // 兩行都錨在左上，由上往下排；行高取實際節點高度，避免官職字壓到名字
        const width = boxSize.width;
        const height = boxSize.height;
        const left = -width * boxSize.anchorX;
        let top = height * (1 - boxSize.anchorY);
        for (const row of [name, office]) {
            const transform = row.getComponent(UITransform);
            if (!transform) continue;
            transform.setAnchorPoint(0, 1);
            transform.setContentSize(width, transform.height);
            row.setPosition(left, top, 0);
            top -= transform.height;
        }
    }

    private _findDescendantByName(root: Node, name: string): Node | null {
        if (root.name === name) return root;
        for (const child of root.children) {
            const hit = this._findDescendantByName(child, name);
            if (hit) return hit;
        }
        return null;
    }

    /** 同步幕府大廳頂列資源、官職主將與季節時辰 */
    /** Top bar value label of a resource; reward numbers fly to it */
    resourceNode(res: string): Node | null {
        const name = ({ gold: 'LobbyHallScreen_span_1', silver: 'LobbyHallScreen_silver_value', gems: 'LobbyHallScreen_span_2', grain: 'LobbyHallScreen_span_3', troops: 'LobbyHallScreen_span_4' } as Partial<Record<string, string>>)[res];
        if (!name) return null; // 頂欄沒有的資源（士氣、盲盒、知識）不飛
        const node = this._findDescendantByName(this._screenRoot, name);
        return node?.activeInHierarchy ? node : null;
    }

    setTopbar(view: LobbyHallTopbarView): void {
        const formatVal = (val: number | string | undefined): string | null => {
            if (val === undefined) return null;
            return typeof val === 'number'
                ? Math.max(0, Math.floor(val)).toLocaleString('en-US')
                : String(val);
        };
        const applyField = (nodeName: string, text: string | null, ucufId?: string): void => {
            if (text === null) return;
            const node = (ucufId ? findUcufNode(this._screenRoot, ucufId) : null)
                ?? this._findDescendantByName(this._screenRoot, nodeName);
            setText(node, text);
        };
        // 資源數值缺值一律顯示 0，不讓模板預設的「—」留在畫面上
        applyField('LobbyHallScreen_span_1', formatVal(view.gold ?? 0));
        applyField('LobbyHallScreen_silver_value', formatVal(view.silver ?? 0));
        applyField('LobbyHallScreen_span_2', formatVal(view.gems ?? 0));
        applyField('LobbyHallScreen_span_3', formatVal(view.food ?? 0));
        applyField('LobbyHallScreen_span_4', formatVal(view.troops ?? 0));
        if (view.officerSubtitle !== undefined) {
            if (peekOrientation() === 'portrait' && view.portraitLeadName !== undefined && view.portraitOfficerLine !== undefined) {
                applyField('LobbyHallScreen_div_6', view.portraitLeadName);
                applyField('LobbyHallScreen_div_7', view.portraitOfficerLine);
                this._stackPortraitNameplate();
            } else {
                if (view.factionName !== undefined) applyField('LobbyHallScreen_div_6', view.factionName);
                applyField('LobbyHallScreen_div_7', view.officerSubtitle);
            }
            this._syncLeadAvatar();
        }
        if (view.clanSubtitle !== undefined) applyField('LobbyHallScreen_div_70', view.clanSubtitle);
        if (view.clanLine !== undefined) applyField('LobbyHallScreen_div_71', view.clanLine);
        if (view.timeLabel !== undefined) {
            applyField('LobbyHallScreen_div_10', view.timeLabel, 'lobby-hall-screen.hall-time');
        }
    }

    /** 直屏：左側直排小圖示鈕（許願、勢力圖），取代天下地圖縮圖與祭壇面板 */
    mountPortraitIcons(deps: Omit<PortraitHudIconDeps, 'onMap'>): void {
        placePortraitHallTime(this._screenRoot);
        mountPortraitHudIcons(this._screenRoot, { ...deps, onMap: () => this._worldMap.open() });
        dressLobbyHall(this._screenRoot);
    }

    /** 底欄按鈕右上角件數紅點（0 件隱藏） */
    setDockBadge(dockId: LobbyHallDockId, count: number): void {
        setDockBadge(findUcufNode(this._screenRoot, `lobby-hall-screen.dock-${dockId}`), count);
    }

    private _leadAvatarId: string | null = null;

    /** 左上角頭像：設計稿上是固定的張飛圖，改成跟著目前主將（頭像與「主將 xxx」同一人） */
    private _syncLeadAvatar(): void {
        const leadId = services().session.leadGeneralId;
        if (!leadId) { this._clearLeadAvatar(); return; }
        if (leadId === this._leadAvatarId) return;
        const portrait = peekOrientation() === 'portrait';
        const node = this._findDescendantByName(this._screenRoot, 'skinLayer_LobbyHallScreen_img_1');
        // 直屏：設計稿的頭像貼圖會被拉成橫向壓扁，改畫圓形頭像節點，原貼圖層關掉
        const circle = portrait ? ensurePortraitAvatarSprite(this._screenRoot) : null;
        if (circle && node) node.active = false;
        const sprite = circle ?? node?.getComponent(Sprite);
        if (!sprite) return;
        this._leadAvatarId = leadId;
        bindAvatarTalk(sprite.node, leadId);
        void loadGeneralAvatar(leadId).then((frame) => {
            if (frame && leadId === this._leadAvatarId && sprite.isValid) {
                if (circle) setPortraitAvatarFrame(sprite, frame); else sprite.spriteFrame = frame;
            }
        });
    }

    /** 沒有主將：收掉上一位主將的頭像，不讓名牌寫「請選主將」卻還掛著人 */
    private _clearLeadAvatar(): void {
        if (this._leadAvatarId === null) return;
        this._leadAvatarId = null;
        const portrait = peekOrientation() === 'portrait';
        const sprite = portrait
            ? ensurePortraitAvatarSprite(this._screenRoot)
            : this._findDescendantByName(this._screenRoot, 'skinLayer_LobbyHallScreen_img_1')?.getComponent(Sprite);
        if (sprite) sprite.spriteFrame = null;
        unbindAvatarTalk(sprite?.node);
    }

    /**
     * 祭壇面板套字（UI-2-0154）。依設計稿節點順序：第 1 個子節點是面板頭（巡次、下一巡），
     * 第 2 個是插槽列，每格依序為品名與狀態。
     */
    setAltar(view: LobbyHallAltarView): void {
        const altar = findUcufNode(this._screenRoot, 'lobby-hall-screen.altar');
        const [head, slotRow] = altar?.children ?? [];
        if (!head || !slotRow) return;
        setText(head.children[0], view.headText);
        setText(head.children[1], view.nextRoundText);
        slotRow.children.forEach((slotNode, i) => {
            const slot = view.slots[i];
            slotNode.active = !!slot;
            if (!slot) return;
            setText(slotNode.children[0], slot.title);
            setText(slotNode.children[1], slot.status);
        });
    }

    /**
     * 任務牆套字（UI-2-0153）。依設計稿節點順序：第 1 個子節點是牆頭（標題、計數），
     * 接著是任務列（標題、獎勵、難度徽章、可選的置頂標記），最後是頁尾；多的列隱藏。
     */
    setWall(id: 'wall-left' | 'wall-right', view: LobbyHallWallView): void {
        const wall = findUcufNode(this._screenRoot, `lobby-hall-screen.${id}`);
        if (!wall || wall.children.length < 2) return;
        const { head, rows: rowNodes } = splitWallNodes(wall);
        if (!head) return;
        setText(head.children[1], view.countText);
        // 設計稿的計數框只有 33 寬，「未接取 N・進行中 M 件」會被縮成約 9px：放寬到牆頭放得下的寬度，
        // 字級改用卡片副標的字級（牆頭總寬 360，標題 173，計數框不能再寬，否則牆頭會被撐出面板）
        const countNode = head.children[1];
        const countTransform = countNode?.getComponent(UITransform);
        const countLabel = countNode?.getComponent(Label);
        if (countTransform && countLabel && countTransform.width < WALL_COUNT_MIN_WIDTH) {
            const metaLabel = rowNodes[0]?.children[1]?.getComponent(Label);
            if (metaLabel) {
                countLabel.fontSize = metaLabel.fontSize;
                countLabel.lineHeight = metaLabel.lineHeight;
            }
            // 計數框沒有 Layout 排版，加寬會以中心向兩側長：把右緣釘回原位，只往左長，才不會凸出牆面板
            const grow = WALL_COUNT_MIN_WIDTH - countTransform.width;
            countTransform.width = WALL_COUNT_MIN_WIDTH;
            const pos = countNode.position;
            countNode.setPosition(pos.x - grow * (1 - countTransform.anchorX), pos.y, pos.z);
            countLabel.horizontalAlign = Label.HorizontalAlign.RIGHT;
            countLabel.overflow = Label.Overflow.SHRINK;
            head.getComponent(Layout)?.updateLayout();
        }
        // 直屏一面牆只放 3 張卡，橫屏也是 3 張（第 4 張被頁尾鈕蓋住），其餘走「展開」頁尾
        const maxRows = peekOrientation() === 'portrait' ? WALL_PORTRAIT_MAX_ROWS : WALL_LANDSCAPE_MAX_ROWS;
        rowNodes.forEach((rowNode, i) => {
            const row = i < maxRows ? view.rows[i] : undefined;
            rowNode.active = !!row;
            if (!row) return;
            const pin = rowNode.children[3] ?? null;
            setText(rowNode.children[0], row.title);
            // 沒有置頂標記節點的列，把已接取併進獎勵那行
            setText(rowNode.children[1], row.pinned && !pin ? `${row.meta}（已接取）` : row.meta);
            setText(rowNode.children[2], row.difficulty);
            if (pin) {
                pin.active = row.pinned;
                if (row.pinned) setText(pin, LOBBY_HALL_WALL_PIN_TEXT);
            }
        });
    }

    private readonly _strips = new Map<LobbyHallWallId, HallActiveMissionStrip>();
    /** 直拿牆面藏著，兩面牆的進行中任務合成一條可點開的小條（使用者實機回報 1226） */
    private _runningBar: UiRunningBar | null = null;
    private readonly _pinned = new Map<LobbyHallWallId, PinnedMissionView>();

    /** 牆下緣置頂進行中任務（小頭像＋剩餘季數，最多 3 個，其餘「+N」；PROG-2-9966） */
    setActiveMissions(id: LobbyHallWallId, view: PinnedMissionView): void {
        this._pinned.set(id, view);
        if (peekOrientation() === 'portrait') {
            for (const strip of this._strips.values()) strip.node.active = false;
            this._runningBar ??= new UiRunningBar(this._screenRoot, (missionId) => this._deps.onWallActive?.(missionId));
            const all = Array.from(this._pinned.values()).flatMap((v) => v.items);
            const more = Array.from(this._pinned.values()).reduce((n, v) => n + v.more, 0);
            this._runningBar.set(all.map((item) => ({ id: item.missionId, name: item.generalName, seasonsLeft: item.seasonsLeft })), more);
            return;
        }
        this._runningBar?.set([]);
        let strip = this._strips.get(id);
        if (!strip) {
            const wall = findUcufNode(this._screenRoot, `lobby-hall-screen.${id}`);
            if (!wall) return;
            strip = new HallActiveMissionStrip(wall, (missionId) => this._deps.onWallActive?.(missionId));
            this._strips.set(id, strip);
        }
        strip.set(view);
    }

    /** 某任務在牆上置頂的晶片節點（派出泡泡定位用）；沒有回 null */
    activeChipOf(missionId: string): Node | null {
        const inBar = this._runningBar?.nodeOf(missionId);
        if (inBar) return inBar;
        for (const strip of this._strips.values()) {
            const node = strip.chipNodeOf(missionId);
            if (node) return node;
        }
        return null;
    }

    /** 任務資料就緒前的牆面：隱藏所有任務列（含設計稿的範例列），計數處顯示載入字樣 */
    setWallsLoading(): void {
        for (const id of ['wall-left', 'wall-right'] as const) this.setWall(id, { countText: HALL_WALL_LOADING_TEXT, rows: [] });
    }

    /** 派遣任務後呼叫：高難任務讓在場武將集體反應（大廳 §E-5，PROG-2-1740）；其他難度或沒有人群時不動 */
    reactToDispatch(difficulty: string): void {
        const reaction = hallCrowdReactionOf(difficulty);
        if (reaction && this._crowd) this._crowd.react(reaction);
    }

    /** 在場可說話的武將 id；沒有人群時回空陣列（PROG-2-11238） */
    talkableIds(): string[] {
        return this._crowd?.talkableIds() ?? [];
    }

    /** 某位在場武將的泡泡錨點（名牌節點）；不在場回 null（PROG-2-11238） */
    talkAnchorOf(generalId: string): Node | null {
        return this._crowd?.talkAnchorOf(generalId) ?? null;
    }

    /** 在場武將的舞台座標，相鄰武將互聊用（PROG-2-11395）；沒有人群時回空陣列，不丟錯 */
    nearbyPoints(): readonly HallPairPoint[] {
        return this._crowd?.nearbyPoints() ?? [];
    }

    /** 人群名牌顯示開關：子選單蓋在大廳上層時暫藏，並一併收起開啟中的泡泡避免重疊 */
    setCrowdTagsVisible(visible: boolean): void {
        if (!visible) this._closeBubble();
        this._crowd?.setTagsVisible(visible);
    }

    /** 取得指定底欄按鈕相對於大廳根節點的水平中心座標（設計座標）。 */
    getDockButtonCenterX(dockId: LobbyHallDockId): number | null {
        const node = findUcufNode(this._screenRoot, `lobby-hall-screen.dock-${dockId}`);
        if (!node) return null;
        const rootTransform = this._screenRoot.getComponent(UITransform);
        if (rootTransform && node.worldPosition) {
            return rootTransform.convertToNodeSpaceAR(node.worldPosition).x;
        }
        return node.position.x + (node.parent?.position.x ?? 0);
    }

    /** 播放換季聚焦序列；沒有地圖播放器時不動 */
    playMapTurn(steps: readonly HallMapTurnStep[]): void {
        this._map?.playTurn(steps);
    }

    /** 州色圖層換一批標記（換季、事件、勢力變動後呼叫） */
    refreshMapOwners(marks: readonly HallMapOwnerMark[]): void {
        this._mapOwners?.render(marks);
        this._worldMap.setMarks(marks);
    }

    /** 換季事件的城旁標記（大地圖）；與州色同一時機換 */
    refreshCityEvents(events: readonly HallMapEvent[]): void {
        this._worldMap.setCityEvents(events);
    }

    /** 開大廳時呼叫：立刻排站位並開始定時輪換 */
    openStage(): void {
        if (!this._stage || !this._crowd || !this._deps.stage) return;
        this._stage.open(this._deps.stage.nowSec());
        this._crowd.unschedule(this._tickStage);
        this._crowd.schedule(this._tickStage, STAGE_TICK_SEC);
    }

    /** 場景銷毀時呼叫：只停輪換計時器，不碰正在一起被銷毀的人群節點（PROG-2-9103） */
    stopStageTicking(): void {
        this._crowd?.unschedule(this._tickStage);
        // A pending bubble timeout would otherwise walk the destroyed screen tree
        if (this._bubbleTimer) {
            clearTimeout(this._bubbleTimer);
            this._bubbleTimer = null;
        }
    }

    /** 離開大廳時呼叫：停止輪換並清掉人群 */
    closeStage(): void {
        if (!this._stage || !this._crowd) return;
        this._crowd.unschedule(this._tickStage);
        this._closeBubble();
        this._stage.close();
    }

    /** 手動立即刷新舞臺人群標記與站位（PROG-2-9610） */
    refreshStage(nowSec: number): void {
        this._stage?.tick(nowSec);
    }

    /** 依遊戲季節（1~4）與當地小時套主題；設定檔沒載到時不動畫面。 */
    refresh(seasonIndex: number, hour: number, festivalId: string | null = null): void {
        const config = this._deps.themeConfig;
        if (!config) return;
        const theme = resolveHallTheme({ seasonIndex, hour, festivalId, portrait: peekOrientation() === 'portrait' }, config);
        this._applier.apply(theme);
        if (theme.portraitFit) this._fitPortrait(theme.portraitFit);
        else if (theme.landscapeFit) {
            this._fitLandscape(theme.landscapeFit);
            if (config.landscape?.chrome) this._applyLandscapeChrome(config.landscape.chrome);
        }
        if (this._fx && theme.fxSeason !== this._fxSeason) {
            this._fxSeason = theme.fxSeason;
            this._fx.setSeason(theme.fxSeason);
        }
        this._refreshWeather(seasonIndex, theme.daypart);
        // Last: the theme above paints its own skins.
        dressLobbyHall(this._screenRoot);
    }

    /** Screen-only weather for the home-city province: sunbeams on clear days, plus particles. */
    private _refreshWeather(seasonIndex: number, daypart: 'day' | 'night'): void {
        // The static design sunrays sit above the wall panels and ignore weather; the beam layer replaces them.
        const designRays = findUcufNode(this._screenRoot, 'lobby-hall-screen.sunrays');
        if (designRays) designRays.active = false;
        let seat: string | null = null;
        try {
            seat = services().session.playerHallMapSeat;
        } catch {
            /* session not ready: use the default province */
        }
        const dateKey = hallWeatherDateKey(new Date());
        const weather = deriveHallWeather({ province: hallWeatherProvince(seat), seasonIndex, dateKey });
        const forced = parseForcedWeather(typeof location === 'undefined' ? null : location.search);
        const plan = resolveAmbientPlan({ weather, seasonIndex, dateKey, forced });
        const size = view.getVisibleSize();
        this._weatherFx = this._weatherFx ?? this._createWeatherLayer();
        this._weatherFx.show(plan.effects, size.width, size.height, daypart === 'day');
        // Weather particles replace the season particles so the two never stack.
        if (this._fx) this._fx.node.active = plan.effects.length === 0;
        this._sunBeams = this._sunBeams ?? this._createSunBeamLayer();
        this._sunBeams?.show(plan.sky, daypart, size.width, size.height);
    }

    /** Above characters, below the top bar and panels. */
    private _createWeatherLayer(): AmbientWeatherLayer {
        const node = new Node('HallWeatherFx');
        node.layer = this._screenRoot.layer;
        node.addComponent(UITransform);
        this._insertAfterSandbox(node);
        return node.addComponent(AmbientWeatherLayer);
    }

    /** Directly above the background (and night tint), so characters, panels and text stay on top. */
    private _createSunBeamLayer(): HallSunBeamLayer | null {
        const backdrop = findUcufNode(this._screenRoot, 'lobby-hall-screen.night-tint')
            ?? findUcufNode(this._screenRoot, 'lobby-hall-screen.hall-bg');
        const parent = backdrop?.parent;
        if (!backdrop || !parent) return null;
        const node = new Node('HallSunBeams');
        node.layer = this._screenRoot.layer;
        node.addComponent(UITransform);
        // The hall host survives scene changes: drop the layer left by an earlier binder.
        for (const stale of parent.children.filter((child) => child.name === node.name)) {
            stale.removeFromParent();
            stale.destroy();
        }
        parent.addChild(node);
        node.setSiblingIndex(backdrop.getSiblingIndex() + 1);
        return node.addComponent(HallSunBeamLayer);
    }

    /**
     * 武將對話泡泡（issue #2099 第 6 項；Issue #2135 改為由武將觸發）：平常收起，點到在場武將才出現。
     * 設計稿最後一列是「交給你／再議」兩顆選項（轉出來是 panel 不接點擊）：自薦任務時「交給你」呼叫 onAccept，
     * 兩顆都收起泡泡；單純聊天時整列隱藏。點泡泡本體也收起（#2107-9）；選項按鈕的觸控先處理，不會被本體吃掉。
     */
    /** 同步泡泡分離式陰影（${bubble.name}_CssShadow）顯示與層級，避免殘留或壓住泡泡 */
    private _syncBubbleShadow(bubble: Node, visible: boolean): void {
        const parent = bubble.parent;
        if (!parent) return;
        const shadow = parent.getChildByName(`${bubble.name}_CssShadow`);
        if (!shadow) return;
        shadow.active = visible;
        if (visible) {
            shadow.setSiblingIndex(parent.children.length - 1);
            bubble.setSiblingIndex(parent.children.length - 1);
        }
    }

    private _bindBubbleChoices(): void {
        const bubble = findUcufNode(this._screenRoot, 'lobby-hall-screen.bubble');
        if (!bubble) return;
        // 選項列＝有兩個以上子節點的那一列（執行期另插的陰影等節點沒有子節點）
        const choiceRow = bubble.children.filter(child => child.children.length >= 2 && child.name !== UI_TALK_BACK && !child.name.startsWith('UiButton:')).pop();
        // 設計稿的示範對話不該一直掛在畫面上
        bubble.active = false;
        this._syncBubbleShadow(bubble, false);
        bubble.off(Node.EventType.TOUCH_END);
        bubble.on(Node.EventType.TOUCH_END, () => this._closeBubble());
        if (!choiceRow) return;
        const [accept, decline] = choiceRow.children;
        this._choiceDefaults = { accept: (accept.getComponent(Label) ?? accept.children[0]?.getComponent(Label))?.string ?? '', decline: (decline.getComponent(Label) ?? decline.children[0]?.getComponent(Label))?.string ?? '' };
        accept.off(Node.EventType.TOUCH_END);
        accept.on(Node.EventType.TOUCH_END, () => {
            const onAccept = this._bubbleAccept;
            this._closeBubble();
            onAccept?.();
        });
        decline.off(Node.EventType.TOUCH_END);
        decline.on(Node.EventType.TOUCH_END, () => {
            const onDecline = this._bubbleDecline;
            this._closeBubble();
            onDecline?.();
        });
    }

    /** 收起泡泡並讓那位武將繼續走（泡泡先被點掉、逾時、離開大廳都走這裡） */
    private _closeBubble(): void {
        if (this._bubbleTimer) {
            clearTimeout(this._bubbleTimer);
            this._bubbleTimer = null;
        }
        const bubble = findUcufNode(this._screenRoot, 'lobby-hall-screen.bubble');
        if (bubble?.isValid) {
            bubble.active = false;
            this._syncBubbleShadow(bubble, false);
        }
        const actor = this._bubble.close();
        this._bubbleAccept = null;
        this._bubbleDecline = null;
        if (actor) this._crowd?.releaseActor(actor);
    }

    /** 計時到期：只收起本次開啟的那個泡泡（代號對不上代表已被新泡泡取代） */
    private _expireBubble(token: number): void {
        this._bubbleTimer = null;
        const actor = this._bubble.expire(token);
        if (actor === null) return;
        const bubble = findUcufNode(this._screenRoot, 'lobby-hall-screen.bubble');
        if (bubble?.isValid) {
            bubble.active = false;
            this._syncBubbleShadow(bubble, false);
        }
        this._bubbleAccept = null;
        this._bubbleDecline = null;
        this._crowd?.releaseActor(actor);
    }

    /** 外面要開其他面板（或子選單蓋上來）時呼叫：收起泡泡並放行武將 */
    hideBubble(): void {
        this._runningBar?.close();
        this._closeBubble();
    }

    /** 點到在場武將：依內容開泡泡並回傳該武將要停多久；沒有內容回傳 undefined（用預設停留） */
    private _openActorBubble(generalId: string, input: LobbyHallStageDepsInput): number | undefined {
        const content = input.onActorTap?.(generalId) ?? null;
        const bubble = findUcufNode(this._screenRoot, 'lobby-hall-screen.bubble');
        if (!content || !bubble) return undefined;
        const parts = bubble.children.filter(child => child.name !== UI_TALK_BACK && !child.name.startsWith('UiButton:'));
        const [nameLabel, textLabel] = parts;
        const choiceRow = parts.filter(child => child.children.length >= 2).pop();
        setText(nameLabel, content.name);
        setText(textLabel, content.text);
        if (choiceRow) {
            choiceRow.active = !!content.volunteer;
            // 選項字樣：有覆寫就用覆寫，否則還原設計稿預設（節點重用，避免殘留上次的字）
            const defaults = this._choiceDefaults;
            if (content.volunteer && defaults) {
                setText(choiceRow.children[0], content.volunteer.acceptLabel ?? defaults.accept);
                setText(choiceRow.children[1], content.volunteer.declineLabel ?? defaults.decline);
            }
        }
        // 換人：先放行被擠掉的上一位（同一人連點不放行，只刷新計時）
        const opened = this._bubble.open(generalId);
        if (opened.previous && opened.previous !== generalId) this._crowd?.releaseActor(opened.previous);
        this._bubbleAccept = content.volunteer?.onAccept ?? null;
        this._bubbleDecline = content.volunteer?.onDecline ?? null;
        const seconds = Math.max(content.volunteer ? VOLUNTEER_BUBBLE_SEC : (input.wander?.bubbleSeconds ?? 2), talkSeconds(content.text));
        bubble.active = true;
        // 設計稿的泡泡夾在勢力圖等元件之間，跟著頭頂移動後會被蓋住，開啟時拉到最上層並同步陰影
        bubble.setSiblingIndex(bubble.parent ? bubble.parent.children.length - 1 : 0);
        // 原設計稿的影子是舊尺寸的，穿了新版面就不顯示
        this._syncBubbleShadow(bubble, false);
        const place = this._landscapeTalk(bubble, generalId, content.text, !!content.volunteer);
        dressTalkDialog(bubble, nameLabel, textLabel, choiceRow ?? null, place?.maxWidth ?? bubble.parent?.getComponent(UITransform)?.width ?? 0,
            content.text, generalId, () => loadGeneralAvatar(generalId));
        this._porcelainChoices(bubble, choiceRow ?? null, place, content.text);
        if (place) this._pinBubble(bubble, place.hCenter, place.top);
        else this._placeBubbleAbove(bubble, generalId);
        if (this._bubbleTimer) clearTimeout(this._bubbleTimer);
        this._bubbleTimer = setTimeout(() => this._expireBubble(opened.token), seconds * 1000);
        return seconds;
    }

    /** 橫拿的對白框位置；直拿或找不到人回 null（走原本的定位） */
    private _landscapeTalk(bubble: Node, generalId: string, text: string, hasChoices: boolean): LandscapeTalkPlace | null {
        if (peekOrientation() === 'portrait') return null;
        const head = this._crowd?.headPositionOf(generalId);
        const parent = bubble.parent?.getComponent(UITransform);
        if (!head || !parent) return null;
        return landscapeTalkPlace(parent.width, parent.height, uiPx(1), head.x, parent.height / 2 - head.y, text, hasChoices);
    }

    /** 橫拿的兩顆選項改用共用白瓷鈕（原本的字放大顯示會糊、看起來像不能按）；直拿收起、沿用原本的 */
    private _porcelainChoices(bubble: Node, choiceRow: Node | null, place: LandscapeTalkPlace | null, text: string): void {
        const show = !!place && !!choiceRow?.active;
        for (const b of this._talkButtons) b.node.active = show;
        if (!show || !place || !choiceRow) return;
        const box = talkDialogLayout(place.maxWidth, uiPx(1), text, true);
        const labels = choiceRow.children.slice(0, 2).map((c) => (c.getComponent(Label) ?? c.children[0]?.getComponent(Label))?.string ?? '');
        const gap = uiPx(10);
        const w = (box.choices!.w - gap) / 2;
        labels.forEach((label, i) => {
            const view = { id: (i === 0 ? 'hall.talk_accept' : 'hall.talk_decline') as `${string}.${string}`, role: i === 0 ? 'primary' as const : 'secondary' as const, text: { literal: label } };
            let button = this._talkButtons[i];
            if (!button || !button.node.isValid) {
                button = this._talkButtons[i] = mountUiButton(bubble, view, () => this._choose(i === 0));
            } else button.update(view);
            button.node.active = true;
            button.place((i === 0 ? -1 : 1) * (w + gap) / 2, box.choices!.y, w, box.choices!.h - uiPx(4));
        });
        choiceRow.active = false;
    }

    private _choose(accept: boolean): void {
        const action = accept ? this._bubbleAccept : this._bubbleDecline;
        this._closeBubble();
        action?.();
    }

    private _pinBubble(bubble: Node, hCenter: number, top: number): void {
        const widget = bubble.getComponent(Widget);
        if (!widget) return;
        widget.isAbsoluteHorizontalCenter = true;
        widget.isAbsoluteTop = true;
        widget.horizontalCenter = hCenter;
        widget.top = top;
        widget.updateAlignment();
    }

    /** 泡泡跟著武將頭頂：改 Widget 的水平置中與上緣距離（設計稿是固定位置），夾在畫面內並避開啟用中的天下勢力圖 */
    private _placeBubbleAbove(bubble: Node, generalId: string): void {
        const widget = bubble.getComponent(Widget);
        const head = this._crowd?.headPositionOf(generalId);
        const parentSize = bubble.parent?.getComponent(UITransform);
        const size = bubble.getComponent(UITransform);
        if (!widget || !head || !parentSize || !size) return;
        const margin = 12;
        const halfW = size.width / 2;
        const maxH = parentSize.width / 2 - halfW - margin;
        let hCenter = Math.max(-maxH, Math.min(maxH, head.x));
        // 泡泡下緣在全場最高那顆頭之上（不蓋到旁邊的人與名牌）；上緣離畫面頂至少留一個邊距
        const clear = this._crowd?.topHeadY?.() ?? null;
        let top = Math.max(margin, parentSize.height / 2 - ((clear ?? head.y) + size.height));

        const sandbox = findUcufNode(this._screenRoot, 'lobby-hall-screen.sandbox');
        const sandboxTrans = sandbox?.active ? sandbox.getComponent(UITransform) : null;
        if (sandbox && sandbox.active && sandboxTrans) {
            sandbox.getComponent(Widget)?.updateAlignment();
            let sbCenterX = sandbox.position.x;
            let sbCenterY = sandbox.position.y;
            let cur: Node | null = sandbox.parent;
            let depth = 0;
            while (cur && cur !== bubble.parent && depth++ < 4) {
                sbCenterX += cur.position?.x ?? 0;
                sbCenterY += cur.position?.y ?? 0;
                cur = cur.parent;
            }
            const sbScaleX = Math.abs(sandbox.scale?.x ?? 1);
            const sbScaleY = Math.abs(sandbox.scale?.y ?? 1);
            const sbHalfW = (sandboxTrans.width * sbScaleX) / 2;
            const sbHalfH = (sandboxTrans.height * sbScaleY) / 2;
            const sbTop = parentSize.height / 2 - (sbCenterY + sbHalfH) - 28;
            const sbBottom = parentSize.height / 2 - (sbCenterY - sbHalfH);
            const overlapX = Math.abs(hCenter - sbCenterX) < (halfW + sbHalfW + margin);
            const overlapY = top < (sbBottom + margin) && (top + size.height) > (sbTop - margin);
            if (overlapX && overlapY) {
                const maxTop = Math.max(margin, parentSize.height - size.height - 120);
                const pushDownTop = sbBottom + margin;
                if (pushDownTop <= maxTop) {
                    // 優先維持在說話武將同欄正下方，避免橫移太遠失去指向性（Issue #2159）
                    top = Math.max(top, pushDownTop);
                } else {
                    const leftCandidate = sbCenterX - sbHalfW - halfW - margin;
                    const rightCandidate = sbCenterX + sbHalfW + halfW + margin;
                    if (head.x <= sbCenterX && leftCandidate >= -maxH) {
                        hCenter = leftCandidate;
                    } else if (rightCandidate <= maxH) {
                        hCenter = rightCandidate;
                    } else {
                        top = maxTop;
                    }
                }
            }
        }

        widget.isAbsoluteHorizontalCenter = true;
        widget.isAbsoluteTop = true;
        widget.horizontalCenter = hCenter;
        widget.top = top;
        widget.updateAlignment();
    }

    /**
     * 牆面任務卡與頁尾各自接點擊：卡片開對應任務，頁尾開整面牆。
     * 整面牆本身也有點擊（開牆），子節點要擋掉冒泡，不然點卡片會同時觸發兩次。
     */
    private _bindWallTargets(): void {
        const { onWallRow, onWallExpand } = this._deps;
        if (!onWallRow && !onWallExpand) return;
        for (const id of LOBBY_HALL_WALL_IDS) {
            const wall = findUcufNode(this._screenRoot, `lobby-hall-screen.${id}`);
            if (!wall) continue;
            const { rows, footer } = splitWallNodes(wall);
            const bindChild = (node: Node, handler: () => void): void => {
                node.off(Node.EventType.TOUCH_END);
                const sfxHandler = withTapSfx(handler);
                node.on(Node.EventType.TOUCH_END, (event?: { propagationStopped?: boolean }) => {
                    if (event) event.propagationStopped = true;
                    sfxHandler(event);
                });
            };
            if (onWallRow) rows.forEach((rowNode, index) => bindChild(rowNode, () => onWallRow(id, index)));
            if (onWallExpand && footer) bindChild(footer, () => onWallExpand(id));
        }
    }

    private _bindNameplate(): void {
        const onNameplate = this._deps.onNameplate;
        const box = this._findDescendantByName(this._screenRoot, 'LobbyHallScreen_div_5');
        if (!onNameplate || !box) return;
        box.off(Node.EventType.TOUCH_END);
        box.on(Node.EventType.TOUCH_END, withTapSfx(onNameplate));
    }

    private _bindTap(ucufId: string, handler: () => void): void {
        const node = findUcufNode(this._screenRoot, ucufId);
        if (!node) return;
        node.off(Node.EventType.TOUCH_END);
        node.on(Node.EventType.TOUCH_END, withTapSfx(handler));
    }

    private _createMapPlayer(layout: HallMapLayout): HallMapTurnPlayer | null {
        const viewport = findUcufNode(this._screenRoot, 'lobby-hall-screen.sandbox');
        if (!viewport) return null;
        const ping = findUcufNode(this._screenRoot, 'lobby-hall-screen.map-ping');
        const labels = ping ? ping.children.map((c) => c.getComponent(Label)).filter((l): l is Label => !!l) : [];
        // 掛在沙盤的父節點：hidden 模式會關掉視窗節點，元件不能跟著停
        const playerHost = viewport.parent ?? this._screenRoot;
        // 同上：保留下來的畫面上已有舊場景的播放元件，先移除再加，避免換季動畫重複播
        const stalePlayer = playerHost.getComponent(HallMapTurnPlayer);
        if (stalePlayer) stalePlayer.destroy();
        const player = playerHost.addComponent(HallMapTurnPlayer);
        player.viewport = viewport;
        // 州色圖層當作地圖 content（PROG-2-10479）：跟著視窗縮放與聚焦移動；舊的先移除避免重複
        const staleLayer = viewport.getChildByName('hall-map-owners');
        if (staleLayer) staleLayer.destroy();
        const layerNode = new Node('hall-map-owners');
        layerNode.layer = viewport.layer;
        layerNode.addComponent(UITransform).setContentSize(HALL_SANDBOX_WIDTH, HALL_SANDBOX_HEIGHT);
        viewport.addChild(layerNode);
        this._mapOwners = layerNode.addComponent(HallMapOwnerLayer);
        player.content = layerNode;
        player.ping = ping;
        player.pingGlyph = labels[0] ?? null;
        player.pingLabel = labels[1] ?? null;
        player.tint = findUcufNode(this._screenRoot, 'lobby-hall-screen.season-tint');
        player.focusOnly = ['stage-s1', 'stage-s2', 'stage-s3']
            .map((id) => findUcufNode(this._screenRoot, `lobby-hall-screen.${id}`))
            .filter((n): n is Node => !!n);
        // 沙盤群組固定 1920×1080 置中，座標要用群組尺寸；用實際畫面寬度會在寬螢幕把地圖往左推
        player.configure(layout, { width: HALL_SANDBOX_WIDTH, height: HALL_SANDBOX_HEIGHT });
        player.setMode('mini', true);
        return player;
    }

    /** 演出期間顯示「跳過」「全部略過」，演出結束後隱藏（PROG-2-11256）。 */
    private _createMapSkipBar(player: HallMapTurnPlayer, labels: { readonly skip: string; readonly skipAll: string }): void {
        const stale = this._screenRoot.getChildByName('hall-map-skip-bar');
        if (stale) stale.destroy();
        const bar = new Node('hall-map-skip-bar');
        bar.layer = this._screenRoot.layer;
        bar.addComponent(UITransform).setContentSize(MAP_SKIP_BAR_WIDTH, MAP_SKIP_BAR_HEIGHT);
        const widget = bar.addComponent(Widget);
        widget.isAbsoluteHorizontalCenter = true;
        widget.isAbsoluteTop = true;
        widget.horizontalCenter = 0;
        widget.top = MAP_SKIP_BAR_TOP;
        widget.updateAlignment();
        this._screenRoot.addChild(bar);
        const half = (MAP_SKIP_BTN_WIDTH + MAP_SKIP_BTN_GAP) / 2;
        const addButton = (name: string, x: number, text: string, handler: () => void): void => {
            const btn = new Node(name);
            btn.layer = bar.layer;
            btn.addComponent(UITransform).setContentSize(MAP_SKIP_BTN_WIDTH, MAP_SKIP_BAR_HEIGHT);
            const label = btn.addComponent(Label);
            label.string = text;
            label.fontSize = 24;
            label.lineHeight = 28;
            btn.setPosition(x, 0, 0);
            bar.addChild(btn);
            btn.on(Node.EventType.TOUCH_END, (event?: { propagationStopped?: boolean }) => {
                if (event) event.propagationStopped = true;
                handler();
            });
        };
        addButton('btn-map-skip', -half, labels.skip, () => player.skip());
        addButton('btn-map-skip-all', half, labels.skipAll, () => player.skipAll());
        bar.active = false;
        player.onPlayingChanged = (playing: boolean): void => {
            bar.active = playing;
        };
    }

    private _createStage(input: LobbyHallStageDepsInput): void {
        const node = new Node('HallStageCrowd');
        node.layer = this._screenRoot.layer;
        const rootSize = this._screenRoot.getComponent(UITransform);
        node.addComponent(UITransform).setContentSize(rootSize?.width ?? input.layout.canvas.width, rootSize?.height ?? input.layout.canvas.height);
        this._insertAfterSandbox(node);
        const crowd = node.addComponent(HallStageCrowd);
        crowd.configure(input.decor);
        crowd.configureWander(this._landscapeWander(input.wander ?? null, input.layout.canvas.height), input.layout.canvas, (generalId) => this._openActorBubble(generalId, input));
        crowd.canPairTalk = input.canPairTalk ?? null;
        this._crowd = crowd;
        // 設計稿的示意名牌（npc-sample-N）只是版面樣本；真人群上場就關掉，免得與人群名牌疊字
        for (let i = 1; ; i++) {
            const sample = findUcufNode(this._screenRoot, `lobby-hall-screen.npc-sample-${i}`);
            if (!sample) break;
            sample.active = false;
        }
        this._stage = new LobbyHallStageController(this._landscapeStageLayout(input.layout), {
            refreshSpots: input.refreshSpots,
            cast: input.cast,
            view: crowd,
        });
    }

    /** 橫屏：站位 y 與底圖同一換算並避開底部導覽（HallLandscapeChrome.landscapeStageFootY）；直屏與沒填資料檔時原樣回傳 */
    private _landscapeStageLayout(layout: HallStageLayout): HallStageLayout {
        const opt = this._landscapeStageOptions(layout.canvas.height);
        if (!opt) return layout;
        const size = view.getVisibleSize();
        return { ...layout, spots: layout.spots.map((spot) => ({ ...spot, footY: landscapeStageFootY(size.width, size.height, spot.footY, opt) })) };
    }

    private _landscapeStageOptions(designHeight: number): LandscapeStageOptions | null {
        const cfg = this._deps.themeConfig?.landscape;
        if (peekOrientation() === 'portrait' || !cfg?.chrome) return null;
        const frame = view.getFrameSize();
        const design = view.getDesignResolutionSize();
        const chrome = resolveHallLandscapeChrome(cfg.chrome, cssPerDesignUnit(frame.width, frame.height, design.width, design.height));
        return { zoom: cfg.fit.zoom, designHeight, dockTop: DOCK_BOTTOM + chrome.dockHeight + DOCK_ROW_PAD, clearance: cfg.chrome.stageDockClearance };
    }

    private _landscapeWander(data: HallWanderData | null, designHeight: number): HallWanderData | null {
        const opt = this._landscapeStageOptions(designHeight);
        if (data && opt) return clampWalkFloor(data, landscapeMaxFootY(view.getVisibleSize().height, opt));
        return data && peekOrientation() === 'portrait' ? hallPortraitWander(data) : data;
    }

    /** 放在沙盤群組後面（場景元素之上、頂欄與面板之下）；找不到沙盤時掛在根節點 */
    private _insertAfterSandbox(node: Node): void {
        const sandbox = findUcufNode(this._screenRoot, 'lobby-hall-screen.sandbox-group');
        const parent = sandbox?.parent ?? this._screenRoot;
        // 大廳畫面會跨場景保留（換季、戰鬥回來都沿用同一個 host）：舊場景留下的同名人群／粒子層還掛在樹上，
        // 它的點擊回呼綁著已銷毀的 LobbyScene（欄位被引擎清成 null，點小人會拋 reading 'peek'，PROG-2-9994），
        // 還會讓小人疊成好幾份。建新層之前先把同名舊層摘掉。
        for (const stale of parent.children.filter((child) => child !== node && child.name === node.name)) {
            stale.removeFromParent();
            stale.destroy();
        }
        parent.addChild(node);
        if (sandbox && sandbox.parent) {
            // 人群、粒子依建立順序排在沙盤之後：後建者在上
            let index = sandbox.getSiblingIndex() + 1;
            while (index < parent.children.length - 1 && LAYER_NAMES.includes(parent.children[index].name)) index++;
            node.setSiblingIndex(index);
        }
    }

    private _createFxLayer(config: HallSeasonFxConfig): HallSeasonFxLayer {
        const node = new Node('HallSeasonFx');
        node.layer = this._screenRoot.layer;
        const rootSize = this._screenRoot.getComponent(UITransform);
        const transform = node.addComponent(UITransform);
        transform.setContentSize(rootSize?.width ?? config.canvas.width, rootSize?.height ?? config.canvas.height);
        // 粒子在人群之上、頂欄與面板之下
        this._insertAfterSandbox(node);
        const layer = node.addComponent(HallSeasonFxLayer);
        layer.configure(config);
        return layer;
    }
}

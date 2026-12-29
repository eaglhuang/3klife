// @spec-source → 武將生活系統 QLIFE-01／QSOC-01 第 4 章；PROG-2-10258（市井大街 Q 頭生活雛形）
/**
 * StreetQHeadProto — 市井大街 Q 頭生活雛形（單獨可開的預覽疊層，不動正式大廳流程）
 *
 * 把已合併的底層接成「看得到、會動、會講話」的一條街：
 *  - 底圖：Codex 市井大街全景（左右兩張 2048×1536 拼成 4096×1536），左右拖曳瀏覽；
 *  - 武將：真實頭像圓形裁切＋小身體＋影子（QHeadView.setAvatar），走 QAnimManager 的 walk／jump／idle／sip；
 *  - 作息：LifeSceneChooser（buildSnapshot）挑每人所在店面，劇本欄位 forceVenue 只用來讓展示一定看得到喝酒與跳躍；
 *  - 頭上符號：QSymbolView（喝酒的酒罈）；日夜：SceneLightingController 乘色；
 *  - 行走：遮罩預先轉成的走道＋連通巷（StreetQHeadModel.planPath），不會走出遮罩；
 *  - 相遇：靠近就停下互相面對，泡泡輪流講 2～3 句（台詞走 i18n，劇本走 JSON），泡泡排版互不重疊、不出畫面；
 *  - 點武將跳名字。
 * 節點全部重用：Q 頭走池、泡泡固定 5 個節點輪用；每幀只有這個 Component 一個 update。
 * 入口：大廳網址帶 ?lifeProto=street（見 LifeProtoEntry）。
 */
import { _decorator, Asset, Color, Component, EventTouch, Graphics, Label, Node, resources, Sprite, SpriteFrame, Texture2D, UIOpacity, UITransform, Vec3, Widget } from 'cc';
import { realGeneralKeyOf } from '../../../core/life/LifeWorks';
import cfgJson from '../../../../resources/data/street-qhead-proto.json';
import streetJson from '../../../../resources/data/life-proto-street.json';
import symbolJson from '../../../../resources/data/q-symbol-groups.json';
import clipsJson from '../../../../resources/data/q-motion-clips.json';
import budgetJson from '../../../../resources/data/q-anim-budget.json';
import lightingJson from '../../../../resources/data/life-lighting.json';
import profileJson from '../../../../resources/data/life-profile.json';
import factorsJson from '../../../../resources/data/life-factors.json';
import scenesJson from '../../../../resources/data/life-scenes.json';
import rosterJson from '../../../../resources/data/life-roster.json';
import { LIFE_GENERAL_PREFS } from '../../../core/life/GeneralPrefsLoader';
import praiseJson from '../../../../resources/data/street-praise-lines.json';
import type { StreetPraiseData, StreetPraiseGender } from '../../../core/dialogue/StreetPraise';
import type { PracticeResult } from '../../../core/life/LifeSkills';
import { StreetPraiseHost } from '../StreetPraiseHost';
import { planShopVisit } from '../StreetShopEnterModel';
import { pickSoloLine, venueActionFor } from '../StreetCharPopupModel';
import type { SoloLine, VenueAction } from '../StreetCharPopupModel';
import charPopupJson from '../../../../resources/data/street-char-popup.json';
import { QAnimManager } from '../../../shared/presentation/anim/QAnimManager';
import { INVALID_HANDLE } from '../../../shared/presentation/anim/types';
import type { ActorHandle, QAnimBudget, QClipLibrary } from '../../../shared/presentation/anim/types';
import { createQHeadPool } from '../../../shared/presentation/anim/cocos/QAnimCocosView';
import type { QHeadView } from '../../../shared/presentation/anim/cocos/QAnimCocosView';
import { hash01 } from '../../../shared/presentation/symbol/QSymbolSystem';
import { parseSymbolData } from '../../../shared/presentation/symbol/QSymbolData';
import { QSymbolView } from '../../../shared/presentation/symbol/QSymbolView';
import { parseLightingTable } from '../../../shared/presentation/lighting/LightingTable';
import { SceneLightingController } from '../../../shared/presentation/lighting/SceneLightingController';
import type { ILightingTintTarget } from '../../../shared/presentation/lighting/SceneLightingController';
import { defaultStatesFromRoster } from '../../../core/life/LifeSceneChooser';
import { DEFAULT_SCHEDULE_PROVIDER } from '../../../core/life/LifeScheduleProvider';
import { energyChronotypeOf } from '../../../core/life/GeneralPrefsWire';
import { absoluteLifeSeason, slotOfSeq, dayOfSeq } from '../../../core/life/LifeClock';
import { pickSlotMishap } from '../../../core/life/LifeMishapSlot';
import type { MishapSlotData } from '../../../core/life/LifeMishapSlot';
import mishapJson from '../../../../resources/data/life-mishap-events.json';
import { MISHAP_FALLBACK_ZH } from './StreetMishapFallbackZh';
import { DEFAULT_LIFE_ENERGY, LifeEnergyBook } from '../../../core/life/LifeEnergy';
import { pickVenueByPriority } from '../StreetVenuePicker';
import type { PersonaVenueConfig } from '../StreetPersonaVenue';
import personaVenueJson from '../../../../resources/data/life-persona-venue.json';
import { StreetNeedBook, satisfyNeedsAtVenue } from '../StreetNeedBook';
import { isWishBadgeVisible, wishBadgeIcon, wishStatsOf } from '../StreetWishBadge';
import { announceWishClaimFailure } from '../StreetWishClaimHint';
import type { StreetNeedConfig } from '../StreetNeedBook';
import needJson from '../../../../resources/data/life-need.json';
import { DEFAULT_LIFE_SKILLS, LifeSkillBook } from '../../../core/life/LifeSkills';
import { services } from '../../../core/managers/ServiceLoader';
import { buildPeerHint, formatBonus, lifeIdOfCast } from '../LifeSkillPresenter';
import { findPeerPair, gatherTargets, pairKey, settleStreetSlot } from '../StreetSkillModel';
import type { StreetSkillActor } from '../StreetSkillModel';
import { resolveProfile } from '../../../core/life/LifeFactors';
import type { LifeData, LifeSnapshot } from '../../../core/life/types';
import { filterStreetData } from '../LifeStreetModel';
import type { StreetConfig } from '../LifeStreetModel';
import scheduleJson from '../../../../resources/data/life-schedule-config.json';
import { scheduledSceneFor } from '../LifeScheduleModel';
import type { LifeScheduleFile } from '../LifeScheduleModel';
import {
    canMeet, clampWalkX, createWalker, crowdSlot, laneYpx, energyOf, estimateBubbleSize, groupHeight, layoutBubbles, perspectiveScale, pickDialogue, planPath,
    renderFootY, resolveHeadSource, separateActors, stepWalker, venuePoint,
} from '../StreetQHeadModel';
import type { BubbleKind, BubbleRequest, HeadSourceChoice, StreetCastEntry, StreetDialogue, StreetQHeadConfig, Walker } from '../StreetQHeadModel';
import { orderByBubblePriority } from '../StreetQHeadModel';
import { STREET_LINE_BUBBLE_EVENT } from '../StreetBubbleEvents';
import { LifeBondsStreetLink } from './LifeBondsStreetLink';
import { lifeBondOffersOf, openLifeBondsPanel } from './LifeBondsPanel';
import { STREET_PAIR_MENU_EVENT } from '../StreetPairMenuEvents';
import type { StreetPairMenuPayload } from '../StreetPairMenuEvents';
import { PAIR_ACTION_FRIENDSHIP_ID, PAIR_ACTION_ICON, menuActions, pairPickFriendshipId, relationKindOf } from '../StreetPairMenuModel';
import type { PairAction } from '../StreetPairMenuModel';
import type { FriendshipActionSkipReason } from '../../../core/systems/FriendshipActionEngine';
import { StreetNeedPanelView } from './StreetNeedPanelView';
import { StreetPairMenuView } from './StreetPairMenuView';
import type { StreetLineBubblePayload } from '../StreetBubbleEvents';
import type { Translate } from './LifePanelView';
import { makeBox, makeLabel, placeBox, fitLabel } from './LifeUiKit';
import { uxNeedsLatinWrap } from '../../coreux/UxDraw';
import { SpriteTintTargetBox } from './LifeTintTargets';
import { venueCommands } from '../LifeVenueCommand';
import { syncCommandMarker } from './LifeCommandMarker';
import { AutoInteractBook, DEFAULT_AUTO_INTERACT, autoInteractFriendshipAction, decideAutoInteract, duoCandidatePairs, startAutoRun, startDuoRun, tickAutoRun } from '../StreetAutoInteractModel';
import { createDuoLineProvider } from '../StreetDuoLineAdapter';
import duoJson from '../../../../resources/data/life-duo-lines.json';
import { LIFE_DUO_LINES_ZH } from './LifeDuoLinesZh';
import type { DuoLine } from '../LifeDuoLines';
import type { AutoActorView, AutoInteractKind, AutoLineProvider, AutoRun, DuoLineProvider } from '../StreetAutoInteractModel';
import { isLineBlockedFor } from '../../../core/systems/AdultGate';

const { ccclass } = _decorator;

const BUBBLE_POOL = 6;
const MAX_TALKS = 2;
const ENERGY_TICK_SEC = 0.5;
const CLICK_MOVE_PX = 10;
const NAME_SHOW_SEC = 2.2;
/** 點武將彈窗的尺寸（設計單位，中心為原點）；需求面板寬度與它同寬 */
const POPUP_W = 560;
const POPUP_H = 320;
/** 彈窗開著時需求數值的刷新間隔（秒） */
const POPUP_NEED_REFRESH_SEC = 0.25;
const PEER_SCAN_SEC = 0.5;
const PRAISE_SHOW_SEC = 6;
/** 心願圖示重新判斷的間隔（秒）；領取後會立刻重判 */
const WISH_SCAN_SEC = 0.5;
/** 抓起／丟下反應泡泡（外部事件 STREET_LINE_BUBBLE）顯示秒數 */
const LINE_BUBBLE_SHOW_SEC = 2.5;
const PRAISE_PERSONALITIES = ['Loyal', 'Brave', 'Wise', 'Playful'];

type ActorState = 'idle' | 'walk' | 'talk';

/** 同道中人：兩位同技能 ≥ Lv3 的 Q 頭靠攏，頭上短暫冒泡泡；點一下換成相性說明 */
interface Peer { a: Actor; b: Actor; skillId: string; t: number; detailLeft: number }

interface Talk {
    a: Actor;
    b: Actor;
    dialogue: StreetDialogue;
    swap: boolean;
    t: number;
    shown: number;
}

interface Actor {
    cast: StreetCastEntry;
    index: number;
    view: QHeadView;
    handle: ActorHandle;
    symId: number;
    walker: Walker;
    state: ActorState;
    timer: number;
    clip: string;
    dir: 1 | -1;
    activity: string | null;
    cooldown: number;
    sipT: number;
    jumpT: number;
    venue: string;
    /** 靠攏後原地停留的剩餘秒數（>0 時不會馬上又走開） */
    hold: number;
    nameLeft: number;
    talk: Talk | null;
    seed: number;
    /** 在店裡的剩餘秒數（>0＝隱身在店內；不參與碰面、點選與泡泡） */
    inside: number;
    /** 進行中的自主互動（吵架／和好／喝茶／雙人台詞）；只存記憶體 */
    auto: AutoRun | null;
    /** 玩家正抓著（外部呼叫 setHeld） */
    held: boolean;
}

interface BubbleNode {
    node: Node;
    gfx: Graphics;
    label: Label;
    opacity: UIOpacity;
}

interface ShownBubble {
    id: string;
    actor: Actor;
    text: string;
    kind: BubbleKind;
}

@ccclass('StreetQHeadProto')
export class StreetQHeadProto extends Component {
    private readonly cfg = cfgJson as unknown as StreetQHeadConfig;
    private t: Translate = (k) => k;
    private onExit: () => void = () => undefined;
    private built = false;

    private anim!: QAnimManager;
    private headPool!: ReturnType<typeof createQHeadPool>;
    private symbols!: QSymbolView;
    private lighting!: SceneLightingController;
    private tint = new SpriteTintTargetBox();
    private snapshot: LifeSnapshot | null = null;
    private slotSeq = 0;
    /** 精力真資料（QLIFE-01 6.10）：切時段時依武將所在場景結算 */
    private energyBook = new LifeEnergyBook();
    private lifeData: LifeData | null = null;
    private quarter = 1;
    private startQuarter = 1;

    private w = 1920;
    private h = 1080;
    private scale = 1;
    private px = 0;
    private pxTarget = 0;
    private worldNode!: Node;
    private actorLayer!: Node;
    private bubbleLayer!: Node;
    private actors: Actor[] = [];
    private talks: Talk[] = [];
    private peers: Peer[] = [];
    private peerCooling = new Map<string, number>();
    private peerScanAcc = 0;
    /** 路人讚嘆（PROG-2-10373）：記憶體狀態、每季歸零；同時最多一句泡泡 */
    private readonly praise = new StreetPraiseHost(praiseJson as unknown as StreetPraiseData);
    private praiseBubble: { actor: Actor; text: string; left: number } | null = null;
    /** 人生心願：達成且尚未領取的武將 id（記憶體，每 WISH_SCAN_SEC 重判） */
    private wishReady = new Set<string>();
    private wishScanAcc = 0;
    private bondLink = new LifeBondsStreetLink();
    /** 武將四需求（記憶體、不進存檔）：低於門檻時自己去對應店 */
    private readonly needCfg = needJson as unknown as StreetNeedConfig;
    private readonly needBook = new StreetNeedBook(this.needCfg);
    /** 外部事件來的一句台詞泡泡（抓起／丟下反應）：同時最多一句，逾時自動收掉 */
    private lineBubble: { actor: Actor; text: string; left: number } | null = null;
    private unsubLineBubble: (() => void) | null = null;
    private unsubPairMenu: (() => void) | null = null;
    /** 點武將彈窗下方的四需求條；人際選單（兩位武將相遇／抓放到彼此旁邊） */
    private needPanel: StreetNeedPanelView | null = null;
    private pairMenu: StreetPairMenuView | null = null;
    private pairMenuActors: [Actor, Actor] | null = null;
    /** 街頭小劇場：上一次已判定的時段序號（每時段最多判一次；不進存檔、不改數值） */
    private lastMishapSlotSeq = -1;
    private fallbackBook: LifeSkillBook | null = null;
    /** 武將自主互動：記憶、進行中清單、掃描計時、可選的台詞提供者（雙人台詞／單句 key） */
    private readonly autoBook = new AutoInteractBook();
    private autoRuns: AutoRun[] = [];
    private autoAcc = 0;
    private autoSeq = 0;
    private duoProvider: DuoLineProvider | null = createDuoLineProvider((duoJson as unknown as { lines: DuoLine[] }).lines, {
        turn: () => this.slotSeq,
        satietyOf: (id) => this.needBook.get(id).hunger,
        energyOf: (id) => this.energyBook.raw(id),
    });
    private autoLineProvider: AutoLineProvider | null = null;
    private bubbles: BubbleNode[] = [];
    private shown: ShownBubble[] = [];
    private hintBox!: Node;
    private slotLabel!: Label;
    private touchMoved = 0;
    /** 點武將的彈窗：Q 頭 + 一句生活台詞 + 可做的事（打招呼／看看他在做什麼） */
    private popup: Node | null = null;
    private popupHead: Sprite | null = null;
    private popupName: Label | null = null;
    private popupLine: Label | null = null;
    private popupVenue: Label | null = null;
    private popupActor: Actor | null = null;
    private popupLastId: string | null = null;
    private popupSeed = 0;
    /** 距離下次刷新彈窗需求數值的秒數 */
    private popupNeedLeft = 0;
    /** 彈窗裡會動的 Q 頭：從同一個 Q 頭池借一個 view，用 master 既有動作（idle／nod）；借不到時退回靜態頭像 */
    private popupView: QHeadView | null = null;
    private popupHandle: ActorHandle = INVALID_HANDLE;
    private sortAcc = 0;
    private lastDialogue: string | null = null;
    private talkSeq = 0;
    private frames = new Map<string, SpriteFrame>();
    /** 本場景 resources.load 進來、已 addRef 的資產；onDestroy 時逐一 decRef（與 SpineGeneralOverlay 同一套配對） */
    private heldAssets: Asset[] = [];
    private choices = new Map<string, HeadSourceChoice>();
    private energyAcc = 0;
    private loadLeft = 0;
    private elapsed = 0;

    public init(t: Translate, onExit: () => void): void {
        this.t = t;
        this.onExit = onExit;
        // 精力只在記憶體跨進場保留（不進存檔）：離開大街再進來接著上次的值
        this.energyBook = new LifeEnergyBook(DEFAULT_LIFE_ENERGY, services().session.streetEnergyRuntime);
        this.buildAll();
        this.unsubLineBubble = services().event.on<StreetLineBubblePayload>(STREET_LINE_BUBBLE_EVENT, (p) => this.showLineBubble(p.actorId, p.text ?? ''));
        this.bondLink.start(this.t);
        // 換季多半發生在別的畫面：進街時補檢查一次（靠季數判斷，重複呼叫不會多生）
        this.bondLink.onSeasonAdvanced(this.t);
        this.unsubPairMenu = services().event.on<StreetPairMenuPayload>(STREET_PAIR_MENU_EVENT, (p) => this.openPairMenuById(p.aId, p.bId));
    }

    // ───────────────────────────── 建構 ─────────────────────────────

    private buildAll(): void {
        const root = this.node;
        const ui = root.getComponent(UITransform) ?? root.addComponent(UITransform);
        ui.setAnchorPoint(0.5, 0.5);
        const widget = root.getComponent(Widget) ?? root.addComponent(Widget);
        widget.isAlignLeft = widget.isAlignRight = widget.isAlignTop = widget.isAlignBottom = true;
        widget.left = widget.right = widget.top = widget.bottom = 0;
        widget.alignMode = Widget.AlignMode.ALWAYS;
        widget.updateAlignment();
        this.w = ui.contentSize.width || 1920;
        this.h = ui.contentSize.height || 1080;

        const cfg = this.cfg;
        const street = streetJson as unknown as StreetConfig;
        this.quarter = street.clock.startQuarter;
        this.startQuarter = street.clock.startQuarter;
        this.slotSeq = street.clock.startSlotSeq;

        // 世界層：以全景中心為原點、y 向上；整體縮放到「整條街高度剛好填滿畫面高度」
        this.worldNode = new Node('StreetWorld');
        this.worldNode.layer = root.layer;
        this.worldNode.addComponent(UITransform).setContentSize(cfg.world.width, cfg.world.height);
        root.addChild(this.worldNode);
        const mkBg = (name: string, x: number): void => {
            const n = new Node(name);
            n.layer = root.layer;
            n.addComponent(UITransform).setContentSize(cfg.world.width / 2, cfg.world.height);
            const sp = n.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            n.setPosition(x, 0, 0);
            this.worldNode.addChild(n);
            this.tint.add(n, new Color(255, 255, 255, 255));
        };
        mkBg('BgLeft', -cfg.world.width / 4);
        mkBg('BgRight', cfg.world.width / 4);
        this.actorLayer = new Node('Actors');
        this.actorLayer.layer = root.layer;
        this.actorLayer.addComponent(UITransform);
        this.worldNode.addChild(this.actorLayer);

        this.symbols = new QSymbolView(this.worldNode, parseSymbolData(symbolJson), street.tier);
        const budget = budgetJson as unknown as QAnimBudget;
        this.anim = new QAnimManager(clipsJson as unknown as QClipLibrary, budget, { tier: street.tier });
        this.headPool = createQHeadPool(budget.tiers[street.tier].maxActors + budget.poolSpare);
        this.lighting = new SceneLightingController(parseLightingTable(lightingJson), { tintTargets: [this.tint as ILightingTintTarget] });
        this.lighting.enter(this.quarter, slotOfSeq(this.slotSeq));

        this.bindTouch();
        this.buildHud();
        this.buildBubbles();
        this.relayout();
        this.loadAssets();
        (globalThis as Record<string, unknown>)['__streetQ'] = {
            scene: this,
            state: () => this.debugState(),
            panTo: (wx: number) => { this.pxTarget = this.clampPx(-wx * this.scale); this.px = this.pxTarget; this.applyCamera(); },
            setSlot: (n: number) => this.setSlot(n),
            talkNow: (a: string, b: string) => this.startTalk(this.byId(a), this.byId(b)),
        };
    }

    private loadAssets(): void {
        const cfg = this.cfg;
        // 頭像來源：依資料表優先序挑第一個真的存在的（Q 頭 → 立繪頭像）；之後 Codex 補 qhead 檔就自動換
        for (const c of cfg.cast) {
            const pick = resolveHeadSource(cfg, c, (path) => resources.getInfoWithPath(path, Texture2D) !== null);
            if (pick) this.choices.set(c.id, pick);
        }
        this.loadLeft = 2 + this.choices.size;
        const done = (): void => { if (--this.loadLeft === 0) this.onAssetsReady(); };
        for (const p of [cfg.world.leftTex, cfg.world.rightTex]) {
            resources.load(p, SpriteFrame, (err, frame) => {
                if (!this.isValid) return;
                if (!err && frame) {
                    frame.addRef();
                    this.heldAssets.push(frame);
                    this.frames.set(p, frame);
                }
                done();
            });
        }
        // 頭像目前只匯成貼圖（沒有 spriteFrame 子資源）：載貼圖，執行期包成 SpriteFrame
        for (const pick of this.choices.values()) {
            if (this.frames.has(pick.path)) { done(); continue; }
            resources.load(pick.path, Texture2D, (err, tex) => {
                if (!this.isValid) return;
                if (!err && tex) {
                    tex.addRef();
                    this.heldAssets.push(tex);
                    const f = new SpriteFrame();
                    f.texture = tex;
                    this.frames.set(pick.path, f);
                }
                done();
            });
        }
    }

    private onAssetsReady(): void {
        const cfg = this.cfg;
        const l = this.frames.get(cfg.world.leftTex);
        const r = this.frames.get(cfg.world.rightTex);
        if (l) this.worldNode.getChildByName('BgLeft')!.getComponent(Sprite)!.spriteFrame = l;
        if (r) this.worldNode.getChildByName('BgRight')!.getComponent(Sprite)!.spriteFrame = r;
        this.spawnActors();
        this.symbols.container.setSiblingIndex(this.worldNode.children.length - 1);
        const v = venuePoint(cfg, cfg.camera.startVenue);
        this.pxTarget = this.px = this.clampPx(-(v.x - cfg.world.width / 2) * this.scale);
        this.applyCamera();
        this.built = true;
    }

    private buildHud(): void {
        const root = this.node;
        const mk = (name: string, w: number, h: number, text: string, onTap: () => void): Node => {
            const box = makeBox(root, name, new Color(40, 40, 52, 205));
            placeBox(box, 0, 0, w, h);
            const lb = makeLabel(box, 'Text', 30, new Color(255, 255, 255, 255));
            fitLabel(lb, w, h, 6);
            lb.string = text;
            box.on(Node.EventType.TOUCH_END, onTap);
            return box;
        };
        const mkSlot = mk('StreetBtnSlot', 230, 56, '', () => this.setSlot(slotOfSeq(this.slotSeq) % 7 + 1));
        this.slotLabel = mkSlot.getChildByName('Text')!.getComponent(Label)!;
        mk('StreetBtnLeft', 80, 80, '◀', () => this.nudge(-900));
        mk('StreetBtnRight', 80, 80, '▶', () => this.nudge(900));
        mk('StreetBtnBack', 190, 56, this.t('life.street.back'), () => this.onExit());
        this.buildPopup();
        this.buildPairMenu();
        this.hintBox = makeBox(root, 'StreetHint', new Color(0, 0, 0, 120));
        const hint = makeLabel(this.hintBox, 'Text', 24, new Color(255, 255, 255, 240));
        hint.string = this.t('life.street.hint');
        fitLabel(hint, 640, 40, 8);
        placeBox(this.hintBox, 0, 0, 640, 40);
        this.syncSlotLabel();
    }

    private buildBubbles(): void {
        this.bubbleLayer = new Node('Bubbles');
        this.bubbleLayer.layer = this.node.layer;
        this.bubbleLayer.addComponent(UITransform);
        this.node.addChild(this.bubbleLayer);
        for (let i = 0; i < BUBBLE_POOL; i++) {
            const n = new Node(`Bubble${i}`);
            n.layer = this.node.layer;
            n.addComponent(UITransform).setAnchorPoint(0.5, 0.5);
            const opacity = n.addComponent(UIOpacity);
            const gfx = n.addComponent(Graphics);
            const lbNode = new Node('Text');
            lbNode.layer = this.node.layer;
            lbNode.addComponent(UITransform).setAnchorPoint(0.5, 0.5);
            const label = lbNode.addComponent(Label);
            label.color = new Color(40, 30, 24, 255);
            label.overflow = Label.Overflow.SHRINK;
            label.enableWrapText = true;
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            label.verticalAlign = Label.VerticalAlign.CENTER;
            n.addChild(lbNode);
            n.active = false;
            this.bubbleLayer.addChild(n);
            this.bubbles.push({ node: n, gfx, label, opacity });
        }
    }

    private spawnActors(): void {
        const cfg = this.cfg;
        const street = streetJson as unknown as StreetConfig;
        // 作息引擎：只留市井大街場景，挑「現在這個時段」每個人去哪
        const data = filterStreetData({
            profiles: profileJson as unknown as LifeData['profiles'],
            factors: factorsJson as unknown as LifeData['factors'],
            scenes: scenesJson as unknown as LifeData['scenes'],
            roster: rosterJson as unknown as LifeData['roster'],
            prefs: LIFE_GENERAL_PREFS,
        }, street.venues);
        this.lifeData = data;
        this.snapshot = DEFAULT_SCHEDULE_PROVIDER.snapshot({ data, quarter: this.quarter, slotSeq: this.slotSeq, states: defaultStatesFromRoster(data) });
        const perVenue: Record<string, number> = {};
        cfg.cast.forEach((c, i) => {
            const pick = this.choices.get(c.id);
            const frame = pick ? this.frames.get(pick.path) : undefined;
            const view = this.headPool.acquire();
            if (!view || !frame || !pick) { if (view) this.headPool.release(view); return; }
            for (const n of [view.root, view.shadow, view.head]) n.layer = this.node.layer;
            view.seed = (i + 1) * 7919 + 13;
            view.focusDistance = i;
            view.setBoxHead(frame, cfg.head.sizePx, {
                circular: pick.circular, frameColor: new Color(...hexRgb(cfg.box.frameColor[c.gender]), 255),
                outline: new Color(...hexRgb(cfg.box.outline), 255), ringPx: cfg.box.ringPx, outlinePx: cfg.box.outlinePx,
                crop: c.crop, name: this.t(c.nameKey), lift: cfg.box.liftD * cfg.head.sizePx,
            });
            view.root.active = true;
            this.actorLayer.addChild(view.root);
            const handle = this.anim.register(view);
            if (handle === INVALID_HANDLE) { this.headPool.release(view); return; }
            const ordered = venueCommands.venueOf(c.id);
            const venue = ordered ?? c.forceVenue ?? DEFAULT_SCHEDULE_PROVIDER.sceneOf(this.snapshot, c.id) ?? cfg.plazaVenue;
            const vp = venuePoint(cfg, venue);
            const k = perVenue[venue] = (perVenue[venue] ?? 0) + 1;
            const slot = crowdSlot(cfg, vp.lane, k - 1);
            const walker = createWalker(clampWalkX(cfg, vp.x + slot.dx), laneYpx(cfg, slot.lane));
            const symId = this.symbols.system.addHead({ x: 0, y: 0, size: cfg.head.sizePx, activity: null, seed: c.id });
            const a: Actor = {
                cast: c, index: i, view, handle, symId, walker, state: 'idle', timer: 0.4 + i * 0.25, clip: 'idle', dir: i % 2 === 0 ? 1 : -1,
                activity: null, cooldown: 0, hold: 0, sipT: 1 + i * 0.7, jumpT: 0.5 + i * 0.6, venue, nameLeft: 0, talk: null, seed: hash01(c.id), inside: 0, auto: null, held: false,
            };
            this.anim.play(handle, 'idle');
            this.anim.setFacing(handle, a.dir);
            if (c.role === 'drinker') this.setActivity(a, cfg.drink.symbolActivity);
            if (c.firstGoto && !ordered) this.walkTo(a, c.firstGoto, 0);
            syncCommandMarker(view.root, ordered !== null, cfg.head.sizePx);
            this.actors.push(a);
        });
        // 讓喝酒的兩位面對面
        const drinkers = this.actors.filter((a) => a.cast.role === 'drinker');
        drinkers.forEach((a, i) => { a.dir = i % 2 === 0 ? 1 : -1; this.anim.setFacing(a.handle, a.dir); });
        this.syncActors();
    }

    // ───────────────────────────── 輸入、鏡頭 ─────────────────────────────

    private bindTouch(): void {
        const wn = this.worldNode;
        wn.on(Node.EventType.TOUCH_START, () => { this.touchMoved = 0; });
        wn.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
            const d = e.getUIDelta();
            this.touchMoved += Math.abs(d.x) + Math.abs(d.y);
            this.pxTarget = this.px = this.clampPx(this.px + d.x);
            this.applyCamera();
        });
        wn.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            if (this.touchMoved <= CLICK_MOVE_PX) this.onTap(e);
        });
    }

    private nudge(dx: number): void {
        this.pxTarget = this.clampPx(this.pxTarget + dx * this.scale / 1.4);
    }

    private clampPx(px: number): number {
        const half = (this.cfg.world.width * this.scale) / 2;
        const lim = Math.max(0, half - this.w / 2);
        return Math.max(-lim, Math.min(lim, px));
    }

    private applyCamera(): void {
        this.worldNode.setPosition(this.px, 0, 0);
    }

    private relayout(): void {
        const ui = this.node.getComponent(UITransform)!;
        this.w = ui.contentSize.width || this.w;
        this.h = ui.contentSize.height || this.h;
        this.scale = this.h / this.cfg.world.height;
        this.worldNode.setScale(this.scale, this.scale, 1);
        this.px = this.pxTarget = this.clampPx(this.px);
        this.applyCamera();
        const set = (name: string, x: number, y: number): void => { this.node.getChildByName(name)?.setPosition(x, y, 0); };
        set('StreetBtnSlot', this.w / 2 - 242, this.h / 2 - 68);
        set('StreetBtnBack', -this.w / 2 + 14, this.h / 2 - 68);
        set('StreetBtnLeft', -this.w / 2 + 14, -this.h / 2 + 120);
        set('StreetBtnRight', this.w / 2 - 94, -this.h / 2 + 120);
        this.hintBox.setPosition(-320, -this.h / 2 + 18, 0);
        this.layoutNeedPanel();
        this.layoutPairMenu();
    }

    /** 需求面板：依畫面尺寸算版面（寬同彈窗），放在彈窗下／上／左／右，都放不下就隱藏；避開底欄 */
    private layoutNeedPanel(): void {
        this.needPanel?.layout(this.w, this.h, POPUP_W / 2, POPUP_H / 2, Math.round(this.h * 0.2));
    }

    private layoutPairMenu(): void {
        this.pairMenu?.layout(this.w, this.h, Math.round(this.h * 0.2));
    }

    private onTap(e: EventTouch): void {
        const ui = this.node.getComponent(UITransform)!;
        const p = e.getUILocation();
        const local = ui.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0));
        const wx = (local.x - this.px) / this.scale;
        const wy = local.y / this.scale;
        let best: Actor | null = null;
        let bd = Infinity;
        for (const a of this.actors) {
            if (a.inside > 0) continue;
            const g = this.geo(a);
            const d = Math.hypot(g.wx - wx, g.wy + g.lift + g.D / 2 - wy);
            if (d < g.D * 0.9 && d < bd) { bd = d; best = a; }
        }
        if (!best) {
            // 點在空白處：關掉彈窗與人際選單（點在它們自己的面板上不算空白）；拖動街景不會走到這裡（見 bindTouch）
            if (!this.isOverOverlay(p)) { this.closePopup(); this.closePairMenu(); }
            return;
        }
        if (this.wishReady.has(best.cast.id)) { void this.claimWish(best); return; }
        if (best.talk && this.openPairMenu(best.talk.a, best.talk.b)) return;
        if (this.tapPeer(best)) return;
        best.nameLeft = NAME_SHOW_SEC;
        this.openPopup(best);
    }

    /** 點位是否落在開著的彈窗、需求面板或人際選單上（這些面板是 root 的子節點，點它們不應關掉彼此） */
    private isOverOverlay(p: { x: number; y: number }): boolean {
        for (const n of [this.popup, this.needPanel?.node, this.pairMenu?.node]) {
            if (!n || !n.active) continue;
            const ut = n.getComponent(UITransform);
            if (!ut) continue;
            const l = ut.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0));
            if (Math.abs(l.x) <= ut.contentSize.width / 2 && Math.abs(l.y) <= ut.contentSize.height / 2) return true;
        }
        return false;
    }

    /** 生活技能帳本：與人物頁共用遊戲存檔那一本；沒有遊戲工作階段（單獨預覽）時用自己的 */
    private skillBook(): LifeSkillBook {
        try {
            return services().session.lifeSkills;
        } catch {
            return this.fallbackBook ?? (this.fallbackBook = new LifeSkillBook());
        }
    }

    private skillActors(): StreetSkillActor[] {
        return this.actors.map((a) => ({ castId: a.cast.id, venue: a.venue, settled: a.state === 'idle' && a.walker.path.length === 0, x: a.walker.x }));
    }

    /** 離開的時段結算一次：每位武將依目前所在場景增減精力、練該場景對應的生活技能（雛形只在手動切時段時結算） */
    private settleEnergy(slot: number): void {
        const data = this.lifeData;
        if (!data) return;
        const practiced = settleStreetSlot(this.skillBook(), this.skillActors(), (id) => this.energyBook.level(id));
        for (const a of this.actors) {
            const sc = data.scenes.scenes.find((x) => x.id === a.venue);
            if (sc) this.energyBook.applySlot(a.cast.id, sc, slot, energyChronotypeOf(data.prefs, a.cast.id, resolveProfile(data.profiles, a.cast.id).chronotype));
            this.needBook.tick(a.cast.id, 1, this.needCfg);
            // 喝酒、跳舞的人不走動也不進店，所在店對得上的需求每時段照進店量補，需求面板才不會只減不增
            if (a.cast.role === 'drinker' || a.cast.role === 'jumper') satisfyNeedsAtVenue(this.needBook, a.cast.id, a.venue, this.needCfg);
        }
        this.rollPraise(practiced);
    }

    /** 練完一次技能後，路過的武將（非練習者、不在聊天中）有機會說一句讚嘆；冷卻與每季上限由 StreetPraiseHost 管 */
    private rollPraise(practiced: Record<string, PracticeResult[]>): void {
        for (const [castId, results] of Object.entries(practiced)) {
            const top = results.reduce((best, r) => (r.levelAfter > best.levelAfter ? r : best));
            const candidates = this.actors
                .filter((a) => a.cast.id !== castId && a.talk === null)
                .map((a) => ({ generalId: a.cast.id, personality: this.personalityOf(a.cast.id), gender: (a.cast.gender === 'F' ? 'female' : 'male') as StreetPraiseGender }));
            const hit = this.praise.tryPraiseAny(candidates, { skillId: top.skillId, skillLevel: top.levelAfter }, absoluteLifeSeason(services().session.gameTime.totalSeasonsElapsed, this.quarter - this.startQuarter), this.elapsed * 1000);
            if (hit) {
                this.praiseBubble = { actor: this.byId(hit.speakerId), text: this.t(hit.textKey), left: PRAISE_SHOW_SEC };
                return;
            }
        }
    }

    /** 展示用個性：尚未接上武將真實個性前，依 id 固定挑一個（接上後改讀名冊） */
    private personalityOf(castId: string): string {
        return PRAISE_PERSONALITIES[Math.floor(hash01(castId) * PRAISE_PERSONALITIES.length) % PRAISE_PERSONALITIES.length];
    }

    /** 人生心願：每 WISH_SCAN_SEC 重判一次哪些武將可領取（沒有遊戲工作階段時永遠沒有） */
    private scanWish(dt: number): void {
        this.wishScanAcc += dt;
        if (this.wishScanAcc < WISH_SCAN_SEC) return;
        this.wishScanAcc = 0;
        this.refreshWish();
    }

    private refreshWish(): void {
        const s = this.sessionOrNull();
        this.wishReady.clear();
        if (!s) return;
        this.bondLink.refreshBadges(s.lifeBonds);
        const roster = s.roster;
        const friendIds = roster.map((g) => g.id);
        const skillIds = DEFAULT_LIFE_SKILLS.skills.map((k) => k.id);
        for (const a of this.actors) {
            const g = roster.find((x) => x.id === a.cast.id);
            if (!g) continue;
            const stats = wishStatsOf(g);
            const ok = isWishBadgeVisible({
                generalId: a.cast.id,
                stats,
                friendIds,
                skillIds,
                claimed: s.lifeWishClaimed,
                state: {
                    skillLevel: (skillId) => s.lifeSkills.level(a.cast.id, skillId, stats),
                    affinity: (friendId) => s.pairAffinity(a.cast.id, friendId),
                },
            });
            if (ok) this.wishReady.add(a.cast.id);
        }
    }

    /** 點到可領取的武將：呼叫 claimLifeWish（資格與獎勵都在 session 裡判）；成功才冒說明泡泡 */
    private async claimWish(a: Actor): Promise<void> {
        const s = this.sessionOrNull();
        if (!s) return;
        const g = s.roster.find((x) => x.id === a.cast.id);
        if (!g) return;
        const r = await s.claimLifeWish(a.cast.id, {
            stats: wishStatsOf(g),
            friendIds: s.roster.map((x) => x.id),
        }, (amount) => services().wallet.credit('gold', amount));
        this.refreshWish();
        if (!r.ok) {
            announceWishClaimFailure(r.reason, (k, zh) => this.tOrZh(k, zh), (msg) => {
                services().event.emit('SHOW_TOAST', { message: msg, duration: 2.5 });
            });
            return;
        }
        const text = this.tOrZh('life.wish.claimed', '金+{0} 糧+{1}')
            .replace('{0}', String(r.gold ?? 0))
            .replace('{1}', String(r.grain ?? 0));
        this.showLineBubble(a.cast.id, `${wishBadgeIcon()} ${text}`);
    }

    private sessionOrNull(): ReturnType<typeof services>['session'] | null {
        try {
            return services().session;
        } catch {
            return null;
        }
    }

    private tOrZh(key: string, zh: string): string {
        const s = this.t(key);
        return s === key ? zh : s;
    }

    /** 讓指定武將頭上冒一句泡泡（取代目前的同類泡泡）；找不到武將或沒字就略過 */
    public showLineBubble(actorId: string, text: string, icon?: string): void {
        void icon;
        const actor = this.actors.find((a) => a.cast.id === actorId);
        if (!actor || !text) return;
        this.lineBubble = { actor, text, left: LINE_BUBBLE_SHOW_SEC };
    }

    /** 彈窗開著時定時刷新四需求數值（街上時間照常流動，數值會變） */
    private tickPopupNeeds(dt: number): void {
        if (!this.popupActor || !this.popup?.active) return;
        this.popupNeedLeft -= dt;
        if (this.popupNeedLeft > 0) return;
        this.popupNeedLeft = POPUP_NEED_REFRESH_SEC;
        this.needPanel?.show(this.needBook.get(this.popupActor.cast.id));
    }

    private tickLineBubble(dt: number): void {
        if (!this.lineBubble) return;
        this.lineBubble.left -= dt;
        if (this.lineBubble.left <= 0) this.lineBubble = null;
    }

    private tickPraise(dt: number): void {
        if (!this.praiseBubble) return;
        this.praiseBubble.left -= dt;
        if (this.praiseBubble.left <= 0) this.praiseBubble = null;
    }

    private setSlot(slot: number): void {
        this.settleEnergy(slotOfSeq(this.slotSeq));
        this.slotSeq = slot - 1;
        venueCommands.clear(); // 換時段：玩家指令到期
        for (const a of this.actors) syncCommandMarker(a.view.root, false, this.cfg.head.sizePx);
        this.lighting.setSlot(slot, true);
        this.syncSlotLabel();
        this.rollSlotMishap();
    }

    /** 每個時段最多一則街頭小劇場：只在當事武將頭上冒一句泡泡，不改任何數值 */
    private rollSlotMishap(): void {
        if (this.slotSeq === this.lastMishapSlotSeq) return;
        this.lastMishapSlotSeq = this.slotSeq;
        const hit = pickSlotMishap({
            dayKey: `${this.quarter}:${dayOfSeq(this.slotSeq)}`,
            slotSeq: this.slotSeq,
            present: this.actors.map((a) => a.cast.id),
            data: mishapJson as unknown as MishapSlotData,
        });
        if (!hit) return;
        const zh = MISHAP_FALLBACK_ZH[hit.lineKey] ?? hit.lineKey;
        this.showLineBubble(hit.actorId, `${hit.icon} ${this.tOrZh(hit.lineKey, zh)}`);
    }

    private syncSlotLabel(): void {
        const slot = slotOfSeq(this.slotSeq);
        this.slotLabel.string = this.t('life.proto.btn.slot', this.t(`life.panel.slot.${slot - 1}`));
    }

    // ───────────────────────────── 武將行為 ─────────────────────────────

    private byId(id: string): Actor {
        return this.actors.find((a) => a.cast.id === id) ?? this.actors[0];
    }

    private setActivity(a: Actor, act: string | null): void {
        // 閒置的「三個彈跳小白點」不顯示：畫面乾淨
        if (act === 'idle') act = null;
        if (a.activity === act) return;
        a.activity = act;
        this.symbols.system.setHeadActivity(a.symId, act);
    }

    private play(a: Actor, clip: string): void {
        if (a.clip === clip) return;
        a.clip = clip;
        this.anim.play(a.handle, clip);
    }

    private walkTo(a: Actor, venue: string, spread: number): void {
        const vp = venuePoint(this.cfg, venue);
        // 同場景已有人：依到的順序分走道與左右位置，不排成一橫列
        const k = this.actors.filter((o) => o !== a && o.venue === venue && o.cast.role !== 'jumper').length;
        const slot = crowdSlot(this.cfg, vp.lane, k);
        const jitter = (hash01(`${a.cast.id}:${this.elapsed.toFixed(1)}`) - 0.5) * 2 * Math.min(spread, this.cfg.head.sizePx * 0.4);
        a.walker.path = planPath(this.cfg, { x: a.walker.x, y: a.walker.y }, slot.lane, vp.x + slot.dx + jitter);
        a.venue = venue;
        a.state = 'walk';
        this.setActivity(a, null);
    }

    /** 作息表：依時段與喜好挑場景；不在市井大街上的（回家）先去街口廣場 */
    private scheduledVenue(a: Actor): string | null {
        if (!this.lifeData) return null;
        const id = a.cast.id;
        const prof = resolveProfile(this.lifeData.profiles, id);
        const scene = scheduledSceneFor(scheduleJson as unknown as LifeScheduleFile, {
            generalId: id, quarter: this.quarter, slotSeq: this.slotSeq, slot: slotOfSeq(this.slotSeq), affinityScene: prof.affinityScene,
        });
        if (!scene) return null;
        return this.cfg.venues[scene] ? scene : this.cfg.plazaVenue;
    }

    private pickVenue(a: Actor): string {
        // 玩家指令壓過需求、個性與作息（抓放指派；下一時段到期）；順序見 StreetVenuePicker
        const ordered = venueCommands.venueOf(a.cast.id);
        const keys = Object.keys(this.cfg.venues).filter((k) => k !== a.venue);
        const r = hash01(`${a.cast.id}:${Math.floor(this.elapsed * 3)}`);
        let seq = 0;
        const low = this.needBook.lowest(a.cast.id, this.needCfg);
        return pickVenueByPriority({
            generalId: a.cast.id,
            ordered: ordered && this.cfg.venues[ordered] ? ordered : null,
            keys,
            lowNeed: low?.need,
            needCfg: this.needCfg,
            needRoll: r,
            personaCfg: personaVenueJson as unknown as PersonaVenueConfig,
            personaRng: () => hash01(`${a.cast.id}:persona:${Math.floor(this.elapsed * 3)}:${seq++}`),
            scheduled: () => this.scheduledVenue(a),
            energyLevel: this.energyBook.level(a.cast.id),
            restRoll: r,
        }).venue;
    }

    /** 到店面門口後依機率進店：隱身停留（仍算在該場景，生活技能照常結算） */
    private enterShop(a: Actor): void {
        const stay = planShopVisit(this.cfg, a.cast.id, a.venue, a.cast.role ?? 'stroller', Math.floor(this.elapsed));
        if (stay === null || a.talk || (a.auto && a.auto.kind !== 'tea')) return;
        satisfyNeedsAtVenue(this.needBook, a.cast.id, a.venue, this.needCfg);
        a.inside = stay;
        // 進店隱身：若彈窗正顯示他，關掉（否則會對著看不見的人）
        if (this.popupActor === a) this.closePopup();
        a.view.root.active = false;
        this.symbols.system.setOnScreen(a.symId, false);
        this.setActivity(a, null);
    }

    private leaveShop(a: Actor): void {
        a.inside = 0;
        a.view.root.active = true;
        this.symbols.system.setOnScreen(a.symId, true);
        a.timer = 0.2;
    }

    private stepActors(dt: number): void {
        const cfg = this.cfg;
        for (const a of this.actors) {
            a.cooldown = Math.max(0, a.cooldown - dt);
            a.nameLeft = Math.max(0, a.nameLeft - dt);
            const role = a.cast.role ?? 'stroller';
            if (a.inside > 0) {
                a.inside -= dt;
                if (a.inside <= 0) this.leaveShop(a);
                continue;
            }
            if (a.state === 'walk') {
                const done = stepWalker(a.walker, dt, cfg.speed.stroll);
                this.play(a, 'walk');
                if (done) {
                    a.state = 'idle';
                    a.timer = cfg.stroll.idleMinSec + (cfg.stroll.idleMaxSec - cfg.stroll.idleMinSec) * hash01(`${a.cast.id}:t${Math.floor(this.elapsed)}`);
                    this.play(a, 'idle');
                    this.enterShop(a);
                }
            } else if (a.state === 'idle') {
                if (a.hold > 0) a.hold -= dt;
                else a.timer -= dt;
                if (role === 'stroller' && a.timer <= 0) this.walkTo(a, this.pickVenue(a), cfg.stroll.spreadPx);
                if (role === 'drinker') {
                    this.setActivity(a, cfg.drink.symbolActivity);
                    a.sipT -= dt;
                    if (a.sipT <= 0) {
                        a.sipT = cfg.drink.sipEverySec * (0.8 + 0.4 * hash01(`${a.cast.id}:s${Math.floor(this.elapsed)}`));
                        this.anim.play(a.handle, 'sip');
                        this.anim.queue(a.handle, 'idle');
                        a.clip = 'idle';
                    }
                }
                if (role === 'jumper') {
                    a.jumpT -= dt;
                    if (a.jumpT <= 0) {
                        a.jumpT = cfg.jump.everySecMin + (cfg.jump.everySecMax - cfg.jump.everySecMin) * hash01(`${a.cast.id}:j${Math.floor(this.elapsed * 2)}`);
                        this.anim.play(a.handle, cfg.jump.clip);
                        this.anim.queue(a.handle, 'idle');
                        a.clip = 'idle';
                    }
                }
            }
            if (a.walker.dir !== a.dir && a.state !== 'talk') {
                a.dir = a.walker.dir;
                this.anim.setFacing(a.handle, a.dir);
            }
        }
        separateActors(cfg, this.actors.map((a) => a.walker), cfg.box.separateSpeed * dt);
        this.updateTalks(dt);
        this.detectMeetings();
        this.updatePeers(dt);
    }

    // ───────────────────────────── 武將自主互動 ─────────────────────────────

    /** 玩家抓起／放下某位武將：被抓著的不會被自主互動打斷，抓起時進行中的互動立刻取消 */
    public setHeld(actorId: string, held: boolean): void {
        const a = this.actors.find((x) => x.cast.id === actorId);
        if (!a) return;
        a.held = held;
        if (held && a.auto) this.endAuto(a.auto, false);
    }

    /** 台詞線接入點：雙人台詞（兩人要互動時先問，有回傳就由兩人依序說兩句） */
    public setDuoLineProvider(p: DuoLineProvider | null): void { this.duoProvider = p; }

    /** 台詞線接入點：單句（互動種類→文字）；沒設定就只演出圖示 */
    public setAutoLineProvider(p: AutoLineProvider | null): void { this.autoLineProvider = p; }

    private autoView(a: Actor): AutoActorView {
        const venueOrdered = venueCommands.venueOf(a.cast.id) !== null;
        const bubbled = this.wishReady.has(a.cast.id) || this.lineBubble?.actor === a || this.praiseBubble?.actor === a || this.peers.some((p) => p.a === a || p.b === a);
        return {
            id: a.cast.id, x: a.walker.x, y: a.walker.y, venue: a.venue,
            busy: a.held || venueOrdered || bubbled || !!a.auto || a.inside > 0 || a.state === 'talk' || a.cast.role === 'jumper' || a.cast.role === 'drinker',
            needLow: !!this.needBook.lowest(a.cast.id, this.needCfg),
        };
    }

    private tickAuto(dt: number): void {
        const cfg = DEFAULT_AUTO_INTERACT;
        for (const run of this.autoRuns.slice()) {
            const a = this.byId(run.aId);
            const b = this.byId(run.bId);
            if (venueCommands.venueOf(run.aId) || venueCommands.venueOf(run.bId)) { this.endAuto(run, false); continue; }
            const arrived = (x: Actor) => x.venue === cfg.tea.venue && x.state !== 'walk';
            const ev = tickAutoRun(run, dt, arrived(a) && arrived(b));
            if (ev === 'begin-act') {
                for (const x of [a, b]) { x.hold = cfg.tea.durationSec; this.setActivity(x, cfg.tea.symbolActivity); }
            } else if (ev === 'abort') this.endAuto(run, false);
            else if (ev === 'finish') this.endAuto(run, true);
            else if (run.kind === 'duo' && run.lineKeys) {
                const first = run.left > (this.cfg.talk.lineSec);
                const key = first ? run.lineKeys[0] : run.lineKeys[1];
                this.showLineBubble(first ? run.aId : run.bId, this.tOrZh(key, LIFE_DUO_LINES_ZH[key] ?? ''));
            }
        }
        this.autoAcc += dt;
        if (this.autoAcc < cfg.scanSec) return;
        this.autoAcc = 0;
        const actors = this.actors.map((x) => this.autoView(x));
        const s = this.sessionOrNull();
        const input = {
            now: this.elapsed, slotSeq: this.slotSeq, actors,
            friendship: (x: string, y: string) => (s ? s.pairAffinity(x, y) : 0),
            teaVenueOpen: !!this.cfg.venues[cfg.tea.venue],
        };
        if (this.duoProvider) {
            for (const [pa, pb] of duoCandidatePairs(input, this.autoBook, cfg)) {
                if (hash01(`duoroll:${this.autoSeq++}:${Math.floor(this.elapsed * 10)}`) >= cfg.duo.chance) continue;
                if (this.beginAuto(null, pa.id, pb.id, input.friendship(pa.id, pb.id))) return;
            }
        }
        const d = decideAutoInteract(input, this.autoBook, () => hash01(`auto:${this.autoSeq++}:${Math.floor(this.elapsed * 10)}`));
        if (!d) return;
        this.beginAuto(d.kind, d.aId, d.bId, s ? s.pairAffinity(d.aId, d.bId) : 0);
    }

    /** kind＝null 表示只問雙人台詞（沒有台詞回 false）；有 kind 時先問台詞，沒有才演圖示 */
    private beginAuto(kind: AutoInteractKind | null, aId: string, bId: string, friendship: number): boolean {
        const cfg = DEFAULT_AUTO_INTERACT;
        const a = this.byId(aId);
        const b = this.byId(bId);
        const rng = () => hash01(`duo:${this.autoSeq++}:${Math.floor(this.elapsed * 10)}`);
        const pick = this.duoProvider?.({ aId, bId, venueId: a.venue, needLow: !!this.needBook.lowest(aId, this.needCfg) && !!this.needBook.lowest(bId, this.needCfg), friendship, rng }) ?? null;
        if (!pick && !kind) return false;
        const run = pick ? startDuoRun(pick, this.cfg.talk.lineSec) : startAutoRun({ kind: kind!, aId, bId }, cfg);
        if (pick) this.autoBook.recordDuo(aId, bId, this.elapsed, this.slotSeq, cfg);
        else this.autoBook.record({ kind: kind!, aId, bId }, this.elapsed, this.slotSeq, cfg);
        this.autoRuns.push(run);
        a.auto = run;
        b.auto = run;
        if (kind === 'tea' && !pick) {
            for (const x of [a, b]) { x.hold = 9999; this.walkTo(x, cfg.tea.venue, this.cfg.stroll.spreadPx); }
            return true;
        }
        // 吵架／和好／雙人台詞：兩人靠攏、面對面，原地演出
        const need = this.cfg.head.sizePx * perspectiveScale(this.cfg, a.walker.y) * this.cfg.skill.gatherGapD;
        const to = gatherTargets(a.walker.x, b.walker.x, need);
        for (const [x, tx] of [[a, to.ax], [b, to.bx]] as Array<[Actor, number]>) {
            x.walker.path = [{ x: clampWalkX(this.cfg, tx), y: x.walker.y }];
            x.state = 'walk';
            x.hold = run.left + 1;
            if (!pick) this.setActivity(x, cfg[kind as 'quarrel' | 'reconcile'].symbolActivity);
        }
        if (!pick) {
            const line = kind ? this.autoLineProvider?.(kind, aId, bId) : null;
            if (line) this.showLineBubble(aId, line);
        }
        return true;
    }

    /** 結束互動：清圖示與暫留；喝茶完成才結算好感（只走友誼行為表，沒有對應行為就不改） */
    private endAuto(run: AutoRun, completed: boolean): void {
        this.autoRuns.splice(this.autoRuns.indexOf(run), 1);
        for (const id of [run.aId, run.bId]) {
            const x = this.byId(id);
            if (x.auto !== run) continue;
            x.auto = null;
            x.hold = 0;
            x.timer = 0.3;
            this.setActivity(x, null);
        }
        if (!completed || run.kind === 'duo') return;
        const action = autoInteractFriendshipAction(run.kind);
        const s = this.sessionOrNull();
        if (action && s) s.applyFriendshipAction(action, run.aId, run.bId);
    }

    // ───────────────────────────── 同道中人 ─────────────────────────────

    private updatePeers(dt: number): void {
        const sk = this.cfg.skill;
        this.peerCooling.forEach((left, key) => {
            if (left - dt <= 0) this.peerCooling.delete(key);
            else this.peerCooling.set(key, left - dt);
        });
        for (const p of this.peers.slice()) {
            p.t += dt;
            p.detailLeft = Math.max(0, p.detailLeft - dt);
            if (p.t >= sk.peerBubbleSec && p.detailLeft <= 0) this.peers.splice(this.peers.indexOf(p), 1);
        }
        this.peerScanAcc += dt;
        if (this.peers.length > 0 || this.peerScanAcc < PEER_SCAN_SEC) return;
        this.peerScanAcc = 0;
        const found = findPeerPair(this.skillBook(), this.skillActors(), new Set(this.peerCooling.keys()));
        if (!found) return;
        const a = this.actors.find((x) => x.cast.id === found.aId)!;
        const b = this.actors.find((x) => x.cast.id === found.bId)!;
        if (a.inside > 0 || b.inside > 0 || a.auto || b.auto) return; // 有人在店裡或正在自主互動：下一輪再配對
        this.peerCooling.set(pairKey(found.aId, found.bId), sk.peerCooldownSec);
        const need = this.cfg.head.sizePx * perspectiveScale(this.cfg, a.walker.y) * sk.gatherGapD;
        const to = gatherTargets(a.walker.x, b.walker.x, need);
        for (const [x, tx] of [[a, to.ax], [b, to.bx]] as Array<[Actor, number]>) {
            x.walker.path = [{ x: clampWalkX(this.cfg, tx), y: x.walker.y }];
            x.state = 'walk';
            x.hold = sk.peerBubbleSec + sk.detailSec;
            this.setActivity(x, null);
        }
        this.peers.push({ a, b, skillId: found.skillId, t: 0, detailLeft: 0 });
    }

    /** 點武將彈窗：置中面板，左邊 Q 頭、右邊名字／一句台詞／所在店面，下方兩個動作 */
    private buildPopup(): void {
        const root = this.node;
        const panel = makeBox(root, 'StreetCharPopup', new Color(28, 26, 36, 235));
        placeBox(panel, 0, 0, POPUP_W, POPUP_H);
        panel.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        panel.active = false;
        this.popup = panel;
        const head = new Node('Head');
        head.layer = root.layer;
        head.addComponent(UITransform).setContentSize(140, 140);
        panel.addChild(head);
        head.setPosition(-190, 60, 0);
        this.popupHead = head.addComponent(Sprite);
        this.popupHead.sizeMode = Sprite.SizeMode.CUSTOM;
        // 文字列不用透明底框：本專案底框 alpha 會乘給子節點，alpha 0 會讓文字整個看不到；改用空節點當容器
        const row = (name: string, y: number, h: number, size: number, align: 'left' | 'center'): Label => {
            const holder = new Node(name);
            holder.layer = root.layer;
            const ut = holder.addComponent(UITransform);
            ut.setContentSize(320, h);
            ut.setAnchorPoint(0.5, 0.5);
            panel.addChild(holder);
            holder.setPosition(80, y, 0);
            const lb = makeLabel(holder, 'Text', size, new Color(255, 255, 255, 255), align);
            lb.node.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
            fitLabel(lb, 320, h, 4);
            return lb;
        };
        this.popupName = row('Name', 110, 50, 34, 'left');
        this.popupLine = row('Line', 30, 120, 26, 'left');
        this.popupVenue = row('Venue', -60, 40, 24, 'left');
        const btn = (name: string, x: number, text: string, onTap: () => void): void => {
            const box = makeBox(panel, name, new Color(70, 90, 130, 230));
            placeBox(box, x, -120, 160, 56);
            box.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
            const lb = makeLabel(box, 'Text', 26, new Color(255, 255, 255, 255));
            lb.node.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
            fitLabel(lb, 160, 56, 0);
            lb.string = text;
            box.on(Node.EventType.TOUCH_END, onTap);
        };
        btn('Greet', -170, this.tOr('life.street.popup.greet', '打招呼'), () => this.popupSay());
        btn('Look', 0, this.tOr('life.street.popup.look', '看看他在做什麼'), () => this.popupLook());
        btn('Do', 170, '', () => this.popupDo());
        btn('Close', 230, '×', () => this.closePopup());
        const close = panel.getChildByName('Close')!;
        placeBox(close, 230, 130, 56, 56);
        close.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        this.needPanel = new StreetNeedPanelView(panel, this.needCfg, (k) => this.t(k));
        this.layoutNeedPanel();
    }

    /** 缺譯時回退到中文備援（讀取端不顯示 key） */
    private tOr(key: string, zh: string): string {
        const s = this.t(key);
        return s === key ? zh : s;
    }

    private venueName(venue: string): string {
        return this.tOr(`life.scene.${venue}`, venue);
    }

    private lineText(line: SoloLine): string {
        const s = this.t(line.key);
        return s === line.key ? line.zh : s;
    }

    private openPopup(a: Actor): void {
        if (!this.popup) return;
        this.closePairMenu();
        this.popupActor = a;
        this.popupSeed = a.seed * 1000 + Math.floor(this.elapsed * 10);
        const pick = this.choices.get(a.cast.id);
        const frame = pick ? this.frames.get(pick.path) : undefined;
        this.releasePopupView();
        const animated = this.mountPopupHead(a, pick, frame);
        if (this.popupHead) {
            this.popupHead.spriteFrame = frame ?? null;
            this.popupHead.node.active = !animated && !!frame;
        }
        this.popupName!.string = this.t(a.cast.nameKey);
        this.needPanel?.show(this.needBook.get(a.cast.id));
        this.popupVenue!.string = this.venueName(a.venue);
        this.popupLastId = null;
        this.popupLine!.string = this.nextLine();
        this.wrapPopupLine();
        this.refreshDoButton();
        this.popup.active = true;
    }

    private nextLine(): string {
        const line = pickSoloLine(charPopupJson.soloLines as SoloLine[], this.popupSeed, this.popupLastId);
        if (!line) return '';
        this.popupLastId = line.id;
        const text = this.lineText(line);
        return this.popupActor && this.lineBlocked(this.popupActor, text) ? '' : text;
    }

    private lineBlocked(a: Actor, text: string): boolean {
        return isLineBlockedFor(realGeneralKeyOf(a.cast.id), text);
    }

    /** 打招呼：武將換一句生活台詞（同一人不重複上一句） */
    private popupSay(): void {
        if (!this.popup || !this.popupActor) return;
        if (this.popupHandle !== INVALID_HANDLE) this.anim.play(this.popupHandle, 'nod');
        this.popupSeed++;
        this.popupLine!.string = this.nextLine();
        this.wrapPopupLine();
    }

    private venueAction(): VenueAction | null {
        if (!this.popupActor) return null;
        const session = services().session;
        return venueActionFor(charPopupJson.venueActions as unknown as Record<string, VenueAction>, this.popupActor.venue,
            session.isAdultHousehold() && session.isAdultGeneral(this.popupActor.cast.id));
    }

    /** 依所在店面刷新第三顆按鈕的字（沒有可做的事就隱藏） */
    private refreshDoButton(): void {
        const box = this.popup?.getChildByName('Do');
        if (!box) return;
        const act = this.venueAction();
        box.active = act !== null;
        if (act) box.getChildByName('Text')!.getComponent(Label)!.string = this.tOr(act.key, act.zh);
    }

    /** 做這家店該做的事：武將回一句專屬的話 */
    private popupDo(): void {
        const act = this.venueAction();
        if (!this.popup || !this.popupActor || !act) return;
        if (this.popupHandle !== INVALID_HANDLE) this.anim.play(this.popupHandle, 'nod');
        this.popupSeed++;
        const r = pickSoloLine(act.replies, this.popupSeed, this.popupLastId);
        if (!r) return;
        this.popupLastId = r.id;
        const reply = this.tOr(r.key, r.zh);
        this.popupLine!.string = this.lineBlocked(this.popupActor, reply) ? this.nextLine() : reply;
        this.wrapPopupLine();
    }

    /** 英文回話比框寬太多時換行（框高 120 夠三行）；中日文維持單行縮字 */
    private wrapPopupLine(): void {
        const line = this.popupLine!;
        line.enableWrapText = uxNeedsLatinWrap(line.string, line.fontSize, 312);
    }

    /** 看看他在做什麼：顯示所在店面，並把名字泡泡拉出來 */
    private popupLook(): void {
        if (!this.popup || !this.popupActor) return;
        this.popupVenue!.string = this.venueName(this.popupActor.venue);
        this.popupActor.nameLeft = NAME_SHOW_SEC;
    }

    // ───────────────────────────── 人際選單 ─────────────────────────────

    private buildPairMenu(): void {
        this.pairMenu = new StreetPairMenuView(this.node, (act) => this.pairPick(act), () => this.closePairMenu(), () => this.openBondPanel());
        this.layoutPairMenu();
    }

    private openPairMenuById(aId: string, bId: string): void {
        const a = this.actors.find((x) => x.cast.id === aId);
        const b = this.actors.find((x) => x.cast.id === bId);
        if (a && b) this.openPairMenu(a, b);
    }

    /** 開選單；沒有遊戲工作階段（單獨預覽）或沒有可做的選項時回 false */
    private openPairMenu(a: Actor, b: Actor): boolean {
        const s = this.sessionOrNull();
        if (!s || !this.pairMenu || a === b) return false;
        const kind = relationKindOf(s.pairAffinity(a.cast.id, b.cast.id));
        const actions = menuActions(kind);
        // 知己／結親鈕獨立於好感判斷：有可做項目才出現，就算沒有其他選項選單也要能開
        const bondOffer = lifeBondOffersOf(s, a.cast.id, b.cast.id)[0];
        if (actions.length === 0 && !bondOffer) return false;
        this.closePopup();
        this.pairMenuActors = [a, b];
        this.pairMenu.open(this.t(a.cast.nameKey), this.t(b.cast.nameKey), kind, actions, bondOffer?.icon);
        return true;
    }

    /** 人際選單的 ☆／♥ 鈕：關選單，開知己／結親小面板；成功後刷新頭上標記 */
    private openBondPanel(): void {
        const pair = this.pairMenuActors;
        const s = this.sessionOrNull();
        this.closePairMenu();
        if (!pair || !s) return;
        openLifeBondsPanel(this.node, {
            t: this.t,
            aId: pair[0].cast.id,
            bId: pair[1].cast.id,
            host: s,
            nameOf: (id) => { const x = this.actors.find((it) => it.cast.id === id); return x ? this.t(x.cast.nameKey) : id; },
            onDone: () => this.bondLink.refreshBadges(s.lifeBonds),
        });
    }

    private closePairMenu(): void {
        this.pairMenu?.close();
        this.pairMenuActors = null;
    }

    /** 選項效果只走現有好感 API（友誼行為表），數值與每季上限由表決定 */
    private pairPick(act: PairAction): void {
        const pair = this.pairMenuActors;
        const s = this.sessionOrNull();
        this.closePairMenu();
        if (!pair || !s || !PAIR_ACTION_FRIENDSHIP_ID[act]) return;
        const id = pairPickFriendshipId(act, relationKindOf(s.pairAffinity(pair[0].cast.id, pair[1].cast.id)));
        // 不套用好感（宿敵鬥嘴）：只給演出圖示，不顯示數值
        if (!id) { this.showLineBubble(pair[0].cast.id, PAIR_ACTION_ICON[act]); return; }
        const r = s.applyFriendshipAction(id, pair[0].cast.id, pair[1].cast.id);
        if (!r.applied) {
            // 次數用完／冷卻中／沒有變化：不顯示「♥ 0」，改說明原因
            this.showLineBubble(pair[0].cast.id, this.pairBlockedText(r.reason));
            return;
        }
        if (s.hasSaveService) void s.save().catch(() => undefined);
        const sign = r.delta > 0 ? '+' : '';
        this.showLineBubble(pair[0].cast.id, `${PAIR_ACTION_ICON[act]} ${sign}${r.delta}`);
    }

    /** 友誼行為沒生效時給玩家看的原因（i18n 缺譯就用中文後備） */
    private pairBlockedText(reason: FriendshipActionSkipReason | undefined): string {
        switch (reason) {
            case 'season-cap': return this.tOrZh('life.street.pair.seasonCap', '這季已經做過很多次了');
            case 'cooldown': return this.tOrZh('life.street.pair.cooldown', '過陣子再說吧');
            case 'no-change': return this.tOrZh('life.street.pair.noChange', '關係沒有變化');
            default: return this.tOrZh('life.street.pair.unavailable', '現在沒辦法這樣做');
        }
    }

    private closePopup(): void {
        if (this.popup) this.popup.active = false;
        this.popupActor = null;
        this.releasePopupView();
    }

    /** 借 Q 頭池的 view 掛到彈窗，設成該武將的頭框，並播放他現在的動作（沒有就 idle）；回傳是否成功 */
    private mountPopupHead(a: Actor, pick: HeadSourceChoice | undefined, frame: SpriteFrame | undefined): boolean {
        if (!this.popup || !pick || !frame) return false;
        const cfg = this.cfg;
        const view = this.headPool.acquire();
        if (!view) return false;
        const c = a.cast;
        for (const n of [view.root, view.shadow, view.head]) n.layer = this.node.layer;
        view.seed = (this.popupSeed % 97 + 1) * 7919;
        view.focusDistance = 0;
        view.setBoxHead(frame, cfg.head.sizePx, {
            circular: pick.circular, frameColor: new Color(...hexRgb(cfg.box.frameColor[c.gender]), 255),
            outline: new Color(...hexRgb(cfg.box.outline), 255), ringPx: cfg.box.ringPx, outlinePx: cfg.box.outlinePx,
            crop: c.crop, name: '', lift: cfg.box.liftD * cfg.head.sizePx,
        });
        const handle = this.anim.register(view);
        if (handle === INVALID_HANDLE) { this.headPool.release(view); return false; }
        const k = 130 / cfg.head.sizePx;
        view.root.active = true;
        this.popup.addChild(view.root);
        // view 原點在腳底、頭在上方 head.y 處：往下移讓頭心對到面板左側 (-190, 60)
        view.root.setPosition(-190, 60 - view.head.position.y * k, 0);
        view.root.setScale(k, k, 1);
        this.anim.play(handle, a.clip && this.anim.hasClip(a.clip) ? a.clip : 'idle');
        this.popupView = view;
        this.popupHandle = handle;
        return true;
    }

    private releasePopupView(): void {
        if (this.popupHandle !== INVALID_HANDLE) this.anim.unregister(this.popupHandle);
        if (this.popupView) this.headPool.release(this.popupView);
        this.popupView = null;
        this.popupHandle = INVALID_HANDLE;
    }

    /** 點到同道中人的其中一位：把泡泡換成相性說明（+0.06）；回傳是否有處理 */
    private tapPeer(actor: Actor): boolean {
        const p = this.peers.find((x) => x.a === actor || x.b === actor);
        if (!p) return false;
        p.detailLeft = this.cfg.skill.detailSec;
        return true;
    }

    private peerText(p: Peer): string {
        if (p.detailLeft <= 0) return this.t('life.skill.peer.bubble');
        const book = this.skillBook();
        const hint = buildPeerHint(book.levels(lifeIdOfCast(p.a.cast.id)), book.levels(lifeIdOfCast(p.b.cast.id)));
        return hint ? this.t(hint.detailKey, this.t(hint.skillNameKey), formatBonus(hint.bonus)) : this.t('life.skill.peer.bubble');
    }

    // ───────────────────────────── 相遇與對話 ─────────────────────────────

    private detectMeetings(): void {
        const cfg = this.cfg;
        if (this.talks.length >= MAX_TALKS) return;
        for (let i = 0; i < this.actors.length; i++) {
            const a = this.actors[i];
            if (a.state === 'talk' || a.inside > 0 || a.cooldown > 0 || a.auto || a.held || a.cast.role === 'jumper') continue;
            for (let j = i + 1; j < this.actors.length; j++) {
                const b = this.actors[j];
                if (b.state === 'talk' || b.inside > 0 || b.cooldown > 0 || b.auto || b.held || b.cast.role === 'jumper') continue;
                if (canMeet(cfg, a.walker, b.walker)) { this.startTalk(a, b); break; }
            }
        }
    }

    private startTalk(a: Actor, b: Actor): void {
        if (a === b || a.state === 'talk' || b.state === 'talk') return;
        const pick = pickDialogue(this.cfg, a.cast.id, b.cast.id, ++this.talkSeq + a.index * 3 + b.index, this.lastDialogue);
        this.lastDialogue = pick.dialogue.id;
        const talk: Talk = { a, b, dialogue: pick.dialogue, swap: pick.swap, t: -this.cfg.talk.startDelaySec, shown: 0 };
        for (const x of [a, b]) {
            x.state = 'talk';
            x.talk = talk;
            x.walker.path = [];
            this.play(x, 'idle');
        }
        // 互相面對
        a.dir = b.walker.x >= a.walker.x ? 1 : -1;
        b.dir = -a.dir as 1 | -1;
        this.anim.setFacing(a.handle, a.dir);
        this.anim.setFacing(b.handle, b.dir);
        this.talks.push(talk);
    }

    private updateTalks(dt: number): void {
        const cfg = this.cfg;
        for (const talk of this.talks.slice()) {
            talk.t += dt;
            const idx = Math.min(talk.dialogue.lines.length, Math.floor(talk.t / cfg.talk.lineSec) + 1);
            if (talk.t >= 0 && idx > talk.shown) {
                talk.shown = idx;
                const line = talk.dialogue.lines[idx - 1];
                const speaker = (line.who === 0) !== talk.swap ? talk.a : talk.b;
                this.anim.play(speaker.handle, 'nod');
                this.anim.queue(speaker.handle, 'idle');
                speaker.clip = 'idle';
            }
            if (talk.t >= talk.dialogue.lines.length * cfg.talk.lineSec + 1) this.endTalk(talk);
        }
    }

    private endTalk(talk: Talk): void {
        this.talks.splice(this.talks.indexOf(talk), 1);
        for (const x of [talk.a, talk.b]) {
            x.talk = null;
            x.state = 'idle';
            x.timer = 0.3;
            x.cooldown = this.cfg.talk.cooldownSec;
            x.sipT = 1.2;
        }
    }

    // ───────────────────────────── 每幀 ─────────────────────────────

    public update(dt: number): void {
        if (!this.built) return;
        dt = Math.min(dt, 0.1);
        this.elapsed += dt;
        const ui = this.node.getComponent(UITransform)!;
        if (Math.abs(ui.contentSize.width - this.w) > 0.5 || Math.abs(ui.contentSize.height - this.h) > 0.5) this.relayout();
        if (Math.abs(this.pxTarget - this.px) > 0.5) {
            this.px += (this.pxTarget - this.px) * Math.min(1, dt * 7);
            this.applyCamera();
        }
        this.stepActors(dt);
        this.tickAuto(dt);
        this.tickPraise(dt);
        this.tickLineBubble(dt);
        this.scanWish(dt);
        this.tickPopupNeeds(dt);
        this.anim.update(dt);
        this.symbols.tick(dt);
        this.symbols.system.setFocus(-this.px / this.scale, 0, this.w / this.scale);
        this.lighting.update(dt);
        this.syncActors();
        this.energyAcc += dt;
        if (this.energyAcc >= ENERGY_TICK_SEC) {
            this.energyAcc = 0;
            for (const a of this.actors) a.view.setEnergy(energyOf(a.cast.id, this.elapsed, (id) => this.energyBook.ratio(id)));
        }
        this.sortAcc += dt;
        if (this.sortAcc > 0.15) {
            this.sortAcc = 0;
            this.sortActors();
            // 大廳後掛的面板會被拉到最上層；雛形是全螢幕疊層，要一直留在最上面
            const parent = this.node.parent;
            if (parent && this.node.getSiblingIndex() !== parent.children.length - 1) this.node.setSiblingIndex(parent.children.length - 1);
        }
        this.updateBubbles();
    }

    /** 一位武將的畫面幾何：渲染腳底（世界座標、y 向上）、透視倍率、頭徑、頭底離地高度、整組高度 */
    private geo(a: Actor): { wx: number; wy: number; s: number; D: number; lift: number; H: number } {
        const cfg = this.cfg;
        const s = perspectiveScale(cfg, a.walker.y);
        const D = cfg.head.sizePx * s;
        return {
            wx: a.walker.x - cfg.world.width / 2,
            wy: cfg.world.height / 2 - renderFootY(cfg, a.walker.y),
            s, D, lift: cfg.box.liftD * D, H: groupHeight(cfg, a.walker.y),
        };
    }

    private syncActors(): void {
        for (const a of this.actors) {
            const g = this.geo(a);
            a.view.root.setPosition(g.wx, g.wy, 0);
            a.view.root.setScale(g.s, g.s, 1);
            this.symbols.system.move(a.symId, g.wx, g.wy + g.H + g.D * 0.3, g.D);
        }
    }

    /** 越靠下（y 越大）越靠前 */
    private sortActors(): void {
        const sorted = this.actors.slice().sort((x, y) => y.walker.y - x.walker.y);
        sorted.forEach((a, i) => { if (a.view.root.getSiblingIndex() !== i) a.view.root.setSiblingIndex(i); });
    }

    // ───────────────────────────── 泡泡 ─────────────────────────────

    private headAnchor(a: Actor, withSymbol: boolean): { x: number; y: number } {
        const g = this.geo(a);
        const top = g.H + (withSymbol ? g.D * 0.95 : g.D * 0.12);
        return { x: this.px + g.wx * this.scale, y: (g.wy + top) * this.scale };
    }

    /** 同時最多 bubble.maxShown 個：每場對話只顯示「最新那一句」，點名字泡泡排最後 */
    private collectBubbles(): ShownBubble[] {
        const out: ShownBubble[] = [];
        for (const p of this.peers) out.push({ id: `peer:${pairKey(p.a.cast.id, p.b.cast.id)}:${p.detailLeft > 0 ? 'd' : 'b'}`, actor: p.a, text: this.peerText(p), kind: 'peer' });
        for (const talk of this.talks) {
            if (talk.shown <= 0) continue;
            const i = talk.shown - 1;
            const line = talk.dialogue.lines[i];
            const speaker = (line.who === 0) !== talk.swap ? talk.a : talk.b;
            out.push({ id: `${talk.dialogue.id}:${i}`, actor: speaker, text: this.t(line.key), kind: 'line' });
        }
        if (this.lineBubble) out.push({ id: `grab:${this.lineBubble.actor.cast.id}`, actor: this.lineBubble.actor, text: this.lineBubble.text, kind: 'line' });
        if (this.praiseBubble) out.push({ id: `praise:${this.praiseBubble.actor.cast.id}`, actor: this.praiseBubble.actor, text: this.praiseBubble.text, kind: 'praise' });
        for (const a of this.actors) {
            if (a.nameLeft > 0 && !out.some((b) => b.actor === a)) out.push({ id: `name:${a.cast.id}`, actor: a, text: this.t(a.cast.nameKey), kind: 'name' });
        }
        // 低需求小圖示：只在該武將頭上沒有其他泡泡時顯示（沿用 praise 種類，不新增 kind）
        for (const a of this.actors) {
            if (out.some((b) => b.actor === a) || a.auto) continue;
            if (this.wishReady.has(a.cast.id)) out.push({ id: `wish:${a.cast.id}`, actor: a, text: wishBadgeIcon(), kind: 'praise' });
        }
        // 知己／結親小標記（☆／♥）：同樣只在頭上沒有其他泡泡時顯示
        for (const a of this.actors) {
            if (out.some((b) => b.actor === a)) continue;
            const bondIcon = this.bondLink.badgeOf(a.cast.id);
            if (bondIcon) out.push({ id: `bond:${a.cast.id}`, actor: a, text: bondIcon, kind: 'praise' });
        }
        for (const a of this.actors) {
            if (out.some((b) => b.actor === a) || a.auto) continue;
            const low = this.needBook.lowest(a.cast.id, this.needCfg);
            if (low) out.push({ id: `need:${a.cast.id}`, actor: a, text: this.needCfg.icons[low.need], kind: 'praise' });
        }
        // 街上所有泡泡的年齡閘（台詞、抓放、稱讚、同伴閒聊都經過這裡）
        return orderByBubblePriority(out.filter((b) => b.actor.inside <= 0 && !this.lineBlocked(b.actor, b.text))).slice(0, Math.min(BUBBLE_POOL, this.cfg.bubble.maxShown));
    }

    private feetAnchor(a: Actor): { x: number; y: number } {
        const g = this.geo(a);
        return { x: this.px + g.wx * this.scale, y: g.wy * this.scale };
    }

    /** 不准被泡泡蓋住的區塊：所有武將（含頭上符號）與畫面四角的按鈕 */
    private obstacles(): Array<{ cx: number; cy: number; w: number; h: number }> {
        const out: Array<{ cx: number; cy: number; w: number; h: number }> = [];
        for (const a of this.actors) {
            const f = this.feetAnchor(a);
            const g = this.geo(a);
            const hgt = (g.H + (a.activity !== null ? g.D * 0.95 : g.D * 0.1)) * this.scale;
            const wid = g.D * 1.1 * this.scale;
            out.push({ cx: f.x, cy: f.y + hgt / 2 - 6, w: wid, h: hgt + 12 });
        }
        const hw = this.w / 2;
        const hh = this.h / 2;
        out.push({ cx: -hw + 110, cy: hh - 40, w: 220, h: 80 });
        out.push({ cx: hw - 125, cy: hh - 40, w: 250, h: 80 });
        out.push({ cx: -hw + 54, cy: -hh + 160, w: 108, h: 100 });
        out.push({ cx: hw - 54, cy: -hh + 160, w: 108, h: 100 });
        out.push({ cx: 0, cy: -hh + 38, w: 660, h: 56 });
        return out;
    }

    private updateBubbles(): void {
        const cfg = this.cfg;
        const items = this.collectBubbles();
        const reqs: BubbleRequest[] = items.map((it) => {
            const size = it.kind === 'name' ? { w: Math.max(120, it.text.length * 34 + 40), h: 56 } : estimateBubbleSize(it.text, cfg);
            const anc = this.headAnchor(it.actor, it.actor.activity !== null);
            const feet = this.feetAnchor(it.actor);
            return { id: it.id, kind: it.kind, ax: anc.x, ay: anc.y + cfg.bubble.tailPx, fx: feet.x, fy: feet.y - cfg.bubble.tailPx, w: size.w, h: size.h };
        });
        const bounds = { minX: -this.w / 2 + 6, maxX: this.w / 2 - 6, minY: -this.h / 2 + 6, maxY: this.h / 2 - 6 };
        const placed = layoutBubbles(reqs, bounds, cfg.bubble.gapPx, this.obstacles());
        this.bubbles.forEach((bn, i) => {
            const it = items[i];
            if (!it) { bn.node.active = false; return; }
            const p = placed[i];
            const req = reqs[i];
            bn.node.active = true;
            bn.node.setPosition(p.cx, p.cy, 0);
            bn.node.getComponent(UITransform)!.setContentSize(p.w, p.h);
            const lt = bn.label.node.getComponent(UITransform)!;
            lt.setContentSize(p.w - cfg.bubble.padPx * 2, p.h - cfg.bubble.padPx * 2);
            bn.label.fontSize = it.kind === 'name' ? 30 : cfg.bubble.fontPx;
            bn.label.lineHeight = Math.round(bn.label.fontSize * 1.25);
            if (bn.label.string !== it.text) bn.label.string = it.text;
            bn.opacity.opacity = 255;
            // 泡泡在頭頂上方就指向頭頂，否則（放在腳下）指向腳
            const above = p.cy >= req.ay;
            const tx = (above ? req.ax : req.fx) - p.cx;
            const ty = (above ? req.ay - cfg.bubble.tailPx : req.fy + cfg.bubble.tailPx) - p.cy;
            this.drawBubble(bn.gfx, p.w, p.h, tx, ty, it.kind === 'peer' || it.kind === 'name');
        });
    }

    private drawBubble(g: Graphics, w: number, h: number, tx: number, ty: number, name: boolean): void {
        const r = 16;
        const tail = this.cfg.bubble.tailPx;
        const fill = name ? new Color(255, 236, 170, 250) : new Color(255, 255, 255, 250);
        const line = new Color(60, 44, 30, 255);
        g.clear();
        g.lineWidth = 3;
        g.strokeColor = line;
        g.fillColor = fill;
        // 尾巴：目標在泡泡下方就從底邊指下去，在上方就從頂邊指上去；目標在泡泡左右範圍內才畫
        const down = ty < -h / 2;
        const up = ty > h / 2;
        if (down || up) {
            const edge = down ? -h / 2 : h / 2;
            // 尾巴長度上限：泡泡被擠到離說話者很遠（例如頭在畫面頂端）時，尾巴只畫短短一截，不蓋過整棟店
            const maxLen = tail * 2.5;
            const dist = Math.abs(ty - edge);
            if (dist > maxLen) {
                const k = maxLen / dist;
                tx *= k;
                ty = edge + (ty - edge) * k;
            }
            const bx = Math.max(-w / 2 + r + tail, Math.min(w / 2 - r - tail, tx));
            g.moveTo(bx - tail, edge);
            g.lineTo(Math.max(-w / 2, Math.min(w / 2, tx)), ty);
            g.lineTo(bx + tail, edge);
            g.stroke();
            g.fill();
        }
        g.roundRect(-w / 2, -h / 2, w, h, r);
        g.fill();
        g.stroke();
        if (down || up) {
            const edge = down ? -h / 2 : h / 2;
            const bx = Math.max(-w / 2 + r + tail, Math.min(w / 2 - r - tail, tx));
            g.fillColor = fill;
            g.rect(bx - tail + 1.5, down ? edge - 2 : edge - 1, tail * 2 - 3, 3);
            g.fill();
        }
    }

    // ───────────────────────────── 除錯 ─────────────────────────────

    private debugState(): unknown {
        return {
            scale: this.scale,
            px: this.px,
            actors: this.actors.map((a) => ({
                id: a.cast.id, state: a.state, clip: a.clip, venue: a.venue, x: Math.round(a.walker.x), y: Math.round(a.walker.y),
                activity: a.activity, talk: a.talk?.dialogue.id ?? null,
            })),
            talks: this.talks.length,
            bubbles: this.collectBubbles().map((b) => b.text),
        };
    }

    protected onDestroy(): void {
        this.bondLink.destroy();
        services().session.setStreetEnergyRuntime(this.energyBook.snapshot());
        this.unsubLineBubble?.();
        this.unsubLineBubble = null;
        this.unsubPairMenu?.();
        this.unsubPairMenu = null;
        this.lineBubble = null;
        this.releasePopupView();
        for (const asset of this.heldAssets) asset.decRef();
        this.heldAssets = [];
        for (const a of this.actors) {
            this.anim.unregister(a.handle);
            this.symbols.system.remove(a.symId);
            // 節點已銷毀就不還池（不能再重用）
            if (a.view.root.isValid) this.headPool.release(a.view);
        }
        this.symbols.dispose();
        delete (globalThis as Record<string, unknown>)['__streetQ'];
    }
}

function hexRgb(hex: string): [number, number, number] {
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
}

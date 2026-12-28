// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；武將詳情新畫面（PROG-2-12426、PROG-2-12473）
/**
 * GeneralDetailScreen — 武將詳情新畫面：五個分頁（能力、技能、裝備、關係、故事），加上升星、星階兩頁與一個小視窗。
 *
 * 只管畫和回報點擊；內容由 GeneralDetailModel 算好，送禮、點亮、換人由呼叫端做完後再呼叫 refresh()。
 * 裝備頁的內容是舊畫面的 ContentSlot，由呼叫端 attachEmbed() 放進來，離開分頁時 detachEmbed() 還回去。
 * 節點只建一次，重畫時只換內容；背景走大圖快取，立繪和技能小圖換掉或關閉時放開。
 *
 * Unity 對照：一個全螢幕 Panel 的 View 腳本。
 */
import { BlockInputEvents, Color, Game, game, Graphics, Label, Mask, Node, resources, ScrollView, Size, Sprite, SpriteFrame, Texture2D, UITransform, Vec3 } from 'cc';
import type { BigImageHandle } from '../../core/bigimage/BigImageCache';
import { getBigImageCache } from '../../core/bigimage/BigImageLoaderCc';
import { releaseGeneralDetailAtlas } from '../life/UiAtlasImage';
import { hasSkillPopupArt, skillPopupArtTexturePath } from '../../core/life/LifeSkillArtPaths';
import { resolveGeneralPortraitResources } from '../../core/systems/GeneralArtPaths';
import { LordDwellTimer } from '../../shared/LordDwellTimer';
import { STAT_ICONS } from '../../shared/StatIconConfig';
import { BATTLE_CAP_DISPLAY } from '../../core/systems/StatLayers';
import { GeneralRingAvatar } from '../components/GeneralRingAvatar';
import { currentScreenCssScale } from '../core/ReadableText';
import { readableFontSize } from '../../shared/ReadableFontSize';
import { PremiumButton } from '../components/PremiumButton';
import { premiumChild, premiumLabel, premiumSprite } from '../components/PremiumKit';
import type { PickerRect } from '../core/GeneralPickerLayout';
import { hex, MissionScreenBase } from '../mission/MissionScreenBase';
import {
    APT, bondRects, CARDS_PER_PAGE, clipText, WIDE_INFO, wideLineageRects, widePickerRects, embedRect, generalDetailLayout, HERO_UNIT, heroRects, infoRects, lifeRects, moveColumns, MOVES_PER_PAGE, popupRects, skillSwitchRects, stageRects, starUpRects,
    statsRects, storyRects, heroStatTexts, tallRects, ARTS_PER_PAGE, FLAGS_PER_PAGE, RAIL_FACES, RAIL_PER_PAGE,
    careerRects, type GeneralDetailLayout, type MoveColumn,
} from './GeneralDetailLayout';
import { buildAptitudeInfoView, buildCareerView, buildIdentityRows, buildLineageInfoView, infoTextOf, type InfoRow, loyaltyTagOf } from './GeneralDetailInfoModel';
import type { BattleRecordLike } from '../../core/systems/BattleRecordStats';
import {
    buildBonds, buildHead, buildHeroInfo, buildLife, buildPower, buildSkills, buildStage, buildStarUp, buildStatCard, buildStats, buildStory, pageOf, starSummary,
    type ArtView, type BondRow, type GeneralDetailContext, type KeyValue, type MoveView, type StepTone,
} from './GeneralDetailModel';
import { GENERAL_DETAIL_TEXT, generalDetailText, type GeneralDetailTextId } from './GeneralDetailUxText';
import { SKIN, type SkinImage } from './GeneralDetailSkin';
import { DetailSkinArt, type DetailSkinImage } from './DetailSkinArt';
import { applyEquipCellLook, restoreEquipCellLook } from './GeneralDetailEquipSkin';
import { TallySlotPanel } from './TallySlotPanel';
import { TALLY_SLOT_SIDE_RATIO, TALLY_SLOT_STACK_CSS } from './TallySlotText';
import { uiPx } from '../kit/UiKitNodes';
import { LINEAGE_PACE, SPIRIT_VISIBLE_ACTIONS } from './GeneralDetailLayout';
import { services } from '../../core/managers/ServiceLoader';
import { spiritSlotViewOf } from '../../core/systems/SpiritSlotState';
import { spiritSlotActions, type SpiritSlotAction, type SpiritSlotState } from '../../core/systems/BloodlineRightPanelLayout';
import { SPIRIT_PICKER_PAGE_SIZE, spiritPickerPage, spiritPickerRows, type SpiritPickerRow } from '../../core/systems/SpiritSlotFlow';

/** 分頁：stats 能力、skills 技能（life 是技能裡的生活技能）、gear 裝備、bonds 關係、story 故事；star、stage 是升星、星階 */
export type GeneralDetailPage = 'stats' | 'skills' | 'life' | 'gear' | 'bonds' | 'story' | 'info' | 'star' | 'stage';
/** 資料頁的子分頁：血統、適性目前是占位；身分、生涯接 GeneralDetailInfoModel */
export type InfoSub = 'blood' | 'apt' | 'career' | 'id';
const INFO_SUBS: ReadonlyArray<{ key: InfoSub; id: GeneralDetailTextId }> = [
    { key: 'blood', id: 'info_sub_blood' },
    { key: 'apt', id: 'info_sub_apt' },
    { key: 'career', id: 'info_sub_career' },
    { key: 'id', id: 'info_sub_id' },
];

export interface GeneralDetailHandlers {
    onBack(): void;
    /** -1 上一位、1 下一位；呼叫端換好人之後呼叫 refresh() */
    onCycle(step: -1 | 1): void;
    /** 改看另一位（關係小視窗的金鈕） */
    onLookAt(generalId: string): void;
    /** 換了分頁；裝備頁要在這裡把舊內容接進來 */
    onPageChange(page: GeneralDetailPage, prev: GeneralDetailPage): void;
    onMore(): void;
    onGift(generalId: string): void;
    onGacha(): void;
    /** 點亮下一階；等待期間不收第二次點擊，做完自動重畫 */
    onAwaken(generalId: string): void | Promise<unknown>;
    /** 生涯頁的「全軍排行榜」鈕；沒接就不畫 */
    onLeaderboard?(): void;
    /** 關係頁入口鈕：開「武將詳情・關係」獨立頁 */
    onOpenRelations?(): void;
    /** 關係小視窗的「人生檔案」鈕：畫面已先關小視窗；呼叫端負責開大街檔案，失敗要還原畫面 */
    onLifeProfile?(generalId: string): void | Promise<unknown>;
    /** 關係頁沒有任何關係時的「去生活圈認識人」鈕；沒接就不畫這顆鈕 */
    onGoLife?(): void;
    /** 停留結算（只算前景，3 秒以上才有）；呼叫端把它記成主公互動 visit */
    onDwell?(generalId: string, sec: number): void;
}

type Popup = { kind: 'bond'; row: BondRow } | { kind: 'move'; move: MoveView } | { kind: 'bio'; text: string } | { kind: 'stat'; index: number } | { kind: 'power' };

const TABS: ReadonlyArray<{ id: GeneralDetailTextId; page: GeneralDetailPage }> = [
    { id: 'tab_stats', page: 'stats' },
    { id: 'tab_skills', page: 'skills' },
    { id: 'tab_gear', page: 'gear' },
    { id: 'tab_bonds', page: 'bonds' },
    { id: 'tab_story', page: 'story' },
];
/** 橫屏多一顆「資料」；直屏從右側圓鈕進 */
const WIDE_TABS = [...TABS, { id: 'tab_info', page: 'info' }] as const satisfies typeof TABS;
/** 皮的色票；換色只改 GeneralDetailSkin */
const K = SKIN.color;
const noop = (): void => undefined;

/** 一格技能小圖；png 的 meta 是 texture 型別，要載 Texture2D 再包成 SpriteFrame */
export class SkillIcon {
    private _path = '';
    /** 自己載入並 addRef 的貼圖與自建的 frame；釋放只認這兩個 */
    private _held: { texture: Texture2D; frame: SpriteFrame } | null = null;
    constructor(public readonly sprite: Sprite) {}

    public show(skillId: string): void {
        const path = hasSkillPopupArt(skillId) ? skillPopupArtTexturePath(skillId) ?? '' : '';
        if (path === this._path) return;
        this.clear();
        this._path = path;
        if (!path) return;
        resources.load(path, Texture2D, (error, texture) => {
            if (error || !texture || !this.sprite.isValid || this._path !== path) return;
            texture.addRef();
            const frame = new SpriteFrame();
            frame.packable = false;
            frame.texture = texture;
            this._held = { texture, frame };
            this.sprite.spriteFrame = frame;
        });
    }

    public clear(): void {
        // 不可從 spriteFrame.texture 反查：動態合圖會把它換成共用合圖貼圖，decRef 下去整張合圖被銷毀
        const held = this._held;
        this._held = null;
        this.sprite.spriteFrame = null;
        held?.frame.destroy();
        held?.texture.decRef();
        this._path = '';
    }
}

/** 直屏技能、關係兩頁的圓章分頁圖示，順序同 TABS */
const TAB_ICON = ['ic_rank', 'ic_skills', 'ic_gear', 'ic_bonds', 'ic_story'];
/** 一行拉丁字母的名字直著排會散掉，維持橫排 */
const vertical = (text: string): string => (/[\u3400-\u9fff]/.test(text) ? Array.from(text).join('\n') : text);
type Text = (id: GeneralDetailTextId, ...args: Array<string | number>) => string;

const SPIRIT_BUTTON_TEXT: Record<SpiritSlotAction, GeneralDetailTextId> = {
    insert: 'spirit_insert',
    replace: 'spirit_replace',
    unequip: 'spirit_unequip',
    setMain: 'spirit_setmain',
    detail: 'spirit_detail',
};

/** 這位武將的命槽狀態；拿不到 session 就當作沒有卡（與舊血統頁同一套判斷） */
function spiritRecords(): Parameters<typeof spiritSlotViewOf>[0] {
    try {
        return services().session.inventoryRecords;
    } catch {
        return [];
    }
}

function spiritSlotStateOf(generalId: string): SpiritSlotState {
    return spiritSlotViewOf(spiritRecords(), generalId, false).state;
}

/** 右側鈕圖示下的小字 */
const SIDE_LABEL: Record<string, GeneralDetailTextId> = { info: 'tab_info', skills: 'tab_skills', bonds: 'tab_bonds', story: 'tab_story', giftSide: 'side_gift', hMore: 'more' };

/** 舊裝備版型第一排格子上方的高度：留白 50＋標題列 36＋間距 14，留 6 */
const EMBED_TOP_SKIP = 94;
/** 裝備頁接進來的舊節點，離開時要還原到原位 */
interface EmbedHome { node: Node; parent: Node; index: number; scale: Vec3; position: Vec3; anchor: { x: number; y: number } }

export class GeneralDetailScreen extends MissionScreenBase<GeneralDetailLayout> {
    private readonly _tools = new Set<Node>();
    private readonly _sky: Sprite;
    private readonly _stage: Sprite;
    /** 立繪和它背後的柔影裁在同一格裡 */
    private readonly _clip: Node;
    private readonly _figureShadow: Sprite;
    private readonly _shadeArt: Sprite;
    private readonly _frame: Sprite;
    /** 框上的裝飾、五維章、星星、進度條：按名字重用 */
    private readonly _decor: Node;
    private readonly _images = new Map<string, Sprite>();
    /** 立繪要擺的位置：中心 x、頂端 y、高度；寬度照原圖比例算 */
    private _figureAt = { x: 0, y: 0, h: 0 };
    private _clipAt: PickerRect = { x: 0, y: 0, w: 0, h: 0 };
    /** 皮的貼圖，載到一張補畫一次；沒載到時用向量底頂著 */
    private readonly _skin: DetailSkinArt;
    private readonly _figure: Sprite;
    private _figureHandle: BigImageHandle<SpriteFrame> | null = null;
    private _figureFor = '';
    private readonly _front: Graphics;
    private readonly _faces: GeneralRingAvatar[] = [];
    private readonly _icons: SkillIcon[] = [];
    /** 小視窗：蓋在整頁上的另一層，用同一套畫法 */
    private readonly _pop: Node;
    private readonly _popInk: Graphics;
    private readonly _popFaces: GeneralRingAvatar[];
    /** 裝備頁的容器：捲動＋遮罩；內容是接進來的舊節點 */
    private readonly _embedScroll: Node;
    private readonly _embedView: Node;
    private readonly _embedContent: Node;
    private _embedded: EmbedHome | null = null;
    /** 裝備頁的虎符區塊（直拿在最上面、橫拿在左欄） */
    private _tallyHost: Node | null = null;
    private _tallyPanel: TallySlotPanel | null = null;
    private _context: (() => GeneralDetailContext | null) | null = null;
    private _handlers: GeneralDetailHandlers | null = null;
    private _page: GeneralDetailPage = 'stats';
    /** 資料頁目前的子分頁 */
    private _infoSub: InfoSub = 'id';
    /** 英靈卡選卡面板（插入或替換）；開著時血統頁改畫選卡 */
    private _spiritPick: { generalId: string; mode: 'insert' | 'replace'; rows: SpiritPickerRow[]; page: number; selected: string | null } | null = null;
    private _popup: Popup | null = null;
    /** 各清單看到第幾頁 */
    private readonly _pages = { tactics: 0, ultimates: 0, life: 0, bonds: 0 };
    private _busy = false;
    /** 直屏技能頁點開的小卡（戰法 t0、奧義 a0、與你 you）；空字串＝沒開 */
    private _openBubble = '';
    /** 蓋在頭像上的小牌（關係類別），要比頭像晚建立 */
    private readonly _over: Graphics;
    /** 停留計時：開啟、換人、關閉、切前後景時接線 */
    private readonly _dwell = new LordDwellTimer({
        now: () => Date.now(),
        commit: (id, sec) => this._handlers?.onDwell?.(id, sec),
    });
    /** 遊戲前景與本畫面是否露出（外層 onMore 藏起時為 false）；兩者都成立才計時 */
    private _gameFg = true;
    private _panelShown = true;
    private readonly _onHide = (): void => { this._gameFg = false; this._applyDwell(); };
    private readonly _onShow = (): void => { this._gameFg = true; this._applyDwell(); };

    constructor(parent: Node) {
        super(parent, 'GeneralDetailScreen');
        this._sky = this._sprite('Sky', this._root);
        this._stage = this._sprite('Stage', this._root);
        this._clip = this._child('Clip', this._root);
        this._clip.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        this._figureShadow = this._sprite('FigureShadow', this._clip);
        this._figureShadow.color = new Color(6, 14, 40, 170);
        this._figure = this._sprite('Figure', this._clip);
        this._shadeArt = this._sprite('Shade', this._root);
        this._frame = this._sprite('Frame', this._root);
        this._front = this._child('Front', this._root).addComponent(Graphics);
        this._decor = this._child('Decor', this._root);
        this._skin = new DetailSkinArt((name) => services().resource.scope(name), this._skinImages(), () => this.node.isValid,
            () => { if (this.node.active) this.refresh(); }, (frames) => this._detachSkin(frames));
        this._skin.ensure();
        // 換場景時節點直接被銷毀，不會經過 close
        this.node.once(Node.EventType.NODE_DESTROYED, () => this._skin.release());
        for (let i = 0; i < RAIL_FACES + FLAGS_PER_PAGE; i++) this._faces.push(new GeneralRingAvatar(this._root, 80, `Face${i}`));
        for (let i = 0; i < CARDS_PER_PAGE; i++) this._icons.push(new SkillIcon(this._sprite(`Icon${i}`, this._root)));
        this._over = this._child('Over', this._root).addComponent(Graphics);
        this._pop = this._child('Popup', this._root);
        this._pop.addComponent(BlockInputEvents);
        this._popInk = this._child('Bg', this._pop).addComponent(Graphics);
        this._popFaces = ['Left', 'Right'].map((name) => new GeneralRingAvatar(this._pop, 152, name));
        this._pop.active = false;

        this._embedScroll = this._child('EmbedScroll', this._root);
        this._embedScroll.addComponent(ScrollView);
        this._embedView = this._child('EmbedView', this._embedScroll);
        this._embedView.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        this._embedContent = this._child('EmbedContent', this._embedView);
        this._embedContent.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
        const scroll = this._embedScroll.getComponent(ScrollView)!;
        scroll.content = this._embedContent;
        scroll.vertical = true;
        scroll.horizontal = false;
        this._embedScroll.active = false;
    }

    private _applyDwell(): void {
        this._dwell.setForeground(this._gameFg && this._panelShown);
    }

    /** 外層把本畫面藏起來（例如 onMore）時呼叫 false 暫停停留；露出時呼叫 true 續算。看不到就不算。 */
    public setDwellVisible(on: boolean): void {
        this._panelShown = on;
        this._applyDwell();
    }

    private _startDwell(): void {
        const id = this._context?.()?.general.id;
        if (id) this._dwell.start(id);
    }

    private _watchFocus(on: boolean): void {
        if (on) {
            game.on(Game.EVENT_HIDE, this._onHide);
            game.on(Game.EVENT_SHOW, this._onShow);
        } else {
            game.off(Game.EVENT_HIDE, this._onHide);
            game.off(Game.EVENT_SHOW, this._onShow);
        }
    }

    /** 現在停在哪一頁（裝備頁的呼叫端要先看這個，免得接到已經離開的頁） */
    public get page(): GeneralDetailPage {
        return this._page;
    }

    /** context 每次重畫都會再呼叫一次，拿到最新的武將；回 null 代表人不在了，畫面關掉 */
    public show(context: () => GeneralDetailContext | null, handlers: GeneralDetailHandlers, page: GeneralDetailPage = 'stats'): boolean {
        this._context = context;
        this._handlers = handlers;
        this._busy = false;
        this._skin.ensure(); // 上次關掉後還掉的，這裡補回來
        this._bringUp();
        this._go(page);
        if (!this.node.active) return false;
        this._fadeIn();
        this._watchFocus(true);
        this._startDwell();
        return true;
    }

    /** 重新讀資料並重畫；換人後也呼叫這個 */
    public refresh(): boolean {
        if (!this.node.active) return false;
        const context = this._context?.();
        if (!context) {
            this.close();
            return false;
        }
        this._render(context);
        this._dwell.start(context.general.id);
        return true;
    }

    public close(): void {
        if (!this.node.active) return;
        this._dwell.stop();
        this._watchFocus(false);
        this.detachEmbed();
        this._hideTallySlot();
        this._popup = null;
        // 畫面會留著重用：停在「更多」的暫停、虎符選卡、蓋在上面的關係頁都要收掉
        this._panelShown = true;
        this._spiritPick = null;
        this.node.getChildByName('GeneralRelation')?.destroy();
        for (const face of this._faces.concat(this._popFaces)) face.clear();
        for (const icon of this._icons) icon.clear();
        this._releaseFigure();
        this._context = null;
        this._handlers = null;
        this._embedScroll.active = false;
        this._hide();
        this._skin?.releaseLater();
        // 離開武將詳情：釋放本頁圖集借用（只 releaseByTag，不銷毀）
        releaseGeneralDetailAtlas(services().resource);
    }

    /**
     * 把舊的內容節點（裝備頁）接進分頁：寬度撐滿、太高就上下捲。
     * 只在裝備頁有效；離開分頁或關畫面時會自動還原。
     */
    public attachEmbed(node: Node): boolean {
        if (!node.isValid || this._page !== 'gear' || !this.node.active) return false;
        this.detachEmbed();
        const ui = node.getComponent(UITransform);
        const parent = node.parent;
        if (!ui || !parent) return false;
        this._embedded = {
            node, parent, index: node.getSiblingIndex(), scale: node.scale.clone(), position: node.position.clone(),
            anchor: { x: ui.anchorPoint.x, y: ui.anchorPoint.y },
        };
        ui.setAnchorPoint(0.5, 1);
        node.setParent(this._embedContent, false);
        node.active = true;
        // 直拿、橫拿都換寶藍琉璃格（12/25 橫拿寶頁補上）
        applyEquipCellLook(node);
        const L = this._layout;
        // 直拿的裝備內容在中間格子（lifePanel），和 _renderTall 同一個位置
        this._fitEmbed(L.portrait ? { ...L, panel: tallRects(L).lifePanel } : L);
        return true;
    }

    /** 還原接進來的舊節點到原來的父節點與順序 */
    public detachEmbed(): void {
        const home = this._embedded;
        if (!home) return;
        this._embedded = null;
        if (home.node.isValid && home.parent.isValid) {
            restoreEquipCellLook(home.node);
            home.node.setParent(home.parent, false);
            home.node.setSiblingIndex(home.index);
            home.node.setScale(home.scale);
            home.node.setPosition(home.position);
            home.node.getComponent(UITransform)?.setAnchorPoint(home.anchor.x, home.anchor.y);
        }
    }

    protected _onResize(): void {
        this.refresh();
    }

    private _go(page: GeneralDetailPage): void {
        const prev = this._page;
        this._page = page;
        this._popup = null;
        this._openBubble = '';
        this._pages.tactics = this._pages.ultimates = this._pages.life = this._pages.bonds = 0;
        if (prev === 'gear' && page !== 'gear') this.detachEmbed();
        // 換人或換頁：挑到一半的清單收掉
        this._tallyPanel?.closeOverlays();
        this.refresh();
        if (prev !== page) this._handlers?.onPageChange(page, prev);
    }

    private _open(popup: Popup | null): void {
        this._popup = popup;
        this.refresh();
    }

    /** 換人：清單從第一頁看起，小視窗收掉 */
    private _switchTo(change: () => void, page = this._page): void {
        change();
        this._go(page);
    }

    private async _awaken(generalId: string): Promise<void> {
        if (this._busy) return;
        this._busy = true;
        try {
            await this._handlers?.onAwaken(generalId);
        } finally {
            this._busy = false;
        }
        this.refresh();
    }

    private _render(ctx: GeneralDetailContext): void {
        // 子嗣沒有升星頁，換人換到子嗣時回能力頁
        const starUp = this._page === 'star' ? buildStarUp(ctx) : null;
        if (this._page === 'star' && !starUp) this._page = 'stats';
        const L = this._beginPage(generalDetailLayout);
        this._clearItems();
        this._front.clear();
        this._over.clear();
        this._ink = this._front;
        this._layer = this._root;
        for (const face of this._faces) face.node.active = false;
        for (const icon of this._icons) icon.sprite.node.active = false;
        this._embedScroll.active = this._page === 'gear';
        if (this._tallyHost) this._tallyHost.active = false;
        this._art(this._sky, 'bg', { x: -this._bleed, y: 0, w: L.w + this._bleed * 2, h: L.h });
        this._stage.node.active = this._shadeArt.node.active = this._frame.node.active = false;
        this._images.forEach((sprite) => { sprite.node.active = false; });
        const main = this._layer.getChildByName('Btn_main');
        if (main) main.active = false;
        this._tools.forEach((node) => { node.active = false; });

        const hero = L.portrait && this._page === 'stats';
        const tall = L.portrait && (this._page === 'skills' || this._page === 'life' || this._page === 'bonds' || this._page === 'gear' || this._page === 'story' || this._page === 'info');
        if (!tall) this._openBubble = '';
        if (!hero && !tall) {
            this._showFigure(ctx, { x: L.figure.x + L.figure.w / 2, y: L.figure.y, h: 1200 }, L.art);
            if (L.sheet) {
                this._panel(L.sheet, 0, K.panel);
                this._panel({ ...L.sheet, h: 4 }, 0, K.edge);
            }
        }

        const t = (id: GeneralDetailTextId, ...args: Array<string | number>): string => generalDetailText(ctx.lookup, id, ...args);
        const name = ctx.general.name;
        const head = buildHead(ctx);
        const inner = this._page === 'star' || this._page === 'stage';
        if (!hero && !tall) this._panel(inner ? L.tall : L.panel, 22, K.cardDeep, K.edge);

        if (hero) {
            this._renderHero(L, ctx, head, t);
        } else if (tall) {
            this._renderTall(L, ctx, head, t);
        } else if (starUp) {
            this._head(L, t('back_to', name), t('star_title'), starUp.sub, () => this._go('stats'));
            this._renderStarUp(L, starUp, t);
        } else if (this._page === 'stage') {
            const stage = buildStage(ctx);
            const fromStar = buildStarUp(ctx) !== null;
            this._head(L, t('back_to', fromStar ? t('star_title') : name), t('stage_title'), stage.sub, () => this._go(fromStar ? 'star' : 'stats'));
            this._renderStage(L, stage, ctx.general.id);
        } else {
            this._head(L, t('back_roster'), head.name, head.sub, () => this._handlers?.onBack());
            if (head.nthText) {
                this._panel(L.nth, 10, K.cardDeep, K.dim);
                this._text('nth', head.nthText, L.nth, 28, K.text, 'center', true);
            } else {
                this._hot('nth', null, noop);
            }
            this._button('prev', head.canCycle ? L.prev : null, { label: '‹', size: 52, kind: 'dark', press: () => this._switchTo(() => this._handlers?.onCycle(-1)) });
            this._button('next', head.canCycle ? L.next : null, { label: '›', size: 52, kind: 'dark', press: () => this._switchTo(() => this._handlers?.onCycle(1)) });
            this._renderTags(L, ctx, head.tags);
            WIDE_TABS.forEach((tab, i) => {
                const on = tab.page === this._page || (tab.page === 'skills' && this._page === 'life');
                this._pick(`tab${i}`, L.tabs[i], t(tab.id), on, () => this._go(tab.page));
            });
            this._button('more', L.more, { label: t('more'), size: 36, kind: 'dark', press: () => this._handlers?.onMore() });
            this._button('gift', L.main, { label: t('gift', name), size: 42, kind: 'gold', press: () => this._handlers?.onGift(ctx.general.id) });
            if (this._page === 'bonds') this._renderBonds(L, ctx, t);
            else if (this._page === 'story') this._renderStory(L, ctx, t);
            else if (this._page === 'gear') this._fitEmbed(L);
            else if (this._page === 'stats') this._renderStats(L, ctx, t);
            else if (this._page === 'info') this._renderInfo(L, ctx, t);
            else {
                skillSwitchRects(L).forEach((r, i) => {
                    const page = i === 0 ? 'skills' : 'life';
                    this._pick(`switch${i}`, r, t(i === 0 ? 'tactic' : 'life'), page === this._page, () => this._go(page));
                });
                if (this._page === 'skills') this._renderSkills(L, ctx, t);
                else this._renderLife(L, ctx, t);
            }
        }
        this._renderPopup(L, ctx, t);
        if (!this._popup && tall) this._renderBubble(L, ctx, t);
    }

    /** 直屏技能、生活技能、關係：立繪占滿，東西貼左右兩邊和下方 */
    private _renderTall(L: GeneralDetailLayout, ctx: GeneralDetailContext, head: ReturnType<typeof buildHead>, t: Text): void {
        const R = tallRects(L);
        this._showFigure(ctx, R.figure, { x: 0, y: 0, w: L.w, h: L.h });
        this._art(this._shadeArt, 'shade', R.shade);

        const b = R.banner;
        this._flag(b, K.cardDeep);
        const label = this._text('tallName', vertical(head.name), { x: b.x + 8, y: b.y + 18, w: b.w - 16, h: b.h - 66 }, 62, K.gold, 'center', true);
        label.enableWrapText = true;
        label.lineHeight = 68;
        this._brush(label);
        this._outline(label, 4);
        const title = buildHeroInfo(ctx).title;
        if (title) {
            this._panel(R.title, 10, K.cardDeep, K.edge);
            const tag = this._text('tallTitle', vertical(title), { x: R.title.x + 4, y: R.title.y + 6, w: R.title.w - 8, h: R.title.h - 12 }, 28, K.text, 'center', true);
            tag.enableWrapText = true;
            tag.lineHeight = 34;
        }
        this._round('tallBack', R.back, t('back'), () => this._handlers?.onBack(), 'ssr', 'ic_back');
        if (head.canCycle) {
            this._round('tallPrev', R.prev, '‹', () => this._switchTo(() => this._handlers?.onCycle(-1)), 'n');
            this._round('tallNext', R.next, '›', () => this._switchTo(() => this._handlers?.onCycle(1)), 'n');
            if (head.nthText) this._outline(this._text('tallNth', head.nthText, R.nth, 24, K.text, 'center', true), 3);
        }
        this._round('tallGift', R.gift, t('side_gift'), () => this._handlers?.onGift(ctx.general.id), 'ssr', 'ic_gift');
        this._round('tallMore', R.more, t('more'), () => this._handlers?.onMore(), 'n', 'ic_more');

        TABS.forEach((tab, i) => {
            const on = tab.page === this._page || (tab.page === 'skills' && this._page === 'life');
            const r = R.tabs[i];
            this._round(`tallTab${i}`, on ? { x: r.x - 5, y: r.y - 14, w: r.w + 10, h: r.h + 10 } : r, t(tab.id), () => this._go(tab.page), on ? 'ur' : 'n', TAB_ICON[i]);
        });

        if (this._page === 'bonds') this._renderTallBonds(L, ctx, t);
        else if (this._page === 'info') {
            this._panel(R.lifePanel, 22, K.cardDeep, K.edge);
            this._renderInfo({ ...L, panel: R.lifePanel }, ctx, t);
        }
        else if (this._page === 'skills') this._renderTallSkills(L, ctx, t);
        else if (this._page === 'story' || this._page === 'gear') {
            // 故事、裝備：和直屏技能、關係同一版型，內容放在中間的格子（lifePanel），底下圓鈕照舊
            this._panel(R.lifePanel, 22, K.cardDeep, K.edge);
            const body = { ...L, panel: R.lifePanel };
            if (this._page === 'gear') this._fitEmbed(body);
            else this._renderStory(body, ctx, t);
        } else {
            this._round('tallTactic', R.rail[0], t('tactic'), () => this._go('skills'), 'ssr', 'ic_skills');
            this._panel(R.lifePanel, 22, K.cardDeep, K.edge);
            this._renderLife({ ...L, panel: R.lifePanel }, ctx, t);
            this._text('lifeHead', t('life'), { x: R.lifePanel.x + 28, y: R.lifePanel.y + 30, w: R.lifePanel.w - 56, h: 60 }, 42, K.gold, 'center', true);
        }
    }

    private _renderTallSkills(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: Text): void {
        const R = tallRects(L);
        const view = buildSkills(ctx);
        const toggle = (key: string) => (): void => {
            this._openBubble = this._openBubble === key ? '' : key;
            this.refresh();
        };
        const rail = pageOf(view.tactics, this._pages.tactics, RAIL_PER_PAGE);
        rail.items.forEach((move, i) => {
            const at = rail.page * RAIL_PER_PAGE + i;
            this._round(`tactic${i}`, R.rail[i], '', toggle(`t${at}`), this._openBubble === `t${at}` ? 'ur' : 'ssr', 'ic_skills');
            this._capsule(R.caps[i]);
            this._text(`tacticName${i}`, move.name, this._inset(R.caps[i], 10), 28, K.text, 'center', true);
            this._hot(`tacticCap${i}`, R.caps[i], toggle(`t${at}`));
        });
        const last = R.caps[RAIL_PER_PAGE - 1];
        this._pager('tactics', { x: L.w - 232, y: last.y + last.h + 6, w: 220, h: 84 }, rail.page, rail.pages, t);
        if (view.tactics.length === 0) {
            this._capsule(R.caps[0]);
            this._paragraph('tacticNone', t('tactic_none'), this._inset(R.caps[0], 6), 26, K.text, 'center');
        }
        this._round('tallStage', R.stage, t('stage_title'), () => this._go('stage'), 'ssr', 'ic_rank');
        this._round('tallLife', R.life, t('life'), () => this._go('life'), 'ssr');

        // 奧義卷軸：兩端軸桿＋紙面
        const s = R.scroll;
        this._panel(s, 10, K.panel, K.edge);
        this._panel({ x: s.x - 10, y: s.y - 14, w: 24, h: s.h + 28 }, 12, K.dim, K.edge);
        this._panel({ x: s.x + s.w - 14, y: s.y - 14, w: 24, h: s.h + 28 }, 12, K.dim, K.edge);
        this._panel(R.scrollHead, 10, K.cardDeep, K.edge);
        this._text('artHead', t('ultimate'), R.scrollHead, 34, K.gold, 'center', true);
        const arts = pageOf<ArtView>(view.arts, this._pages.ultimates, ARTS_PER_PAGE);
        // 不滿五招時置中
        const shift = (ARTS_PER_PAGE - arts.items.length) * (R.arts[1].x - R.arts[0].x) / 2;
        arts.items.forEach((art, i) => {
            const at = arts.page * ARTS_PER_PAGE + i;
            const seal = { ...R.arts[i], x: R.arts[i].x + shift };
            const nameAt = { ...R.artNames[i], x: R.artNames[i].x + shift };
            const mark = art.locked ? t('locked') : Array.from(art.name)[0] ?? '';
            this._round(`art${i}`, seal, mark, toggle(`a${at}`), art.locked ? 'n' : 'ssr');
            this._paragraph(`artName${i}`, art.name, nameAt, 26, art.locked ? K.sub : K.text, 'center');
        });
        if (view.arts.length === 0) this._paragraph('artNone', t('ultimate_none'), this._inset(s, 30), 30, K.sub, 'center');
        this._pager('ultimates', R.artPager, arts.page, arts.pages, t);
    }

    private _renderTallBonds(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: Text): void {
        const R = tallRects(L);
        const view = buildBonds(ctx);
        const hearts = (n: number): string => '♥'.repeat(n) + '♡'.repeat(5 - n);
        const open = (row: BondRow) => (): void => this._open({ kind: 'bond', row });
        view.rows.slice(0, RAIL_FACES).forEach((row, i) => {
            const face = R.faces[i];
            const cap = R.faceCaps[i];
            this._imagePath(`ring${i}`, SKIN.badges.SSR, { x: face.x - 8, y: face.y - 8, w: face.w + 16, h: face.h + 16 });
            this._face(this._faces[i], row.id, face);
            this._capsule(cap);
            this._text(`railName${i}`, row.name, { x: cap.x + 8, y: cap.y + 2, w: cap.w - 16, h: row.hearts === null ? cap.h - 4 : cap.h * 0.54 }, 28, K.text, 'center', true);
            if (row.hearts !== null) this._text(`railHeart${i}`, hearts(row.hearts), { x: cap.x + 8, y: cap.y + cap.h * 0.54, w: cap.w - 16, h: cap.h * 0.42 }, 24, '#ff9bb0', 'center', true);
            const badge = { x: face.x + face.w - 40, y: face.y - 14, w: 76, h: 44 };
            this._plate(this._over, badge, K.seal, K.edge);
            this._text(`railRel${i}`, row.relation, this._inset(badge, 4), 26, K.text, 'center', true);
            this._hot(`rail${i}`, { x: cap.x, y: face.y, w: cap.w, h: cap.y + cap.h - face.y }, open(row));
        });

        const rest = pageOf(view.rows.slice(RAIL_FACES), this._pages.bonds, FLAGS_PER_PAGE);
        rest.items.forEach((row, i) => {
            const f = R.flags[i];
            const k = RAIL_FACES + i;
            this._flag(f, K.card);
            const size = f.w - 40;
            this._face(this._faces[k], row.id, { x: f.x + 20, y: f.y + 20, w: size, h: size });
            const y = f.y + size + 28;
            this._text(`flagName${i}`, row.name, { x: f.x + 8, y, w: f.w - 16, h: 42 }, 32, K.text, 'center', true);
            if (row.hearts !== null) this._text(`flagHeart${i}`, hearts(row.hearts), { x: f.x + 8, y: y + 42, w: f.w - 16, h: 32 }, 24, '#ff9bb0', 'center', true);
            const badge = { x: f.x + 26, y: y + 80, w: f.w - 52, h: 44 };
            this._panel(badge, 8, K.seal, K.edge);
            this._text(`flagRel${i}`, row.relation, this._inset(badge, 6), 28, K.text, 'center', true);
            this._hot(`flag${i}`, f, open(row));
        });
        this._pager('bonds', R.flagPager, rest.page, rest.pages, t);
        if (view.rows.length === 0) {
            const box = { x: R.flags[0].x, y: R.flags[0].y, w: R.flags[2].x + R.flags[2].w - R.flags[0].x, h: R.flags[0].h };
            this._panel(box, 18, K.panel, K.edge);
            this._text('tallNone', t('bonds_none'), { x: box.x + 24, y: box.y + 40, w: box.w - 48, h: 60 }, 36, K.gold, 'center', true);
            this._paragraph('tallNoneSub', t('bonds_none_sub'), { x: box.x + 30, y: box.y + 120, w: box.w - 60, h: box.h - 210 }, 28, K.sub, 'center');
            if (this._handlers?.onGoLife) {
                this._button('tallGoLife', { x: box.x + 30, y: box.y + box.h - 84, w: box.w - 60, h: 64 }, { label: t('bonds_go_life'), size: 30, kind: 'gold', press: () => this._handlers?.onGoLife?.() });
            }
        }

        this._round('tallAll', R.all, t('bonds_all_round'), () => this._handlers?.onOpenRelations?.(), 'ssr');
        const you = R.you;
        this._panel(you, 18, K.cardDeep, K.edge);
        this._text('youHead', t('bond_you'), { x: you.x + 10, y: you.y + 8, w: you.w - 20, h: 36 }, 28, K.gold, 'center', true);
        this._text('youStage', view.stage, { x: you.x + 10, y: you.y + 46, w: you.w - 20, h: 36 }, 28, K.text, 'center', true);
        this._text('youValue', view.valueText, { x: you.x + 10, y: you.y + 82, w: you.w - 20, h: 34 }, 26, K.sub, 'center');
        this._bar({ x: you.x + 14, y: you.y + you.h - 34, w: you.w - 28, h: 20 }, view.ratio);
        this._hot('youCard', view.hint ? you : null, () => {
            this._openBubble = this._openBubble === 'you' ? '' : 'you';
            this.refresh();
        });
    }

    /** 點了才出現的小卡；不壓暗畫面，點卡片本身收掉 */
    private _renderBubble(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: Text): void {
        const key = this._openBubble;
        if (!key) return;
        const R = tallRects(L);
        const at = Number(key.slice(1));
        let name = '';
        let body = '';
        let card: PickerRect = { x: L.w / 2 - 280, y: R.scroll.y - 270, w: 560, h: 220 };
        let point = 0;
        if (key === 'you') {
            const view = buildBonds(ctx);
            name = t('with_you');
            body = view.hint;
        } else {
            const view = buildSkills(ctx);
            if (key[0] === 't') {
                const move = view.tactics[at];
                if (!move) return;
                name = move.name;
                body = move.full;
                const seal = R.rail[at % RAIL_PER_PAGE];
                card = { x: seal.x - 420, y: seal.y - 20, w: 400, h: 230 };
                point = seal.y + seal.h / 2;
            } else {
                const art = view.arts[at];
                if (!art) return;
                name = art.name;
                body = art.locked ? t('art_locked') : art.full;
            }
        }
        this._pop.active = true;
        this._place(this._pop, { x: 0, y: 0, w: L.w, h: L.h });
        // 大小歸零：外層不擋點擊，只有卡片自己能點
        this._pop.getComponent(UITransform)!.setContentSize(0, 0);
        this._pop.setSiblingIndex(this._root.children.length - 1);
        this._popFaces.forEach((face) => { face.node.active = false; });
        this._layer = this._pop;
        this._ink = this._popInk;
        this._popInk.clear();
        this._panel(card, 20, K.cardDeep, K.edge);
        if (point) this._panel({ x: card.x + card.w - 2, y: point - 8, w: 22, h: 16 }, 4, K.edge);
        this._text('bubName', name, { x: card.x + 20, y: card.y + 12, w: card.w - 40, h: 48 }, 36, K.gold, 'center', true);
        this._paragraph('bubBody', body, { x: card.x + 24, y: card.y + 66, w: card.w - 48, h: card.h - 80 }, 28, K.text, 'center');
        this._hot('bubble', card, () => {
            this._openBubble = '';
            this.refresh();
        });
        this._layer = this._root;
        this._ink = this._front;
    }

    /** 圓章鈕：稀有度圓章當底，上面放圖示和小字 */
    private _round(name: string, r: PickerRect, caption: string, press: () => void, tone: 'ur' | 'ssr' | 'n', art = ''): void {
        this._imagePath(`${name}Seal`, SKIN.badges[tone === 'ur' ? 'UR' : tone === 'ssr' ? 'SSR' : 'base'], r);
        const side = Math.min(r.w, r.h);
        if (art) {
            const size = side * (caption ? 0.42 : 0.56);
            this._image(`${name}Art`, art, { x: r.x + (r.w - size) / 2, y: r.y + (caption ? r.h * 0.16 : (r.h - size) / 2), w: size, h: size });
            this._decorSprite(`${name}Art`).color = hex(K.ink);
        }
        const h = art ? r.h * 0.26 : r.h * 0.6;
        const box = { x: r.x + r.w * 0.12, y: art ? r.y + r.h * 0.58 : r.y + (r.h - h) / 2, w: r.w * 0.76, h };
        this._text(`${name}Text`, caption, box, art ? 26 : caption.length > 1 ? 30 : 56, K.ink, 'center', true);
        this._hot(name, r, press);
    }

    /** 燕尾旗：上端橫桿、下緣開叉 */
    private _flag(r: PickerRect, fill: string): void {
        const g = this._ink;
        const x = r.x - this._layout.w / 2;
        const top = this._layout.h / 2 - r.y;
        const low = top - r.h;
        g.fillColor = hex(fill);
        g.strokeColor = hex(K.edge);
        g.lineWidth = 3;
        g.moveTo(x, top);
        g.lineTo(x + r.w, top);
        g.lineTo(x + r.w, low);
        g.lineTo(x + r.w / 2, low + 34);
        g.lineTo(x, low);
        g.close();
        g.fill();
        g.stroke();
        this._panel({ x: r.x - 8, y: r.y - 10, w: r.w + 16, h: 18 }, 9, K.dim, K.edge);
    }

    private _capsule(r: PickerRect): void {
        this._panel(r, 18, K.cardDeep, K.edge);
    }

    private _inset(r: PickerRect, d: number): PickerRect {
        return { x: r.x + d, y: r.y, w: r.w - d * 2, h: r.h };
    }

    private _plate(g: Graphics, r: PickerRect, fill: string, stroke: string): void {
        const ink = this._ink;
        this._ink = g;
        this._panel(r, 8, fill, stroke);
        this._ink = ink;
    }

    private _head(L: GeneralDetailLayout, back: string, title: string, sub: string, press: () => void): void {
        this._button('back', L.back, { label: back, size: 32, kind: 'dark', press });
        this._outline(this._text('title', title, L.title, 46, K.gold, 'left', true), 4);
        this._text('sub', sub, L.sub, 30, K.sub, 'left');
    }

    /** 頭部的稀有度、將階小牌；將階能升星時點了去升星頁 */
    private _renderTags(L: GeneralDetailLayout, ctx: GeneralDetailContext, tags: [string, string]): void {
        const canStar = buildStarUp(ctx) !== null;
        this._tag('tagRarity', L.tags[0], tags[0], null);
        this._tag('tagRank', L.tags[1], canStar ? `${tags[1]} ›` : tags[1], canStar ? () => this._go('star') : null);
        this._loyaltyTag(L.loyaltyTag, ctx, 32);
    }

    /** 忠誠偏低的小籤，點了看身分頁；忠誠正常就不出現 */
    private _loyaltyTag(r: PickerRect, ctx: GeneralDetailContext, size: number): void {
        const tag = loyaltyTagOf(ctx.loyalty, infoTextOf(ctx.lookup));
        if (tag) {
            this._panel(r, Math.min(16, r.h / 2), K.cardDeep, tag.tint);
            const text = this._text('loyalTag', tag.text, { x: r.x + 6, y: r.y, w: r.w - 12, h: r.h }, size, tag.tint, 'center', true);
            this._sized(text, size);
        }
        // 牌子矮，點擊區上下補到 44 css 以上
        const pad = Math.max(0, (105 - r.h) / 2);
        this._hot('loyalTag', tag ? { ...r, y: r.y - pad, h: r.h + pad * 2 } : null, () => { this._infoSub = 'id'; this._go('info'); });
    }

    private _tag(name: string, r: PickerRect, text: string, press: (() => void) | null): void {
        this._panel(r, 16, K.cardDeep, press ? K.gold : K.dim);
        this._text(name, text, { x: r.x + 8, y: r.y, w: r.w - 16, h: r.h }, 32, K.text, 'center', true);
        // 小牌只有 50 高，點擊區往下補到 44px 以上
        this._hot(name, press ? { ...r, h: Math.max(r.h, 84) } : null, press ?? noop);
    }

    /** 能力頁（大畫面）：照定稿排。打光都是貼圖，位置在 heroRects */
    private _renderHero(L: GeneralDetailLayout, ctx: GeneralDetailContext, head: ReturnType<typeof buildHead>, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        const view = buildStats(ctx);
        const R = heroRects(L, view.capNote !== '');
        const u = HERO_UNIT;
        const info = buildHeroInfo(ctx);
        const star = starSummary(ctx);
        const canStar = star !== null;
        const toStar = (): void => this._go('star');

        this._art(this._stage, 'stage', R.stage);
        this._showFigure(ctx, { x: R.art.x + R.art.w / 2, y: R.art.y, h: R.art.h }, R.clip);
        this._art(this._shadeArt, 'shade', R.shade);
        this._skinSprite(this._frame, SKIN.frame, R.frame, u / 2);
        R.sparks.forEach((r, i) => this._image(`spark${i}`, 'spark', r));

        if (star) {
            this._image('tally', 'tally', R.tally);
            this._brush(this._text('hTally', t('tally_mark'), R.tally, 46, '#ffe9d0', 'center', true));
            this._outline(this._text('cards', star.cardsText, R.cards, 40, K.number, 'left', true), 4);
            this._imageBar('cardsBar', R.cardsBar, star.ratio, SKIN.cardsTint);
        }
        this._hot('cardsHot', star ? { x: R.tally.x, y: R.tally.y, w: R.cards.x + R.cards.w - R.tally.x, h: R.tally.h } : null, toStar);
        this._tool('hBack', R.back, 'ic_back', () => this._handlers?.onBack());

        // 沒有真的稱號就不放金牌：將階下面已經寫了，不重複
        if (info.title) {
            this._skinSprite(this._decorSprite('plate'), SKIN.gold.n, R.plate);
            this._brush(this._text('hPlate', info.title, R.plateText, 34, K.ink, 'center', true));
        }

        R.stars.forEach((r, i) => { if (star) this._image(`star${i}`, i < star.stars ? 'star_on' : 'star_off', r); });
        this._outline(this._text('hRank', canStar ? `${head.tags[1]} ›` : head.tags[1], R.rank, 24, K.text, 'left', true), 3);
        this._hot('hRank', canStar ? { ...R.rank, y: R.rarity.y, h: 84 } : null, toStar);
        const name = this._text('hName', head.name, R.name, 116, K.number, 'left', true);
        this._brush(name);
        name.spacingX = 10;
        this._outline(name, 8);
        this._loyaltyTag(R.loyaltyTag, ctx, 28);
        this._outline(this._text('hLine', info.line, R.line, 27, K.number, 'left', true), 4);
        info.aptitudes.forEach((apt, i) => {
            const r = R.aptitudes[i];
            this._diamond(`apt${i}`, apt.troop, { x: r.x, y: r.y, w: r.h, h: r.h });
            this._outline(this._text(`aptG${i}`, apt.grade, { x: r.x + r.h, y: r.y, w: r.w - r.h, h: r.h }, 28, K.number, 'left', true), 3);
        });

        const power = buildPower(ctx.general);
        if (power) {
            this._outline(this._text('powerLabel', t('power'), R.powerLabel, 24, K.gold, 'right', true), 3);
            const value = this._text('power', power.value, R.power, 72, K.number, 'right', true);
            value.fontFamily = SKIN.font.number;
            this._outline(value, 6);
        }
        // 點戰力看一句怎麼算的
        this._hot('power', power ? { x: R.power.x, y: R.powerLabel.y, w: R.power.w, h: R.power.y + R.power.h - R.powerLabel.y } : null, () => this._open({ kind: 'power' }));
        if (power?.grade) {
            this._outline(this._text('hRarity', head.tags[0], R.rarity, 24, K.gold, 'left', true), 3);
            this._imagePath('gem', SKIN.badges[power.grade] ?? SKIN.badges.base, R.grade);
            this._text('grade', power.grade, R.grade, 50, K.ink, 'center', true);
        } else {
            // 沒結業就沒有評級章：同一個位置放稀有度徽章
            this._imagePath('gem', SKIN.badges[info.rarity] ?? SKIN.badges.base, R.grade);
            this._text('rarityBadge', info.rarity, R.grade, 40, K.ink, 'center', true);
        }

        const gift = (): void => this._handlers?.onGift(ctx.general.id);
        const side: Array<[string, string, () => void]> = [
            ['info', 'ic_rank', () => { this._infoSub = 'id'; this._go('info'); }],
            ['skills', 'ic_skills', () => this._go('skills')],
            ['bonds', 'ic_bonds', () => this._go('bonds')],
            ['story', 'ic_story', () => this._go('story')],
        ];
        // 子嗣沒有升星，主鈕給送禮，右側就不重複放
        if (canStar) side.push(['giftSide', 'ic_gift', gift]);
        side.push(['hMore', 'ic_more', () => this._handlers?.onMore()]);
        side.forEach(([key, icon, press], i) => this._tool(key, R.side[i], icon, press, t(SIDE_LABEL[key])));
        this._button('prev', head.canCycle ? R.prev : null, { label: '‹', size: 52, kind: 'dark', press: () => this._switchTo(() => this._handlers?.onCycle(-1)) });
        this._button('next', head.canCycle ? R.next : null, { label: '›', size: 52, kind: 'dark', press: () => this._switchTo(() => this._handlers?.onCycle(1)) });

        const shorts = SKIN.stats.map((_, i) => t(`stat_short_${STAT_ICONS[i].id}` as GeneralDetailTextId));
        const texts = heroStatTexts(R.stats, shorts, view.stats.map((row) => row.value));
        SKIN.stats.forEach((skin, i) => {
            const r = R.stats[i];
            const row = view.stats[i];
            const short = shorts[i];
            const { inline, label: labelAt, value: valueAt } = texts[i];
            const size = (inline ? 36 : 29) * u;
            this._imagePath(`object${i}`, skin.icon, { x: r.x + (r.w - size) / 2, y: r.y - (inline ? u : 3 * u), w: size, h: size });
            // 和橫拿能力頁分開取名：描邊、置中不會在轉向後留在那邊
            const label = this._text(`heroL${i}`, short, labelAt, inline ? 32 : 30, K.number, 'center', true);
            this._outline(label, 5);
            const value = this._text(`heroV${i}`, row.value, valueAt, 48, K.number, 'center', true);
            value.fontFamily = SKIN.font.number;
            this._outline(value, 5);
            const amount = parseFloat(row.value); // 可能帶 *
            this._imageBar(`statBar${i}`, { x: r.x + r.w * 0.12, y: r.y + 71 * u, w: r.w * 0.76, h: 7 * u }, Number.isFinite(amount) ? amount / 100 : 0, skin.fill);
            // 天生值、實力值、用途收在點開的小卡裡
            this._hot(`stat${i}`, r, () => this._open({ kind: 'stat', index: i }));
        });

        // 28 設計單位＝手機 412 寬約 15px
        if (view.capNote) this._outline(this._text('heroCapNote', view.capNote, R.capNote, 28, K.number, 'center', true), 4);

        this._tool('gear', R.gear, 'ic_gear', () => this._go('gear'));
        this._tool('stage', R.star, 'ic_rank', () => this._go('stage'));
        this._skinSprite(this._decorSprite('mainGlow'), SKIN.mainGlow, { x: R.main.x - 14, y: R.main.y - 10, w: R.main.w + 28, h: R.main.h + 26 });
        this._renderMain(R.main, canStar ? 'star_title' : 'gift', canStar ? [] : [head.name], canStar ? toStar : gift);
    }

    /** 兵種菱形：同一張金鈦方鈕貼圖轉 45 度當底，上面疊深褐兵種記號 */
    private _diamond(key: string, troop: string, r: PickerRect): void {
        const side = r.w * 0.66;
        const base = this._decorSprite(`${key}D`);
        this._skinSprite(base, SKIN.seal.n, { x: r.x + (r.w - side) / 2, y: r.y + (r.h - side) / 2, w: side, h: side });
        base.node.angle = 45;
        this._image(key, `gl_${troop}`, r);
        this._decorSprite(key).color = hex(K.ink);
    }

    /** 主鈕用直屏組共用的 PremiumButton；貼圖與字色在 ui-spec/skins/premium-kit-default.json */
    private _renderMain(r: PickerRect, id: GeneralDetailTextId, args: string[], press: () => void): void {
        const node = premiumChild(this._layer, 'Btn_main');
        node.active = true;
        this._place(node, r);
        PremiumButton.attach(node, { kind: 'primary', text: { key: `ui.general.ux.${id}`, zhTW: GENERAL_DETAIL_TEXT[id], args }, width: r.w, height: r.h, onClick: press });
    }

    private _skinImages(): DetailSkinImage[] {
        const sliced = [SKIN.frame, SKIN.gold.n, SKIN.gold.d, SKIN.jade.n, SKIN.jade.d, SKIN.seal.n, SKIN.seal.d,
            SKIN.barTrack, SKIN.barFill, SKIN.mainGlow];
        const whole = [
            ...[...SKIN.stats, SKIN.luck].map((stat) => stat.icon),
            ...SKIN.art.map((art) => art.path),
            ...Array.from(new Set(Object.values(SKIN.badges))),
        ];
        return [...sliced, ...whole.map((path) => ({ path }))];
    }

    private _detachSkin(frames: ReadonlySet<SpriteFrame>): void {
        if (!this.node.isValid) return;
        for (const sprite of this.node.getComponentsInChildren(Sprite)) {
            if (sprite.spriteFrame && frames.has(sprite.spriteFrame)) sprite.spriteFrame = null;
        }
    }

    private _pathOf(art: string): string {
        return SKIN.art.find((item) => item.name === art)?.path ?? '';
    }

    /** 整張貼到指定的 Sprite；還沒載到就先不顯示 */
    private _art(sprite: Sprite, art: string, r: PickerRect, path = this._pathOf(art)): void {
        const frame = this._skin.get(path);
        sprite.node.active = !!frame;
        if (!frame) return;
        sprite.spriteFrame = frame;
        this._place(sprite.node, r);
    }

    private _decorSprite(key: string): Sprite {
        let sprite = this._images.get(key);
        if (!sprite) {
            sprite = this._sprite(key, this._decor);
            this._images.set(key, sprite);
        }
        return sprite;
    }

    private _image(key: string, art: string, r: PickerRect): void {
        this._decorSprite(key).color = Color.WHITE;
        this._art(this._decorSprite(key), art, r);
    }

    private _imagePath(key: string, path: string, r: PickerRect): void {
        this._art(this._decorSprite(key), '', r, path);
    }

    /** 鑄金槽加填色 */
    private _imageBar(key: string, r: PickerRect, ratio: number, tint: string): void {
        this._skinSprite(this._decorSprite(`${key}T`), SKIN.barTrack, r);
        const w = r.w * Math.max(0, Math.min(1, ratio));
        const bar = this._decorSprite(`${key}F`);
        bar.color = hex(tint);
        if (w >= r.h) this._skinSprite(bar, SKIN.barFill, { x: r.x, y: r.y + r.h * 0.08, w, h: r.h * 0.84 });
    }

    /** 把一張皮貼到格子上：依高度等比縮放，兩端的造型不變形，中段拉長。貼圖還沒到回 false */
    private _skinSprite(sprite: Sprite, image: SkinImage, r: PickerRect, scale = r.h / image.height): boolean {
        const frame = this._skin.get(image.path);
        sprite.node.active = !!frame;
        if (!frame) return false;
        sprite.spriteFrame = frame;
        sprite.type = image.left > 0 ? Sprite.Type.SLICED : Sprite.Type.SIMPLE;
        this._place(sprite.node, r);
        sprite.node.getComponent(UITransform)!.setContentSize(new Size(r.w / scale, r.h / scale));
        sprite.node.setScale(scale, scale, 1);
        return true;
    }

    protected _button(name: string, r: PickerRect | null, view: Parameters<MissionScreenBase<GeneralDetailLayout>['_button']>[2]): void {
        super._button(name, r, view);
        const node = this._layer.getChildByName(`Btn_${name}`);
        if (!node || !r) return;
        let skin = node.getChildByName('Skin')?.getComponent(Sprite) ?? null;
        if (!skin) {
            skin = this._sprite('Skin', node);
            skin.node.setSiblingIndex(1);
        }
        const state = view.kind === 'off' ? 'd' : 'n';
        const square = r.w < r.h * 1.4;
        const set = square ? SKIN.seal : view.kind === 'gold' ? SKIN.gold : SKIN.jade;
        const image = set[state];
        if (this._skinSprite(skin, image, r)) {
            node.getChildByName('Bg')!.getComponent(Graphics)!.clear();
        }
        skin.node.setPosition(0, 0, 0);
        const label = node.getChildByName('Label')!.getComponent(Label)!;
        // 金色底（主鈕與方鈕）用深褐字，不描邊
        const onGold = view.kind === 'gold' || square;
        label.color = hex(onGold ? K.ink : K.text);
        if (onGold) label.enableOutline = false;
        else this._outline(label, 3);
    }

    /** 方鈕用直屏組共用的 PremiumButton（kind 'square'），上面疊深褐圖示和小字 */
    private _tool(name: string, r: PickerRect, art: string, press: () => void, caption = ''): void {
        const node = premiumChild(this._layer, `Btn_${name}`);
        node.active = true;
        this._tools.add(node);
        // 元件的底板和字是非同步建立的，先占好順序，圖示才不會被蓋住
        premiumSprite(node, 'Plate');
        premiumLabel(node, 'Caption');
        this._place(node, r);
        // 元件用的畫面縮放估得偏小，會把方鈕撐大到互相貼住；照它撐出的邊長排內容，再整顆縮回版面尺寸（觸控仍 ≥44px）
        const side = Math.max(r.h, 44 / currentScreenCssScale());
        node.setScale(r.h / side, r.h / side, 1);
        PremiumButton.attach(node, { kind: 'square', width: r.w, height: r.h, onClick: press });
        let icon = node.getChildByName('Art')?.getComponent(Sprite) ?? null;
        if (!icon) icon = this._sprite('Art', node);
        const frame = this._skin.get(this._pathOf(art));
        icon.node.active = !!frame;
        icon.spriteFrame = frame ?? null;
        icon.color = hex(K.ink);
        // 圖示放大；字在圖示下方，兩者不疊
        const size = side * (caption ? 0.56 : 0.7);
        icon.node.getComponent(UITransform)!.setContentSize(size, size);
        icon.node.setPosition(0, caption ? side * 0.15 : 0, 0);
        let label = node.getChildByName('Title')?.getComponent(Label) ?? null;
        if (!label) {
            label = this._label('Title', node, 22, K.ink, 'center', true);
            label.overflow = Label.Overflow.SHRINK;
        }
        label.string = caption;
        // 字至少 12 CSS px（設計字級 22 起算，不夠就放大）；字往下挪，免得和圖示疊
        label.fontSize = Math.round(readableFontSize(22, currentScreenCssScale(), 12) * side / r.h);
        label.node.getComponent(UITransform)!.setContentSize(side * 0.86, side * 0.3);
        label.node.setPosition(0, -side * 0.31, 0);
    }

    private _brush(label: Label): void {
        label.fontFamily = SKIN.font.brush;
    }

    private _outline(label: Label, width: number): void {
        label.enableOutline = true;
        label.outlineColor = hex(K.outline);
        label.outlineWidth = width;
    }

    /** 故事：聽說、六格小故事（沒開的寫還沒解鎖）、生平（點開看全文） */
    /** 資料頁：上排四個子分頁，中間內容，底下「舊版頁」鈕（呼叫原本的 onMore）。內容格由呼叫端給 L.panel */
    private _renderInfo(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: Text): void {
        const R = infoRects(L);
        INFO_SUBS.forEach((sub, i) => {
            this._pick(`infoSub${i}`, R.subs[i], t(sub.id), this._infoSub === sub.key, () => {
                this._infoSub = sub.key;
                this.refresh();
            });
        });
        const body = R.body;
        if (!L.portrait) {
            this._renderWideInfo(body, ctx, t);
            this._button('infoOld', null, { label: '', size: 36, kind: 'dark', press: noop });
            return;
        }
        if (this._infoSub === 'id') {
            const rows = buildIdentityRows(ctx.general, t, ctx.loyalty);
            const each = body.h / rows.length;
            rows.forEach((row, i) => this._identityFact(i, row, { x: body.x, y: body.y + i * each, w: body.w, h: each - 6 }));
        } else if (this._infoSub === 'apt') {
            this._renderAptitude(body, ctx, t);
        } else if (this._infoSub === 'career') {
            this._renderCareer(body, ctx, t);
        } else {
            this._renderLineage(body, ctx, t);
        }
        this._button('infoOld', R.old, { label: t('more'), size: 36, kind: 'dark', press: () => this._handlers?.onMore() });
    }

    private _identityFact(i: number, row: InfoRow, r: PickerRect, labelSize = 32, valueSize = 32): void {
        this._fact(`id${i}`, row, r, labelSize, valueSize).color = hex(row.tint ?? K.text);
    }

    private _boardButton(r: PickerRect, t: Text): void {
        const open = this._handlers?.onLeaderboard;
        this._button('board', open ? r : null, { label: t('career_board'), size: 36, kind: 'dark', press: () => open?.() });
    }

    /** 橫屏資料頁：同樣四份內容改成兩欄或三欄，一頁看完不用捲 */
    private _renderWideInfo(body: PickerRect, ctx: GeneralDetailContext, t: Text): void {
        const W = WIDE_INFO;
        const col = (body.w - W.gap) / 2;
        const right = body.x + col + W.gap;
        const list = (name: string, rows: readonly KeyValue[], x: number, y: number, h: number, split = 0.42): void => {
            const each = h / Math.max(1, rows.length);
            rows.forEach((row, i) => this._fact(`${name}${i}`, row, { x, y: y + i * each, w: col, h: each - 8 }, W.label, W.value, split));
        };
        if (this._infoSub === 'id') {
            const rows = buildIdentityRows(ctx.general, t, ctx.loyalty);
            const each = body.h / Math.max(1, Math.ceil(rows.length / 2));
            rows.forEach((row, i) => this._identityFact(i, row, { x: i % 2 ? right : body.x, y: body.y + Math.floor(i / 2) * each, w: col, h: each - 10 }, W.label, 40));
        } else if (this._infoSub === 'apt') {
            const view = buildAptitudeInfoView(ctx.general, t);
            const blocks: Array<[string, string, InfoRow[]]> = [['troop', t('apt_head_troop'), view.troops], ['terrain', t('apt_head_terrain'), view.terrain], ['weather', t('apt_head_weather'), view.weather]];
            const cw = (body.w - 72) / 3;
            blocks.forEach(([name, title, rows], c) => {
                const x = body.x + c * (cw + 36);
                this._text(`${name}Head`, title, { x, y: body.y - 4, w: cw, h: W.headH }, 36, K.gold, 'left', true);
                rows.forEach((row, i) => this._fact(`${name}${i}`, row, { x, y: body.y + W.headH + i * W.aptStep, w: cw, h: W.aptStep - 2 }, W.small, W.value, 0.6));
            });
            const line = { x: body.x, y: body.y + body.h - W.preferH, w: body.w, h: W.preferH };
            this._panel(line, 12, K.card, K.dim);
            this._text('prefer0L', `${view.preferred.label}　${view.preferred.value}`, { ...line, x: line.x + 20, w: line.w / 2 - 30 }, W.small, K.text, 'left', true);
            this._text('prefer1L', `${view.preferredBonus.label}　${view.preferredBonus.value}`, { ...line, x: line.x + line.w / 2 + 10, w: line.w / 2 - 30 }, W.small, K.gold, 'right', true);
        } else if (this._infoSub === 'career') {
            const view = buildCareerView((ctx.general as { battleRecord?: BattleRecordLike }).battleRecord, t, ctx.currentSeasonId);
            this._text('careerRate', view.winRateText, { x: body.x, y: body.y - 4, w: col, h: 64 }, 52, K.gold, 'left', true);
            this._bar({ x: body.x, y: body.y + 66, w: col, h: 26 }, view.winRate / 100);
            this._text('careerLine', view.careerLine, { x: body.x, y: body.y + 100, w: col, h: 50 }, 36, K.text, 'left', true);
            const tail = [{ label: t('career_season'), value: view.seasonLine }, { label: t('career_milestones'), value: view.milestonesLine }, { label: t('career_retire'), value: view.retireLine }];
            const board = { x: body.x, y: body.y + body.h - W.buttonH, w: col, h: W.buttonH };
            list('careerTail', tail, body.x, body.y + 160, board.y - 10 - (body.y + 160), 0.34);
            this._boardButton(board, t);
            list('career', view.stats, right, body.y, body.h);
        } else {
            this._renderWideLineage(body, ctx, t);
        }
    }

    private _renderWideLineage(body: PickerRect, ctx: GeneralDetailContext, t: Text): void {
        const W = WIDE_INFO;
        if (this._spiritPick && this._spiritPick.generalId === ctx.general.id) {
            this._wideSpiritPicker(body, t);
            return;
        }
        const view = buildLineageInfoView(ctx.general, t);
        const R = wideLineageRects(body, view.facts.length, view.genes.length);
        view.facts.forEach((row, i) => {
            const value = this._fact(`blood${i}`, row, R.facts[i], W.label, W.value, 0.36);
            // 父母常是一整句：放不下一行就排兩行，不縮到看不見
            const long = row.value.length * W.value > R.facts[i].w * 0.64;
            if (long) this._sized(value, 31, 1.12);
            value.enableWrapText = long;
        });
        this._text('genesHead', t('bl_head_genes'), R.genesHead, 36, K.gold, 'left', true);
        view.genes.forEach((row, i) => {
            const empty = row.label === row.value; // 沒有基因資料時兩邊都是「未知」，寫一次就好
            this._fact(`gene${i}`, empty ? { label: row.label, value: '' } : row, R.genes[i], W.small, W.small, 0.5);
        });
        const state = spiritSlotStateOf(ctx.general.id);
        this._fact('spirit', { label: t('spirit_head'), value: this._spiritStateText(state, t) }, R.spirit, W.small, W.small, 0.5);
        this._spiritButtons(R.buttons, 12, W.label, state, ctx.general.id, t);
    }

    private _wideSpiritPicker(body: PickerRect, t: Text): void {
        const pick = this._spiritPick;
        if (!pick) return;
        const W = WIDE_INFO;
        const view = spiritPickerPage(pick.rows, pick.page);
        const R = widePickerRects(body, SPIRIT_PICKER_PAGE_SIZE);
        if (view.rows.length === 0) this._text('spiritPickEmpty', t('spirit_pick_empty'), { ...body, h: W.buttonH }, W.value, K.sub, 'center');
        view.rows.slice(0, SPIRIT_PICKER_PAGE_SIZE).forEach((row, i) => this._pick(`spiritRow${i}`, R.rows[i], row.label, pick.selected === row.spiritId, () => {
            pick.selected = row.spiritId;
            this.refresh();
        }));
        const turn = (page: number) => (): void => { pick.page = page; this.refresh(); };
        const [prev, mid, next, cancel, confirm] = R.foot;
        this._button('spiritPrev', prev, { label: '‹', size: 44, kind: view.page > 0 ? 'dark' : 'off', press: turn(Math.max(0, view.page - 1)) });
        this._text('spiritPickPage', `${t(pick.mode === 'insert' ? 'spirit_insert' : 'spirit_replace')}　${view.page + 1} / ${view.pageCount}`, mid, W.small, K.gold, 'center', true);
        this._button('spiritNext', next, { label: '›', size: 44, kind: view.page < view.pageCount - 1 ? 'dark' : 'off', press: turn(Math.min(view.pageCount - 1, view.page + 1)) });
        this._button('spiritCancel', cancel, { label: t('spirit_cancel'), size: W.label, kind: 'dark', press: () => { this._spiritPick = null; this.refresh(); } });
        this._button('spiritConfirm', confirm, { label: t('spirit_confirm'), size: W.label, kind: pick.selected ? 'gold' : 'off', press: () => this._commitSpiritPick(pick) });
    }

    private _identityFact(i: number, row: InfoRow, r: PickerRect, labelSize = 32, valueSize = 32): void {
        this._fact(`id${i}`, row, r, labelSize, valueSize).color = hex(row.tint ?? K.text);
    }

    private _boardButton(r: PickerRect, t: Text): void {
        const open = this._handlers?.onLeaderboard;
        this._button('board', open ? r : null, { label: t('career_board'), size: 36, kind: 'dark', press: () => open?.() });
    }

    /** 橫屏資料頁：同樣四份內容改成兩欄或三欄，一頁看完不用捲 */
    private _renderWideInfo(body: PickerRect, ctx: GeneralDetailContext, t: Text): void {
        const W = WIDE_INFO;
        const col = (body.w - W.gap) / 2;
        const right = body.x + col + W.gap;
        const list = (name: string, rows: readonly KeyValue[], x: number, y: number, h: number, split = 0.42): void => {
            const each = h / Math.max(1, rows.length);
            rows.forEach((row, i) => this._fact(`${name}${i}`, row, { x, y: y + i * each, w: col, h: each - 8 }, W.label, W.value, split));
        };
        if (this._infoSub === 'id') {
            const rows = buildIdentityRows(ctx.general, t, ctx.loyalty);
            const each = body.h / Math.max(1, Math.ceil(rows.length / 2));
            rows.forEach((row, i) => this._identityFact(i, row, { x: i % 2 ? right : body.x, y: body.y + Math.floor(i / 2) * each, w: col, h: each - 10 }, W.label, 40));
        } else if (this._infoSub === 'apt') {
            const view = buildAptitudeInfoView(ctx.general, t);
            const blocks: Array<[string, string, InfoRow[]]> = [['troop', t('apt_head_troop'), view.troops], ['terrain', t('apt_head_terrain'), view.terrain], ['weather', t('apt_head_weather'), view.weather]];
            const cw = (body.w - 72) / 3;
            blocks.forEach(([name, title, rows], c) => {
                const x = body.x + c * (cw + 36);
                this._text(`${name}Head`, title, { x, y: body.y - 4, w: cw, h: W.headH }, 36, K.gold, 'left', true);
                rows.forEach((row, i) => this._fact(`${name}${i}`, row, { x, y: body.y + W.headH + i * W.aptStep, w: cw, h: W.aptStep - 2 }, W.small, W.value, 0.6));
            });
            const line = { x: body.x, y: body.y + body.h - W.preferH, w: body.w, h: W.preferH };
            this._panel(line, 12, K.card, K.dim);
            this._text('prefer0L', `${view.preferred.label}　${view.preferred.value}`, { ...line, x: line.x + 20, w: line.w / 2 - 30 }, W.small, K.text, 'left', true);
            this._text('prefer1L', `${view.preferredBonus.label}　${view.preferredBonus.value}`, { ...line, x: line.x + line.w / 2 + 10, w: line.w / 2 - 30 }, W.small, K.gold, 'right', true);
        } else if (this._infoSub === 'career') {
            const view = buildCareerView((ctx.general as { battleRecord?: BattleRecordLike }).battleRecord, t, ctx.currentSeasonId);
            this._text('careerRate', view.winRateText, { x: body.x, y: body.y - 4, w: col, h: 64 }, 52, K.gold, 'left', true);
            this._bar({ x: body.x, y: body.y + 66, w: col, h: 26 }, view.winRate / 100);
            this._text('careerLine', view.careerLine, { x: body.x, y: body.y + 100, w: col, h: 50 }, 36, K.text, 'left', true);
            const tail = [{ label: t('career_season'), value: view.seasonLine }, { label: t('career_milestones'), value: view.milestonesLine }, { label: t('career_retire'), value: view.retireLine }];
            const board = { x: body.x, y: body.y + body.h - W.buttonH, w: col, h: W.buttonH };
            list('careerTail', tail, body.x, body.y + 160, board.y - 10 - (body.y + 160), 0.34);
            this._boardButton(board, t);
            list('career', view.stats, right, body.y, body.h);
        } else {
            this._renderWideLineage(body, ctx, t);
        }
    }

    private _renderWideLineage(body: PickerRect, ctx: GeneralDetailContext, t: Text): void {
        const W = WIDE_INFO;
        if (this._spiritPick && this._spiritPick.generalId === ctx.general.id) {
            this._wideSpiritPicker(body, t);
            return;
        }
        const view = buildLineageInfoView(ctx.general, t);
        const R = wideLineageRects(body, view.facts.length, view.genes.length);
        view.facts.forEach((row, i) => {
            const value = this._fact(`blood${i}`, row, R.facts[i], W.label, W.value, 0.36);
            // 父母常是一整句：放不下一行就排兩行，不縮到看不見
            const long = row.value.length * W.value > R.facts[i].w * 0.64;
            if (long) this._sized(value, 31, 1.12);
            value.enableWrapText = long;
        });
        this._text('genesHead', t('bl_head_genes'), R.genesHead, 36, K.gold, 'left', true);
        view.genes.forEach((row, i) => {
            const empty = row.label === row.value; // 沒有基因資料時兩邊都是「未知」，寫一次就好
            this._fact(`gene${i}`, empty ? { label: row.label, value: '' } : row, R.genes[i], W.small, W.small, 0.5);
        });
        const state = spiritSlotStateOf(ctx.general.id);
        this._fact('spirit', { label: t('spirit_head'), value: this._spiritStateText(state, t) }, R.spirit, W.small, W.small, 0.5);
        this._spiritButtons(R.buttons, 12, W.label, state, ctx.general.id, t);
    }

    private _wideSpiritPicker(body: PickerRect, t: Text): void {
        const pick = this._spiritPick;
        if (!pick) return;
        const W = WIDE_INFO;
        const view = spiritPickerPage(pick.rows, pick.page);
        const R = widePickerRects(body, SPIRIT_PICKER_PAGE_SIZE);
        if (view.rows.length === 0) this._text('spiritPickEmpty', t('spirit_pick_empty'), { ...body, h: W.buttonH }, W.value, K.sub, 'center');
        view.rows.slice(0, SPIRIT_PICKER_PAGE_SIZE).forEach((row, i) => this._pick(`spiritRow${i}`, R.rows[i], row.label, pick.selected === row.spiritId, () => {
            pick.selected = row.spiritId;
            this.refresh();
        }));
        const turn = (page: number) => (): void => { pick.page = page; this.refresh(); };
        const [prev, mid, next, cancel, confirm] = R.foot;
        this._button('spiritPrev', prev, { label: '‹', size: 44, kind: view.page > 0 ? 'dark' : 'off', press: turn(Math.max(0, view.page - 1)) });
        this._text('spiritPickPage', `${t(pick.mode === 'insert' ? 'spirit_insert' : 'spirit_replace')}　${view.page + 1} / ${view.pageCount}`, mid, W.small, K.gold, 'center', true);
        this._button('spiritNext', next, { label: '›', size: 44, kind: view.page < view.pageCount - 1 ? 'dark' : 'off', press: turn(Math.min(view.pageCount - 1, view.page + 1)) });
        this._button('spiritCancel', cancel, { label: t('spirit_cancel'), size: W.label, kind: 'dark', press: () => { this._spiritPick = null; this.refresh(); } });
        this._button('spiritConfirm', confirm, { label: t('spirit_confirm'), size: W.label, kind: pick.selected ? 'gold' : 'off', press: () => this._commitSpiritPick(pick) });
    }

    /** 血統：EP、血統、父母、覺醒四列，再接五基因，最後是英靈卡槽（PROG-2-12783，節奏見 LINEAGE_PACE） */
    private _renderLineage(body: PickerRect, ctx: GeneralDetailContext, t: Text): void {
        if (this._spiritPick && this._spiritPick.generalId === ctx.general.id) {
            this._spiritPicker(body, ctx.general.id, t);
            return;
        }
        const view = buildLineageInfoView(ctx.general, t);
        const P = LINEAGE_PACE;
        view.facts.forEach((row, i) => this._fact(`blood${i}`, row, { x: body.x, y: body.y + i * P.factStep, w: body.w, h: P.factH }));
        let y = body.y + view.facts.length * P.factStep + P.genesGap;
        this._text('genesHead', t('bl_head_genes'), { x: body.x, y, w: body.w, h: P.headH }, 34, K.gold, 'left', true);
        y += P.headH + P.headGap;
        view.genes.forEach((row, i) => this._fact(`gene${i}`, row, { x: body.x, y: y + i * P.factStep, w: body.w, h: P.factH }));
        y += view.genes.length * P.factStep + P.spiritGap;
        this._spiritSlots(body.x, y, body.w, ctx, t);
    }

    /** 英靈卡槽：一行狀態，下面五顆動作鈕（插入、替換、卸下、設為主卡、詳情）；不可用的鈕是 off 色 */
    private _spiritSlots(x: number, y: number, w: number, ctx: GeneralDetailContext, t: Text): void {
        const P = LINEAGE_PACE;
        const state = spiritSlotStateOf(ctx.general.id);
        this._fact('spirit', { label: t('spirit_head'), value: this._spiritStateText(state, t) }, { x, y, w, h: P.spiritRowH });
        this._spiritButtons({ x, y: y + P.spiritRowH + P.spiritRowGap, w, h: P.buttonH }, 8, 28, state, ctx.general.id, t);
    }

    private _spiritStateText(state: SpiritSlotState, t: Text): string {
        return !state.occupied ? t('spirit_none') : state.isMain ? t('spirit_main') : t('spirit_on');
    }

    private _spiritButtons(r: PickerRect, gap: number, size: number, state: SpiritSlotState, generalId: string, t: Text): void {
        const shown = spiritSlotActions(state).actions.filter(({ action }) => SPIRIT_VISIBLE_ACTIONS.includes(action));
        const bw = (r.w - gap * (shown.length - 1)) / shown.length;
        shown.forEach(({ action, enabled }, i) => {
            this._button(`spirit_${action}`, { ...r, x: r.x + i * (bw + gap), w: bw }, {
                label: t(SPIRIT_BUTTON_TEXT[action]),
                size,
                kind: enabled ? 'dark' : 'off',
                press: () => this._spiritAction(action, generalId),
            });
        });
    }

    /** 英靈卡鈕：卸下、設為主卡直接寫入；插入、替換先開選卡面板；詳情在舊血統頁也沒有目的地，先不動作。 */
    private _spiritAction(action: SpiritSlotAction, generalId: string): void {
        if (action === 'insert' || action === 'replace') {
            this._spiritPick = { generalId, mode: action, rows: spiritPickerRows(spiritRecords()), page: 0, selected: null };
        } else if (action === 'unequip') {
            services().session.unequipSpiritCard(generalId, false);
        } else if (action === 'setMain') {
            services().session.setPrimarySpiritCard(generalId, false);
        }
        this.refresh();
    }

    /** 選卡面板：列、翻頁、取消與確認；確認才寫入，取消或確認後都收起面板。 */
    private _spiritPicker(body: PickerRect, generalId: string, t: Text): void {
        const pick = this._spiritPick;
        if (!pick) return;
        const P = LINEAGE_PACE;
        const view = spiritPickerPage(pick.rows, pick.page);
        this._text('spiritPickTitle', t(pick.mode === 'insert' ? 'spirit_insert' : 'spirit_replace'), { x: body.x, y: body.y, w: body.w, h: P.headH }, 34, K.gold, 'left', true);
        const rowH = 44;
        const rowStep = 50;
        let y = body.y + P.headH + P.headGap;
        if (view.rows.length === 0) {
            this._text('spiritPickEmpty', t('spirit_pick_empty'), { x: body.x, y, w: body.w, h: rowH }, 30, K.sub, 'left');
        }
        for (let i = 0; i < SPIRIT_PICKER_PAGE_SIZE; i++) {
            const row = view.rows[i];
            if (!row) break;
            this._pick(`spiritRow${i}`, { x: body.x, y: y + i * rowStep, w: body.w, h: rowH }, row.label, pick.selected === row.spiritId, () => {
                pick.selected = row.spiritId;
                this.refresh();
            });
        }
        y += SPIRIT_PICKER_PAGE_SIZE * rowStep + 4;
        const half = (body.w - 8) / 2;
        this._button('spiritPrev', { x: body.x, y, w: 96, h: P.buttonH }, { label: '‹', size: 32, kind: view.page > 0 ? 'dark' : 'off', press: () => { pick.page = Math.max(0, view.page - 1); this.refresh(); } });
        this._text('spiritPickPage', `${view.page + 1} / ${view.pageCount}`, { x: body.x + 104, y, w: body.w - 208, h: P.buttonH }, 28, K.sub, 'center');
        this._button('spiritNext', { x: body.x + body.w - 96, y, w: 96, h: P.buttonH }, { label: '›', size: 32, kind: view.page < view.pageCount - 1 ? 'dark' : 'off', press: () => { pick.page = Math.min(view.pageCount - 1, view.page + 1); this.refresh(); } });
        y += P.buttonH + 8;
        this._button('spiritCancel', { x: body.x, y, w: half, h: P.buttonH }, { label: t('spirit_cancel'), size: 28, kind: 'dark', press: () => { this._spiritPick = null; this.refresh(); } });
        this._button('spiritConfirm', { x: body.x + half + 8, y, w: half, h: P.buttonH }, { label: t('spirit_confirm'), size: 28, kind: pick.selected ? 'gold' : 'off', press: () => this._commitSpiritPick(pick) });
    }

    /** 確認插入或替換；寫入後收起面板，血統頁重畫英靈卡槽。 */
    private _commitSpiritPick(pick: { generalId: string; mode: 'insert' | 'replace'; selected: string | null }): void {
        if (!pick.selected) return;
        const session = services().session;
        if (pick.mode === 'insert') session.insertSpiritCard(pick.generalId, pick.selected, false);
        else session.replaceSpiritCard(pick.generalId, pick.selected, false);
        this._spiritPick = null;
        this.refresh();
    }

    /** 適性：兵種、地形、天氣各一區（兩欄排列），最後是偏好地形與加成 */
    private _renderAptitude(body: PickerRect, ctx: GeneralDetailContext, t: Text): void {
        const view = buildAptitudeInfoView(ctx.general, t);
        const { cols, colGap, row, pitch, head, headGap, blockGap } = APT;
        const cw = (body.w - colGap * (cols - 1)) / cols;
        let y = body.y;
        const block = (name: string, title: string, rows: InfoRow[]) => {
            this._text(`${name}Head`, title, { x: body.x, y, w: body.w, h: head }, 30, K.gold, 'left', true);
            y += head + headGap;
            rows.forEach((item, i) => {
                const col = i % cols;
                const line = Math.floor(i / cols);
                this._fact(`${name}${i}`, item, { x: body.x + col * (cw + colGap), y: y + line * pitch, w: cw, h: row });
            });
            y += Math.max(1, Math.ceil(rows.length / cols)) * pitch + blockGap;
        };
        block('troop', t('apt_head_troop'), view.troops);
        block('terrain', t('apt_head_terrain'), view.terrain);
        block('weather', t('apt_head_weather'), view.weather);
        this._fact('prefer0', view.preferred, { x: body.x, y, w: body.w, h: row });
        this._fact('prefer1', view.preferredBonus, { x: body.x, y: y + pitch, w: body.w, h: row });
    }

    /** 生涯：一行戰績、勝率條、五項數字，再接本季、里程碑、退役評價 */
    private _renderCareer(body: PickerRect, ctx: GeneralDetailContext, t: Text): void {
        const view = buildCareerView((ctx.general as { battleRecord?: BattleRecordLike }).battleRecord, t, ctx.currentSeasonId);
        const R = careerRects(body);
        this._text('careerLine', view.careerLine, R.line, 36, K.text, 'left', true);
        this._text('careerRateP', view.winRateText, R.rate, 32, K.gold, 'right', true);
        this._bar(R.bar, view.winRate / 100);
        view.stats.forEach((stat, i) => this._fact(`career${i}`, stat, R.stats[i]));
        const tail = [{ label: t('career_season'), value: view.seasonLine }, { label: t('career_milestones'), value: view.milestonesLine }, { label: t('career_retire'), value: view.retireLine }];
        tail.forEach((row, i) => this._fact(`careerTail${i}`, row, R.tail[i]));
        this._boardButton(R.board, t);
    }

    private _renderStory(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        const view = buildStory(ctx);
        const R = storyRects(L);
        if (view.rumor) {
            this._text('rumorHead', t('rumor'), R.rumorHead, 38, K.gold, 'left', true);
            this._card(R.rumor);
            this._paragraph('rumor', view.rumor, { x: R.rumor.x + 24, y: R.rumor.y + 12, w: R.rumor.w - 48, h: R.rumor.h - 24 }, 32, K.text, 'left', L.portrait ? 1.4 : 1.25);
        }
        this._text('bitsHead', t('bits'), R.bitsHead, 38, K.gold, 'left', true);
        if (view.progress) this._text('progress', view.progress, R.progress, 30, K.sub, 'right');
        view.bits.forEach((bit, i) => {
            const r = R.bits[i];
            this._card(r);
            this._paragraph(`bit${i}`, bit.open ? bit.text : t('bit_locked'), { x: r.x + 24, y: r.y + 6, w: r.w - 48, h: r.h - 12 }, 30, bit.open ? K.text : K.sub, 'left');
        });
        if (view.bio) {
            const r = R.bio;
            this._card(r);
            this._text('bioHead', t('bio'), { x: r.x + 24, y: r.y + 8, w: r.w * 0.5, h: 40 }, 32, K.gold, 'left', true);
            this._text('bioMore', t('read'), { x: r.x + r.w - 200, y: r.y + 8, w: 176, h: 40 }, 28, K.gold, 'right');
            // 全文很長，整段塞進來會縮到看不見：只放開頭幾行，點開看全文
            const size = L.portrait ? 28 : 33;
            const lead = L.portrait ? 1.4 : 1.3;
            const box = { x: r.x + 24, y: r.y + 50, w: r.w - 48, h: r.h - 60 };
            const lines = Math.max(1, Math.floor(box.h / (size * lead)));
            this._paragraph('bio', clipText(view.bio.replace(/\s+/g, ' '), box.w, size, lines), box, size, K.text, 'left', lead);
            this._hot('bio', r, () => this._open({ kind: 'bio', text: view.bio }));
        } else {
            this._hot('bio', null, noop);
        }
    }

    private _renderStarUp(L: GeneralDetailLayout, view: NonNullable<ReturnType<typeof buildStarUp>>, t: (id: GeneralDetailTextId) => string): void {
        const R = starUpRects(L);
        this._stars(R.stars, view.stars);
        this._text('cardsBig', view.cardsText, R.cards, 42, K.gold, 'right', true);
        this._bar(R.bar, view.ratio);
        this._paragraph('line', view.line, R.line, 35, K.text, 'left');
        this._text('each', t('star_each'), R.head, 38, K.gold, 'left', true);
        view.steps.forEach((step, i) => {
            const r = R.steps[i];
            this._step(r, step.tone);
            this._text(`stepA${i}`, step.title, { x: r.x + 6, y: r.y + 12, w: r.w - 12, h: 50 }, 36, K.gold, 'center', true);
            this._text(`stepB${i}`, step.need, { x: r.x + 6, y: r.y + 62, w: r.w - 12, h: 42 }, 32, K.text, 'center', true);
            this._text(`stepC${i}`, step.state, { x: r.x + 6, y: r.y + 106, w: r.w - 12, h: 40 }, 28, K.sub, 'center');
        });
        const r = R.use;
        this._card(r);
        this._text('use', t('star_use'), { x: r.x + 26, y: r.y + 10, w: r.w - 250, h: r.h / 2 - 8 }, 33, K.text, 'left', true);
        this._text('useSub', t('star_use_sub'), { x: r.x + 26, y: r.y + r.h / 2, w: r.w - 250, h: r.h / 2 - 10 }, 29, K.sub, 'left');
        this._text('seeStage', t('see_stage'), { x: r.x + r.w - 196, y: r.y, w: 174, h: r.h }, 31, K.gold, 'right');
        this._hot('stage', r, () => this._go('stage'));
        this._button('gacha', view.canGacha ? L.wide : null, { label: t('go_gacha'), size: 42, kind: 'gold', press: () => this._handlers?.onGacha() });
    }

    private _renderStage(L: GeneralDetailLayout, view: ReturnType<typeof buildStage>, generalId: string): void {
        const R = stageRects(L);
        this._text('stageHead', view.head, R.head, 38, K.gold, 'left', true);
        view.steps.forEach((step, i) => {
            const r = R.steps[i];
            this._step(r, step.tone);
            const dim = step.tone === 'later';
            this._text(`stageA${i}`, step.title, { x: r.x + 4, y: r.y + 14, w: r.w - 8, h: 52 }, 40, K.gold, 'center', true).color = hex(dim ? K.sub : K.gold);
            this._text(`stageB${i}`, step.state, { x: r.x + 4, y: r.y + r.h - 56, w: r.w - 8, h: 40 }, 28, K.text, 'center').color = hex(dim ? K.sub : K.text);
        });
        this._text('needHead', view.needTitle, R.needHead, 38, K.gold, 'left', true);
        view.needs.forEach((need, i) => this._fact(`need${i}`, need, R.needs[i]));
        this._text('stageNote', view.note, R.note, 30, K.sub, 'center');
        this._button('awaken', view.action && L.wide, {
            label: view.action?.label ?? '', size: 42, kind: view.action?.enabled ? 'gold' : 'off', press: () => { void this._awaken(generalId); },
        });
    }

    private _renderSkills(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        const view = buildSkills(ctx);
        const columns = moveColumns(L);
        this._moves('tactics', columns.tactics, t('tactic'), view.tactics, t('tactic_none'), t);
        this._moves('ultimates', columns.ultimates, view.ultimateTitle, view.ultimates, view.leftNote || t('ultimate_none'), t);
    }

    /** 一欄招式；第二格空著時寫 note */
    private _moves(list: 'tactics' | 'ultimates', R: MoveColumn, title: string, moves: readonly MoveView[], note: string, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        const page = pageOf(moves, this._pages[list], MOVES_PER_PAGE);
        this._text(`${list}Head`, title, R.head, 38, K.gold, 'left', true);
        this._pager(list, R.pager, page.page, page.pages, t);
        page.items.forEach((move, i) => {
            const r = R.cells[i];
            this._card(r);
            const half = move.brief ? r.h / 2 - 8 : r.h - 20;
            this._text(`${list}A${i}`, move.name, { x: r.x + 24, y: r.y + 10, w: r.w - 84, h: half }, 33, K.text, 'left', true);
            this._text(`${list}B${i}`, move.brief, { x: r.x + 24, y: r.y + r.h / 2, w: r.w - 84, h: r.h / 2 - 12 }, 28, K.sub, 'left');
            if (!move.full) return;
            this._text(`${list}C${i}`, '›', { x: r.x + r.w - 52, y: r.y, w: 32, h: r.h }, 36, K.gold, 'center');
            this._hot(`${list}${i}`, r, () => this._open({ kind: 'move', move }));
        });
        const empty = moves.length === 0;
        const only = list === 'ultimates' && moves.length === 1;
        if (empty || only) this._paragraph(`${list}Note`, note, R.cells[empty ? 0 : 1], 30, K.sub, 'left');
    }

    /** 橫拿的能力分頁：六項兩欄，底下一行兵種適性；直拿走 _renderHero */
    private _renderStats(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: Text): void {
        const view = buildStats(ctx);
        const R = statsRects(L);
        view.stats.forEach((row, i) => {
            const r = R.stats[i];
            this._card(r);
            const { icon, fill } = SKIN.stats[i] ?? SKIN.luck;
            const size = r.h - 28;
            this._imagePath(`object${i}`, icon, { x: r.x + 12, y: r.y + 14, w: size, h: size });
            const x = r.x + size + 28;
            const w = r.w - size - 48;
            this._text(`statL${i}`, row.label, { x, y: r.y + 8, w: w * 0.5, h: 60 }, 36, K.text, 'left', true);
            this._text(`statV${i}`, row.value, { x: x + w * 0.5, y: r.y + 8, w: w * 0.5, h: 60 }, 46, K.gold, 'right', true);
            const amount = parseFloat(row.value); // 可能帶 *
            const full = i < STAT_ICONS.length ? BATTLE_CAP_DISPLAY : 100; // 運氣是百分制
            this._bar({ x, y: r.y + r.h - 34, w, h: 20 }, Number.isFinite(amount) ? Math.min(1, amount / full) : 0, fill);
            // 運氣沒有小卡
            this._hot(`stat${i}`, i < STAT_ICONS.length ? r : null, () => this._open({ kind: 'stat', index: i }));
        });
        const half = { ...R.troops, w: R.troops.w / 2 - 12 };
        this._text('troops', view.troopsText ? t('troops_line', view.troopsText) : '', view.capNote ? half : R.troops, 32, K.text, 'left');
        this._text('statCapNote', view.capNote, { ...half, x: R.troops.x + half.w + 24 }, 30, K.sub, 'right');
    }

    private _renderLife(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        const view = buildLife(ctx);
        const R = lifeRects(L);
        const page = pageOf(view.rows, this._pages.life, CARDS_PER_PAGE);
        page.items.forEach((item, i) => {
            const r = R.cells[i];
            this._card(r);
            const icon = this._icons[i];
            const size = r.h - 20;
            icon.sprite.node.active = true;
            this._place(icon.sprite.node, { x: r.x + 14, y: r.y + 10, w: size, h: size });
            icon.show(item.skillId);
            const x = r.x + size + 30;
            const w = r.w - size - 52;
            const tag = item.hobby ? 92 : 0;
            const nameW = (w - tag) * 0.64;
            this._text(`lifeA${i}`, item.name, { x, y: r.y + 10, w: nameW, h: r.h / 2 - 8 }, 33, K.text, 'left', true);
            this._text(`lifeB${i}`, item.level, { x: x + nameW + 8, y: r.y + 10, w: w - tag - nameW - 12, h: r.h / 2 - 8 }, 31, K.gold, 'left');
            if (item.hobby) {
                const box = { x: x + w - 82, y: r.y + 14, w: 82, h: 42 };
                this._panel(box, 8, '#b3261e');
                this._text(`lifeC${i}`, t('hobby'), box, 27, '#ffffff', 'center', true);
            }
            this._bar({ x, y: r.y + r.h / 2 + 12, w, h: 24 }, item.ratio);
        });
        for (let i = page.items.length; i < this._icons.length; i++) this._icons[i].clear();
        this._pager('life', R.pager, page.page, page.pages, t);
        const note = page.items.length === 0 ? { ...R.cells[0], w: R.note.w + 220 } : page.pages > 1 ? R.note : { ...R.note, w: R.note.w + 230 };
        this._paragraph('lifeNote', view.note, note, 30, K.sub, 'left');
    }

    private _renderBonds(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        const view = buildBonds(ctx);
        const R = bondRects(L);
        this._text('withYou', t('with_you'), R.head, 38, K.gold, 'left', true);
        this._text('bondValue', `${view.stage}　${view.valueText}`, R.value, 35, K.text, 'right', true);
        this._bar(R.bar, view.ratio);
        this._text('bondHint', view.hint, R.hint, 30, K.sub, 'left');
        this._text('withOthers', t('with_others'), R.others, 38, K.gold, 'left', true);
        const page = pageOf(view.rows, this._pages.bonds, CARDS_PER_PAGE);
        this._pager('bonds', R.pager, page.page, page.pages, t);
        page.items.forEach((item, i) => {
            const r = R.cells[i];
            this._card(r);
            const size = r.h - 26;
            this._face(this._faces[i], item.id, { x: r.x + 18, y: r.y + 13, w: size, h: size });
            const x = r.x + size + 36;
            const w = r.w - size - 222;
            this._text(`bondA${i}`, item.name, { x, y: r.y + 12, w, h: item.intimacy ? r.h / 2 - 8 : r.h - 24 }, 34, K.text, 'left', true);
            this._text(`bondB${i}`, item.intimacy, { x, y: r.y + r.h / 2, w, h: r.h / 2 - 12 }, 28, K.sub, 'left');
            this._text(`bondC${i}`, `${item.relation} ›`, { x: r.x + r.w - 180, y: r.y, w: 158, h: r.h }, 31, K.gold, 'right');
            this._hot(`bond${i}`, r, () => this._open({ kind: 'bond', row: item }));
        });
        this._button('bondsAll', R.all, { label: t('bonds_all'), size: 30, kind: 'dark', press: () => this._handlers?.onOpenRelations?.() });
        if (view.rows.length > 0) return;
        const r = R.empty;
        this._card(r);
        this._text('bondsNone', t('bonds_none'), { x: r.x + 24, y: r.y + 34, w: r.w - 48, h: 56 }, 36, K.text, 'center', true);
        this._paragraph('bondsNoneSub', t('bonds_none_sub'), { x: r.x + 12, y: r.y + 94, w: r.w - 24, h: 96 }, 28, K.sub, 'center');
    }

    private _renderPopup(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        const popup = this._popup;
        this._pop.active = !!popup;
        if (!popup) {
            for (const face of this._popFaces) face.clear();
            return;
        }
        const bond = popup.kind === 'bond' ? popup.row : null;
        const R = popupRects(L, !!bond, popup.kind === 'bio');
        this._place(this._pop, { x: 0, y: 0, w: L.w, h: L.h });
        // 這頁後來才建的文字和按鈕會排在小視窗前面，所以每次都抬到最上層
        this._pop.setSiblingIndex(this._root.children.length - 1);
        this._layer = this._pop;
        this._ink = this._popInk;
        this._popInk.clear();
        // 比設計尺寸再大一圈，螢幕兩側的空邊也一起變暗
        this._popInk.fillColor = hex('#06112e', 200);
        this._popInk.rect(-L.w, -L.h, L.w * 2, L.h * 2);
        this._popInk.fill();
        this._panel(R.box, 24, K.panel, K.edge);
        this._popFaces.forEach((face) => { face.node.active = !!bond; });
        if (bond) {
            this._text('popTitle', t('pair', ctx.general.name, bond.name), R.title, 42, K.gold, 'center', true);
            this._face(this._popFaces[0], ctx.general.id, R.left);
            this._face(this._popFaces[1], bond.id, R.right);
            this._text('popRelation', bond.relation, R.relation, 42, K.gold, 'center', true);
            this._paragraph('popBody', bond.comboText || bond.intimacy, R.body, 34, K.text, 'center');
        } else if (popup.kind === 'move') {
            this._text('popTitle', popup.move.name, R.title, 42, K.gold, 'center', true);
            this._paragraph('popMove', popup.move.full, R.body, 34, K.text, 'left');
        } else if (popup.kind === 'stat') {
            const card = buildStatCard(ctx, popup.index);
            this._text('popTitle', card.name, R.title, 42, K.gold, 'center', true);
            this._paragraph('popStat', [card.born, card.grown, card.use, card.luck].filter((line) => line).join('\n'), R.body, 34, K.text, 'center');
        } else if (popup.kind === 'power') {
            this._text('popTitle', t('power'), R.title, 42, K.gold, 'center', true);
            this._paragraph('popPower', t('power_hint'), R.body, 34, K.text, 'center');
        } else if (popup.kind === 'bio') {
            this._text('popTitle', t('bio'), R.title, 42, K.gold, 'center', true);
            this._paragraph('popBio', popup.text, R.body, 32, K.text, 'left');
        }
        const canGo = !!bond?.canOpen;
        // 關係小視窗：三鈕並排（有「看他的關係」時）或兩鈕各半；其他小視窗維持原本的版面
        this._button('popClose', bond ? (canGo ? R.closeTrio : R.closeHalf) : canGo ? R.close : R.wide, { label: t('close'), size: 36, kind: 'dark', press: () => this._open(null) });
        this._button('popGo', canGo ? (bond ? R.goTrio : R.go) : null, {
            label: bond ? t('see_other', bond.name) : '', size: bond ? 34 : 40, kind: 'gold',
            press: () => { if (bond) this._switchTo(() => this._handlers?.onLookAt(bond.id), 'bonds'); },
        });
        this._button('popLife', bond ? (canGo ? R.lifeTrio : R.lifeHalf) : null, {
            label: t('life_profile'), size: bond && canGo ? 34 : 36, kind: 'dark',
            press: () => {
                if (!bond) return;
                // 先關自己的小視窗，再交給呼叫端開人生檔案
                this._open(null);
                void this._handlers?.onLifeProfile?.(bond.id);
            },
        });
        this._layer = this._root;
        this._ink = this._front;
    }

    /** 裝備頁的容器：寬度撐滿、高度不夠就捲；接進來的內容等比放大 */
    /** 虎符區塊佔掉的位置讓出來，回傳古書、秘寶等舊格子可用的範圍 */
    private _placeTallySlot(area: PickerRect, portrait: boolean): PickerRect {
        const id = this._context?.()?.general.id;
        if (!id) return area;
        // 放在不縮放的畫面節點上，虎符區塊內的 css px 換算才準；之後開的彈窗排在它上面
        const host = this._tallyHost ??= this._child('TallyHost', this.node);
        const gap = 8;
        const { scale, w, h } = this._layout;
        const taken = portrait ? Math.min(area.h, Math.ceil(uiPx(TALLY_SLOT_STACK_CSS) / scale)) : Math.floor(area.w * TALLY_SLOT_SIDE_RATIO);
        const slot = portrait ? { ...area, h: taken } : { ...area, w: taken };
        host.active = true;
        host.getComponent(UITransform)!.setContentSize(slot.w * scale, slot.h * scale);
        host.setPosition((slot.x + slot.w / 2 - w / 2) * scale, (h / 2 - slot.y - slot.h / 2) * scale, 0);
        this._tallyPanel ??= new TallySlotPanel(host, {
            detailId: () => this._context?.()?.general.id ?? '',
            overlay: this.node,
            onChanged: () => { this.refresh(); },
        });
        if (!this._tallyPanel.render(host)) {
            host.active = false;
            return area;
        }
        return portrait
            ? { ...area, y: area.y + taken + gap, h: area.h - taken - gap }
            : { ...area, x: area.x + taken + gap, w: area.w - taken - gap };
    }

    private _hideTallySlot(): void {
        this._tallyPanel?.closeOverlays();
        if (this._tallyHost) this._tallyHost.active = false;
    }

    private _fitEmbed(L: GeneralDetailLayout): void {
        const r = this._placeTallySlot(embedRect(L), L.portrait);
        this._embedScroll.active = true;
        this._place(this._embedScroll, r);
        this._embedView.setPosition(0, 0, 0);
        this._embedView.getComponent(UITransform)!.setContentSize(r.w, r.h);
        let height = r.h;
        const home = this._embedded;
        if (home?.node.isValid) {
            const ui = home.node.getComponent(UITransform)!;
            const s = r.w / (ui.width || r.w);
            // 橫拿矮：舊內容最上面的留白與「裝備」標題（和分頁鈕重複）捲掉，第一排六格才完整
            const skip = L.portrait ? 0 : EMBED_TOP_SKIP * s;
            home.node.setScale(s, s, 1);
            home.node.setPosition(0, skip, 0);
            height = Math.max(r.h, (ui.height || r.h) * s - skip);
        }
        this._embedContent.getComponent(UITransform)!.setContentSize(r.w, height);
        this._embedContent.setPosition(0, r.h / 2, 0);
    }

    // ── 小零件 ──

    private _card(r: PickerRect): void {
        this._panel(r, 16, K.card, K.dim);
    }

    private _step(r: PickerRect, tone: StepTone): void {
        this._panel(r, 16, tone === 'now' ? '#9a6a20' : tone === 'done' ? K.card : K.panel, tone === 'now' ? K.gold : K.dim);
    }

    /** 選中是米色、沒選是深色的切換鈕 */
    private _pick(name: string, r: PickerRect, text: string, on: boolean, press: () => void): void {
        this._panel(r, 18, on ? K.picked : K.cardDeep, on ? '#ffffff' : K.edge);
        this._text(name, text, { x: r.x + 6, y: r.y, w: r.w - 12, h: r.h }, 34, K.text, 'center', true).color = hex(on ? K.ink : K.text);
        this._hot(name, r, press);
    }

    /** 一行：左邊名稱、右邊內容、下面一條細線 */
    private _fact(name: string, fact: KeyValue, r: PickerRect, labelSize = 32, valueSize = 32, split = 0.42): Label {
        // 直橫共用同一個字節點，轉向後字級要跟著換
        this._sized(this._text(`${name}L`, fact.label, { ...r, w: r.w * split }, labelSize, K.sub, 'left'), labelSize);
        const value = this._text(`${name}V`, fact.value, { ...r, x: r.x + r.w * split, w: r.w * (1 - split) }, valueSize, K.text, 'right', true);
        this._sized(value, valueSize);
        value.enableWrapText = false;
        this._panel({ x: r.x, y: r.y + r.h - 2, w: r.w, h: 2 }, 0, K.dim);
        return value;
    }

    private _sized(label: Label, size: number, lead = 1.25): void {
        label.fontSize = size;
        label.lineHeight = Math.round(size * lead);
    }

    /** 會換行的文字；放不下才縮小 */
    private _paragraph(name: string, text: string, r: PickerRect, size: number, color: string, align: 'left' | 'center', lead = 1.4): void {
        const label = this._text(name, text, r, size, color, align, false, Label.Overflow.SHRINK);
        label.enableWrapText = true;
        label.lineHeight = Math.round(size * lead);
    }

    private _bar(r: PickerRect, ratio: number, fill: string = K.barFill): void {
        this._panel(r, r.h / 2, K.barTrack, K.dim);
        const w = (r.w - 6) * Math.max(0, Math.min(1, ratio));
        // 太短畫不出圓角，就不畫
        if (w >= 4) this._panel({ x: r.x + 3, y: r.y + 3, w, h: r.h - 6 }, Math.min(w, r.h - 6) / 2, fill);
    }

    private _stars(r: PickerRect, lit: number): void {
        const step = r.w / 5;
        const radius = Math.min(step / 2 - 2, r.h / 2);
        const g = this._ink;
        for (let i = 0; i < 5; i++) {
            const cx = r.x + step * (i + 0.5) - this._layout.w / 2;
            const cy = this._layout.h / 2 - r.y - r.h / 2;
            g.fillColor = hex(i < lit ? '#ffd45c' : K.starOff);
            for (let p = 0; p < 10; p++) {
                const far = p % 2 === 0 ? radius : radius * 0.42;
                const angle = Math.PI / 2 + p * Math.PI / 5;
                const x = cx + far * Math.cos(angle);
                const y = cy + far * Math.sin(angle);
                if (p === 0) g.moveTo(x, y);
                else g.lineTo(x, y);
            }
            g.close();
            g.fill();
        }
    }

    private _face(face: GeneralRingAvatar, generalId: string, r: PickerRect): void {
        face.node.active = true;
        face.resize(r.w);
        face.render({ generalId, tier: 0, gain: 0, gainText: '' });
        this._place(face.node, r);
    }

    /** 上一頁、下一頁；只有一頁時不出現 */
    private _pager(list: keyof GeneralDetailScreen['_pages'], r: PickerRect, page: number, pages: number, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        if (pages <= 1) return;
        const turn = (step: number) => (): void => {
            this._pages[list] = page + step;
            this.refresh();
        };
        this._button(`${list}Prev`, { ...r, w: 62 }, { label: '‹', size: 38, kind: page > 0 ? 'dark' : 'off', press: turn(-1) });
        this._button(`${list}Next`, { ...r, x: r.x + r.w - 62, w: 62 }, { label: '›', size: 38, kind: page < pages - 1 ? 'dark' : 'off', press: turn(1) });
        this._text(`${list}Page`, t('page', page + 1, pages), { ...r, x: r.x + 66, w: r.w - 132 }, 28, K.text, 'center');
    }

    /** 立繪：同一位不重載；第一個路徑沒有圖就試下一個 */
    private _showFigure(ctx: GeneralDetailContext, at: { x: number; y: number; h: number }, clip: PickerRect): void {
        this._place(this._clip, clip);
        this._figureAt = at;
        this._clipAt = clip;
        this._fitFigure();
        const general = ctx.general;
        if (this._figureFor === general.id) return;
        this._releaseFigure();
        this._figureFor = general.id;
        const art = resolveGeneralPortraitResources(general);
        this._tryFigure([art.primary].concat(art.fallbacks), general.id);
    }

    /** 高度固定，寬度照原圖比例，超出的裁掉：不拉寬也不壓扁 */
    private _fitFigure(): void {
        const frame = this._figure.spriteFrame;
        const at = this._figureAt;
        const clip = this._clipAt;
        const w = frame ? (at.h * frame.originalSize.width) / frame.originalSize.height : 0;
        const x = at.x - clip.x - clip.w / 2;
        const y = clip.y + clip.h / 2 - at.y - at.h / 2;
        this._figure.node.getComponent(UITransform)!.setContentSize(w, at.h);
        this._figure.node.setPosition(x, y, 0);
        // 身後的柔影：放射狀光點染深、拉成橢圓；不複製立繪輪廓，免得像剪紙
        this._figureShadow.spriteFrame = frame ? this._skin.get(this._pathOf('spark')) ?? null : null;
        this._figureShadow.node.getComponent(UITransform)!.setContentSize(at.h * 0.62, at.h * 0.92);
        this._figureShadow.node.setPosition(x + 6, y - at.h * 0.04, 0);
    }

    private _tryFigure(paths: readonly string[], generalId: string): void {
        if (paths.length === 0 || !this.node.isValid || this._figureFor !== generalId) return;
        this._figureHandle = getBigImageCache().acquire(paths[0].replace(/\/spriteFrame$/, ''), {
            onFull: (frame) => {
                if (!this.node.isValid || this._figureFor !== generalId) return;
                this._figure.spriteFrame = frame;
                this._fitFigure();
            },
            onError: () => {
                // 晚一拍再換下一張：失敗可能在 acquire 還沒回傳時就通知
                void Promise.resolve().then(() => {
                    if (this._figureFor !== generalId) return;
                    this._figureHandle?.release();
                    this._figureHandle = null;
                    this._tryFigure(paths.slice(1), generalId);
                });
            },
        });
    }

    private _releaseFigure(): void {
        // 先從畫面拿掉再放開，貼圖才真的釋放
        this._figure.spriteFrame = this._figureShadow.spriteFrame = null;
        this._figureHandle?.release();
        this._figureHandle = null;
        this._figureFor = '';
    }
}

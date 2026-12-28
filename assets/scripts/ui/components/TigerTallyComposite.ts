import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
// @spec-source → 見 docs/cross-reference-index.md (UCUF Wave 3)
/**
 * TigerTallyComposite — 虎符卡片區（Composite 版）
 * Wave 3 migration from TigerTallyPanel - manage complex 4-card battle unit roster
 * 
 * 職責：
 *   1. 卡數由資料決定：版面模板 4 槽，超過時以第 4 張複製補足（PROG-2-11420）；比例 287:142，PROG-2-10131 乙版精簡
 *   2. 卡面只放重點：兵種章、名稱、品階、持有武將、星級、糧耗、共鳴、灌注小章、出戰中；
 *      攻／防／命改由短按面板顯示（UnitInfoPanel）；投入兵力、全場限調、效果文字、糧耗由長按快覽顯示（PROG-2-10881）
 *   3. 外框 7 階（白綠藍紫金紅彩）由品階＋星級查 ui-spec/tiger-tally-card-theme.json 的 frameTierRules；
 *      品階章色板、框圖路徑與色調全讀同一份資料（TallyFrameTier.ts）
 *   4. 手勢（TallyCardPress.ts）：短按 → emit CardSelected；長按 0.4s 未移動 → 右側快覽（放開即收）；
 *      移動超過門檻 → 拖曳部署（CardDragStart）。按住時卡片以 scale tween 浮起（重用卡節點本身）
 *   5. 派不出去的卡（軍勢、糧草、條件不足）灰態，右上角掛紅色缺口徽章（數字），卡名維持可讀；點擊仍可查看資訊
 */
import { _decorator, Button, Canvas, Color, EventTouch, Graphics, instantiate, Label, Layout, Node, ResolutionPolicy, Sprite, SpriteFrame, Tween, tween, UIOpacity, UITransform, Vec3, view, Widget } from 'cc';
import { BATTLE_HIT_MIN_PX, designToScreenScale, enforceTouchMinDesign } from '../core/TouchTargetMin';
import { pickResolutionPolicy } from '../core/AdaptiveResolution';
import { TALLY_TEMPLATE_CARD_COUNT, extraTallyCardSlots, retargetTallySlotName } from '../../core/systems/TallyCardSlots';
import { services } from '../../core/managers/ServiceLoader';
import { activeBattlePhoneFrame, canvasNodeOf, moveToPhoneRect, watchBattlePhoneFrame, type BattlePhoneFrame } from '../core/BattlePhoneFrame';
import { phoneTallyRects } from '../../core/systems/BattlePhoneLayout';
import { CardTextLayer } from './CardTextLayer';
import { loadSpriteWithRetry } from './SpriteLoadRetry';
import { applyTallyGlow, applyTallySliced, fitTallyFrame, loadTallyCardTheme, loadTallyThemeFrame, toTallyColor as toColor } from './TallyCardPainter';
import { applyTallyPhoneFace, clearTallyPhoneFace, setTallyPhoneSeal } from './TallyPhoneFace';
import { CompositePanel } from '../core/CompositePanel';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { UI_EVENTS } from '../core/UIEvents';
import { tallyStatusKey, type DeployShortfall } from '../../core/systems/SortieDeployScripts';
import { emitDeployDragDebug, isCardTap } from './DeployDragDebug';
import { logBattleUIPosition } from './BattleUIDiag';
import { TroopTypeBadge } from '../shared/TroopTypeBadge';
import { TallyOverviewPortraitView, type TallyOverviewEntry } from './TallyOverviewPortraitView';
import { redrawIfDrawKeyChanged } from './ShortBandRedraw';
import { BATTLE_CAPSULE_FRAME, paintBoxSprite, peekBattleBoxFrame } from './BattleBoxSprite';
import {
    buildTallyCardFaceB,
    resolveTallyStarLevel,
    resolveTallyTier,
    tallyFrameTierOfCard,
    TallyCardFaceB,
    TallyCardTheme,
    validateTallyCardTheme,
    withTallyCardTextFallback,
    Rgba,
} from '../../core/systems/TallyCardStyle';
import { resolveTallyDeployBadges, type TallyBadgeTone } from '../../core/systems/TallyCardDeployBadge';
import { isTallyCardPendingEffect } from '../shared/TallyPendingEffect';
import { battleUnitLabel } from '../../battle/shared/BattleLogLabel';
import { localizeTallyCard } from '../../battle/shared/TallyCardLabel';
import { battleTr } from '../../core/managers/BattleTr';
import { TALLY_RAINBOW_TICK_SEC, tallyRainbowTint, type TallyFrameTierTheme } from '../../core/systems/TallyFrameTier';
import {
    CARD_SELECTED_SCALE,
    CARD_LONG_PRESS_SEC,
    TallyCardPressController,
    type CardPressAction,
} from '../../core/systems/TallyCardPress';
import { placeTallyPeek, type TallyPeekBounds } from '../../core/systems/TallyPeekLayout';
import { buildTallyPeek, tallyEffectText, tallyShortBadgeOf, type TallyPeekContent } from '../../core/systems/TallyCardPeek';
import { setNeedDeployHintPeekSuppressed } from './NeedDeployHintComposite';
import { TALLY_COLUMN_MAX_WIDTH, TALLY_COLUMN_MIN_WIDTH, TALLY_GRAIN_COST_RGBA, tallyCardHeightFor, tallyRarityRightInset, tallyShortBadgeWidth } from '../../core/systems/TallyPanelLayout';

const { ccclass } = _decorator;

const UNIT_TYPE_BADGES: Record<string, { icon: string; color: Color }> = {
    cavalry:  { icon: 'CV', color: new Color(212, 175, 55, 255) },
    infantry: { icon: 'IN', color: new Color(58, 143, 217, 255) },
    archer:   { icon: 'AR', color: new Color(155, 109, 255, 255) },
    shield:   { icon: 'SH', color: new Color(136, 136, 136, 255) },
    pikeman:  { icon: 'PK', color: new Color(46, 204, 113, 255) },
    engineer: { icon: 'EN', color: new Color(224, 140, 60, 255) },
    medic:    { icon: 'MD', color: new Color(86, 204, 242, 255) },
    navy:     { icon: 'NV', color: new Color(52, 152, 219, 255) },
};

const DEFAULT_BADGE_DEF = { icon: '？', color: new Color(220, 220, 220, 255) };
const TALLY_CARD_ART_FALLBACK_PATH = 'ui/tiger-tally/card-art/troops/spriteFrame';

/**
 * 卡上文字改點陣快取（PROG-2-9714）：畫好的字打包進動態圖集，與同在圖集內的底板圖合成同一批繪製。
 * 原本每個文字各自一張貼圖、又夾在底板圖之間，每張卡要 12 次繪製、整個面板 48 次。
 * 不用 CHAR：字元圖集是全專案共用的稀缺預算，中文會撐爆（見 LabelCjkCache）。
 * 必須在字串與 SHRINK 設好之後才切：切換快取模式會立刻重排，空字串時節點會被縮成極窄（同 UnitRenderer 徽章）。
 * Unity 對照：把 TMP 文字烘成 Sprite Atlas 裡的圖，讓 UI Batcher 能跟底圖合批。
 */
function useBitmapCacheForCardLabels(cardNode: Node): void {
    for (const label of cardNode.getComponentsInChildren(Label)) {
        if (label.cacheMode === Label.CacheMode.NONE) label.cacheMode = Label.CacheMode.BITMAP;
    }
}
/** 費用章：夠付綠、缺紅（doc_spec_1341 §4） */
const DEPLOY_OK_COLOR = new Color(120, 224, 130, 255);
const DEPLOY_SHORT_COLOR = new Color(255, 104, 90, 255);
const GRAIN_COST_COLOR = new Color(TALLY_GRAIN_COST_RGBA[0], TALLY_GRAIN_COST_RGBA[1], TALLY_GRAIN_COST_RGBA[2], TALLY_GRAIN_COST_RGBA[3]);
/** Graphics 上次重畫時的幾何鍵。兵糧每次變動都會整批重刷，幾何沒變就不 clear 重畫（PROG-2-10697；缺口徽章與快覽底板共用） */
const _drawKeys = new WeakMap<Graphics, string>();
/** 兵字 Label 上次量寬時的字串；字沒變就不再 updateRenderData（新節點是新 Label，自動重量） */
const _troopMeasuredText = new WeakMap<Label, string>();
/** 缺口徽章：直徑（設計單位）、底色（紅）與描邊；半個徽章探出卡片右上角 */
const SHORT_BADGE_SIZE = 26;
const SHORT_BADGE_FILL = new Color(214, 48, 40, 255);
const SHORT_BADGE_STROKE = new Color(255, 232, 224, 255);
/** 長按快覽面板：寬為卡寬倍率（規格 1.2~1.5 倍取 1.3）、內距、滑出秒數（規格 0.3s ease-out） */
const PEEK_WIDTH_RATIO = 1.3;
const PEEK_PAD = 10;
/** 快覽與卡片的間距（設計單位） */
const PEEK_GAP = 8;
const PEEK_SLIDE_SEC = 0.3;
const PEEK_SLIDE_DIST = 24;
/** Selected 浮起／放回的 tween 秒數 */
const FLOAT_SEC = 0.08;
/** 狀態小標：第一枚右緣與卡右緣的距離，留給右上角的稀有度字樣（品階字佔右側 12～60，PROG-2-10583） */
const STATE_TAG_RARITY_INSET = 66;
/** 狀態小標最多同時顯示幾枚（第三列起會壓到共鳴字樣） */
const STATE_TAG_MAX_SHOWN = 2;
/** 卡圖當背景層的基礎暗化（乘色），讓前景文字讀得清楚 */
const ART_BASE_SHADE = 150;
/** 卡面與快覽共用的文字查詢：語系表未載入時退 zh-TW 預設 */
const tallyText = withTallyCardTextFallback((k, ...a) => services().i18n.t(k, ...a));

import { TallyCardData } from '../../shared/TallyCardContract';

import { guardTicketApplies, withDefenseGuideFallback } from '../../core/systems/DefenseGuide';
export type { TallyCardData } from '../../shared/TallyCardContract';

interface PressHandlers {
    start: (ev: EventTouch) => void;
    move: (ev: EventTouch) => void;
    end: (ev: EventTouch) => void;
    cancel: (ev: EventTouch) => void;
}

/** 直屏虎符總覽：戰場列與編制頁共用；statusOf 由呼叫端給（沒有出牌狀態時傳回 null）。回傳的 view 由呼叫端保管。 */
export function openTallyOverview(
    canvas: Node,
    cards: readonly TallyCardData[],
    statusOf: (data: TallyCardData) => DeployShortfall | null,
    onClosed: () => void,
): Promise<TallyOverviewPortraitView | null> {
    return loadTallyCardTheme().then((theme) => {
        if (!canvas.isValid) return null;
        const entries = cards.map((data): TallyOverviewEntry => {
            const face = buildTallyCardFaceB({ ...localizeTallyCard(data, battleTr), pendingEffect: isTallyCardPendingEffect(data) }, tallyText);
            return {
                data,
                face,
                accent: theme ? toColor(theme.frameTiers[tallyFrameTierOfCard(theme, face)].accent) : GRAIN_COST_COLOR,
                shortText: tallyShortBadgeOf(statusOf(data), tallyText)?.text ?? '',
                peek: () => tallyPeekContentOf(data, statusOf(data)),
            };
        });
        return new TallyOverviewPortraitView(canvas, entries, onClosed);
    });
}

/** 長按快覽的內容（戰場列與總覽共用） */
function tallyPeekContentOf(data: TallyCardData, status: DeployShortfall | null): TallyPeekContent {
    return buildTallyPeek({
        name: battleUnitLabel(data.unitType, data.unitName, battleTr),
        unitType: data.unitType,
        tier: resolveTallyTier(data),
        starLevel: resolveTallyStarLevel(data),
        shortfall: status,
        effectText: tallyEffectText(localizeTallyCard(data, battleTr)),
        pending: isTallyCardPendingEffect(data),
    }, tallyText);
}

@ccclass('TigerTallyComposite')
export class TigerTallyComposite extends CompositePanel {
    private _templateBinder: UITemplateBinder | null = null;
    private _cards: TallyCardData[] = [];
    private _guardTicketType: string | null = null;
    /** 各兵種目前派不派得出去與缺口（doc_spec_1341）；沒有出征帳本時為空 */
    private _deployStatus: Readonly<Record<string, DeployShortfall>> = {};
    private _cardNodes: Node[] = [];
    /** 版面模板沒有的卡槽（第 5 張起）：以第 4 張複製，名稱已換成新槽號；依名稱查找 */
    private readonly _extraNodes = new Map<string, Node>();
    /** 第 4 張卡的原型（未加入場景）；卡片超過模板數時從這裡複製 */
    private _cardPrototype: Node | null = null;
    /** 目前成立的虎符 Set 成員 id；卡的 tallyTemplateId 在內就掛「套裝羈絆」小標 */
    private _setActiveTemplateIds: ReadonlySet<string> = new Set();
    /** 精銳名額滿時是否改產普通小兵（規則待裁決，預設不顯示降級小標） */
    private _downgradeAllowed = false;
    private _isMounted = false;
    private readonly _cardLoadSeq: number[] = [];
    /** 各卡的按壓監聽（開始／移動／放開／中斷），重畫卡片時要先拔掉舊的（PROG-2-9390） */
    private readonly _cardPressHandlers: Array<PressHandlers | null> = [];
    /** 各卡目前的按壓狀態（純邏輯控制器，PROG-2-10881）；計時回呼仍由元件保管 */
    private readonly _press = new TallyCardPressController(4);
    private readonly _pressTimers: Array<(() => void) | null> = [];
    /** 長按快覽面板：全列只建一個、重用 */
    private _peekNode: Node | null = null;
    private readonly _warnedFallbacks = new Set<string>();
    /** 結束回合被擋的輕閃動畫（PROG-2-10812） */
    private _flashTween: Tween<Node> | null = null;
    /** 彩階卡（共用框圖乘色）：slot -> 亮度；單一低頻計時器統一換色，不增節點（PROG-2-11007） */
    private readonly _rainbowSlots = new Map<number, number>();
    private _rainbowElapsed = 0;
    private _rainbowTicking = false;

    /** 卡面文字搬到共用文字層（每張卡一個 CardTextLayer；文字層在所有卡之後，避免文字打斷合批） */
    private readonly _cardText = new Map<Node, CardTextLayer>();
    private _textLayer: Node | null = null;

    /** 圖片重試：離場後為 true，之後不再呼叫 load */
    private _spriteRetryDisposed = false;
    /** 圖片重試：進行中的等待（id -> 提早結束的函式），離場時一次結束 */
    private readonly _spriteRetryWaits = new Map<number, () => void>();
    private _spriteRetrySeq = 0;

    /** 文字層：放在卡列的父節點最上面（所有卡之後）；只建一個，重用 */
    private _ensureTextLayer(): Node | null {
        const host = this._cardNodes[0]?.parent?.parent ?? null;
        if (!host) return null;
        if (!this._textLayer || !this._textLayer.isValid) this._textLayer = new Node('TallyCardTextLayer');
        if (this._textLayer.parent !== host) host.addChild(this._textLayer);
        this._textLayer.setSiblingIndex(host.children.length - 1);
        return this._textLayer;
    }

    private _attachAllCardText(): void {
        const layer = this._ensureTextLayer();
        if (!layer) return;
        for (const card of this._cardNodes) this._attachOneCardText(card);
    }

    private _attachOneCardText(card: Node): void {
        const layer = this._ensureTextLayer();
        if (!layer || !card.isValid) return;
        let text = this._cardText.get(card);
        if (!text) { text = new CardTextLayer(); this._cardText.set(card, text); }
        text.attach(card, layer, this._maskOf(card));
    }

    /** 卡的停用遮罩（DisabledMask{slot}）；遮罩蓋住的文字要跟著暗化 */
    private _maskOf(card: Node): Node | null {
        const slot = this._cardNodes.indexOf(card) + 1;
        return slot > 0 ? this._slotNode(`DisabledMask${slot}`) : null;
    }

    private _detachAllCardText(): void {
        for (const text of this._cardText.values()) text.detach();
    }

    /** 重排版、換版面、卡片內容重建等會動到文字的操作：先搬回卡上，做完再搬到文字層 */
    private _cardTextDepth = 0;
    private _withCardText(fn: () => void): void {
        // 巢狀呼叫（例如 populate 內又觸發 enforce）只由最外層搬移，避免中途搬回又搬去
        const outer = this._cardTextDepth === 0;
        this._cardTextDepth++;
        if (outer) this._detachAllCardText();
        try { fn(); } finally {
            this._cardTextDepth--;
            if (outer) this._attachAllCardText();
        }
    }

    protected lateUpdate(): void {
        for (const text of this._cardText.values()) text.sync();
    }

    async onLoad(): Promise<void> {
        services().initialize(this.node);
        await this.mount();
    }

    protected onDestroy(): void {
        this._cancelSpriteRetries();
        for (let i = 0; i < this._pressTimers.length; i++) this._clearPressTimer(i);
        this._press.dispose();
        this._peekNode?.destroy();
        this._peekNode = null;
        this._cardPrototype?.destroy();
        this._cardPrototype = null;
        this._extraNodes.clear();
        this._flashTween?.stop();
        this._flashTween = null;
        this._rainbowSlots.clear();
        this._syncRainbowTimer();
        // 與 mount 成對解除視窗尺寸監聽
        view.off('canvas-resize', this._onCanvasResize, this);
        this._unwatchPhone?.();
        this._unwatchPhone = null;
        this._detachAllCardText();
        this._cardText.clear();
        this._textLayer?.destroy();
        this._textLayer = null;
        this.unmount();
        this._isMounted = false;
    }

    /** 結束回合被擋：兵種卡列輕閃兩下（PROG-2-10812）；重用既有根節點，不另建節點 */
    public flashAttention(): void {
        const root = this.node.children[0] ?? this.node;
        if (!root.isValid) return;
        this._flashTween?.stop();
        root.setScale(1, 1, 1);
        this._flashTween = tween(root)
            .to(0.12, { scale: new Vec3(1.05, 1.05, 1) })
            .to(0.12, { scale: new Vec3(1, 1, 1) })
            .to(0.12, { scale: new Vec3(1.05, 1.05, 1) })
            .to(0.12, { scale: new Vec3(1, 1, 1) })
            .start();
    }

    public async mount(): Promise<void> {
        if (this._isMounted) return;
        try {
            UCUFLogger.info(LogCategory.UI, '[TigerTallyComposite] mount() start — node:', this.node.name, 'parent:', this.node.parent?.name);
            await super.mount('tiger-tally-screen');
            this._isMounted = true;
            // 版面（spec）在 buildScreen 之後才寫入卡片高度，掛載完成後要再撐一次觸控下限（PROG-2-10474）
            for (const card of this._cardNodes) this._enforceCardTouchMin(card);
            // 轉向後版面會覆寫卡片高度，監聽視窗尺寸變動重排（不可重複註冊）
            view.off('canvas-resize', this._onCanvasResize, this);
            view.on('canvas-resize', this._onCanvasResize, this);
            this._unwatchPhone ??= watchBattlePhoneFrame((changed) => this._onPhoneFrame(changed));
            // 診斷：mount 完成後記錄位置資訊
            const root = this.node.children[0];
            if (root) {
                logBattleUIPosition('TigerTallyComposite', root);
            }
        } catch (e) {
            UCUFLogger.warn(LogCategory.UI, '[TigerTallyComposite] mount failed', e);
            this._isMounted = true;
        }
    }

    /** 視窗尺寸變動（轉向）：版面 Widget 下一拍才對齊，延後 0 秒再重排卡面（PROG-2-10474） */
    private _onCanvasResize(): void {
        this.unschedule(this._runCanvasResize);
        this.scheduleOnce(this._runCanvasResize, 0);
    }

    private readonly _runCanvasResize = (): void => {
        if (!this.isValid || !this._isMounted) return;
        this._populateCards();
    };

    private _unwatchPhone: (() => void) | null = null;
    /** 目前卡片是否停在手機格位上（離開手機尺寸時要還原） */
    private _onPhoneSlots = false;

    private _onPhoneFrame(changed: boolean): void {
        this._withCardText(() => this._onPhoneFrameInner(changed));
    }

    private _onPhoneFrameInner(changed: boolean): void {
        if (!this.isValid || !this._isMounted) return;
        if (changed) { this._populateCards(); return; }
        // 欄位的 Widget 重新對齊時會把整列帶走，發現位置跑掉就擺回去
        const phone = activeBattlePhoneFrame();
        if (phone) this._cardNodes.forEach((card) => { if (card.active) this._placePhoneCard(card, phone); });
    }

    /** 手機格位：改內容尺寸而不是縮放（按住浮起的動畫會把縮放寫回 1）；回傳尺寸有沒有變 */
    private _placePhoneCard(cardNode: Node, phone: BattlePhoneFrame): boolean {
        const ui = cardNode.getComponent(UITransform);
        const canvas = canvasNodeOf(this.node);
        const slot = phoneTallyRects(phone.layout, Math.max(4, this._cards.length))[this._cardNodes.indexOf(cardNode)];
        if (!ui || !canvas || !slot) return false;
        const column = cardNode.parent?.getComponent(Layout);
        if (column?.enabled) column.enabled = false;
        this._onPhoneSlots = true;
        const w = slot.w * phone.unitsPerPx;
        const h = slot.h * phone.unitsPerPx;
        const resized = Math.abs(ui.width - w) > 0.5 || Math.abs(ui.height - h) > 0.5;
        if (resized) ui.setContentSize(w, h);
        moveToPhoneRect(cardNode, phone, slot, canvas);
        return resized;
    }

    private _leavePhoneSlots(): void {
        this._onPhoneSlots = false;
        for (const card of this._cardNodes) {
            clearTallyPhoneFace(card);
            const widget = card.getComponent(Widget);
            if (widget) widget.enabled = true;
            const column = card.parent?.getComponent(Layout);
            if (column) column.enabled = true;
        }
    }

    private _applyPhoneFace(cardNode: Node, data: TallyCardData): void {
        const phone = activeBattlePhoneFrame();
        if (!phone) return;
        const status = this._statusOf(data);
        applyTallyPhoneFace(cardNode, phone.unitsPerPx, {
            unitType: data.unitType,
            name: battleUnitLabel(data.unitType, data.unitName, battleTr),
            troops: status ? { need: status.troops.need, gap: status.troops.gap, plain: status.plain === true } : null,
            food: status ? { need: status.food.need, gap: status.food.gap } : null,
            badge: tallyShortBadgeOf(status, tallyText)?.text ?? null,
            blocked: !!data.isDisabled || !!data.deployLock || (status !== null && status.kind !== 'ok'),
        });
        const face = buildTallyCardFaceB({ ...localizeTallyCard(data, battleTr), pendingEffect: isTallyCardPendingEffect(data) }, tallyText);
        void loadTallyCardTheme().then((theme) => {
            const frame = theme?.frameTiers[tallyFrameTierOfCard(theme, face)].frame;
            if (frame) void setTallyPhoneSeal(cardNode, frame.replace('tally_frame_', 'tally_seal_'));
        });
    }

    public setCards(cards: TallyCardData[]): void {
        this._cards = cards;
        this._populateCards();
    }

    /** 守城保底券（PROG-2-10041）：持券兵種（null＝沒券）；符合的卡面顯示「保」小標，文字走 i18n */
    public setGuardTicket(unitType: string | null): void {
        this._guardTicketType = unitType;
        this._populateCards();
    }

    /** 卡槽查找：模板綁定優先，沒有就找複製出來的（第 5 張起） */
    private _slotNode(name: string): Node | null {
        return this._templateBinder?.getNode(name) ?? this._extraNodes.get(name) ?? null;
    }

    private _slotSprite(name: string): Sprite | null {
        return this._templateBinder?.getSprite(name) ?? this._extraNodes.get(name)?.getComponent(Sprite) ?? null;
    }

    /** 灰態遮罩排在框圖之上、文字之下（PROG-2-10881） */
    private _orderCardMask(card: Node, slot: number): void {
        const brushed = card.getChildByName(`FrameBrushed${slot}`);
        const mask = this._slotNode(`DisabledMask${slot}`);
        if (brushed && mask) mask.setSiblingIndex(brushed.getSiblingIndex() + 1);
    }

    /**
     * 卡槽不夠時以原型複製（只增不減；多出的槽隱藏、不銷毀，之後重用）。
     * 版面模板只畫 4 張，超過的卡以第 4 張為原型複製，子節點名稱一併換成新槽號。
     */
    private _ensureCardSlots(cardCount: number): void {
        const parent = this._cardNodes[TALLY_TEMPLATE_CARD_COUNT - 1]?.parent;
        if (!this._cardPrototype || !parent) return;
        const extra = extraTallyCardSlots(cardCount, this._cardNodes.length);
        for (let n = 0; n < extra; n++) {
            const slot = this._cardNodes.length + 1;
            const card = instantiate(this._cardPrototype);
            this._retargetSubtree(card, TALLY_TEMPLATE_CARD_COUNT, slot);
            parent.addChild(card);
            card.setSiblingIndex(this._cardNodes[this._cardNodes.length - 1].getSiblingIndex() + 1);
            this._cardNodes.push(card);
            this._cardLoadSeq.push(0);
            this._cardPressHandlers.push(null);
            this._pressTimers.push(null);
            this._orderCardMask(card, slot);
            this._enforceCardTouchMin(card);
        }
    }

    /** 複製後把整棵子樹的槽號從 fromSlot 改成 toSlot，並登錄到查找表 */
    private _retargetSubtree(node: Node, fromSlot: number, toSlot: number): void {
        const before = node.name;
        const after = retargetTallySlotName(before, fromSlot, toSlot);
        node.name = after;
        if (after !== before) this._extraNodes.set(after, node);
        for (const child of node.children) this._retargetSubtree(child, fromSlot, toSlot);
    }

    /** 卡面「保」小標：模板有 GuardTicketBadge{slot} 就用，否則在卡右上角以錨點（相對比例）建一個，不寫死座標 */
    private _applyGuardTicketBadge(cardNode: Node, slot: number, data: TallyCardData): void {
        const name = `GuardTicketBadge${slot}`;
        let badge = this._slotNode(name) ?? cardNode.getChildByName(name);
        const show = !data.militia && guardTicketApplies(this._guardTicketType, data.unitType);
        if (!badge && !show) return;
        if (!badge) {
            badge = new Node(name);
            badge.layer = cardNode.layer;
            badge.addComponent(UITransform).setContentSize(40, 28);
            const label = badge.addComponent(Label);
            label.fontSize = 22;
            label.lineHeight = 26;
            label.isBold = true;
            label.overflow = Label.Overflow.SHRINK;
            label.color = new Color(255, 214, 90, 255);
            const widget = badge.addComponent(Widget);
            widget.isAlignTop = true;
            widget.isAlignRight = true;
            widget.isAbsoluteTop = false;
            widget.isAbsoluteRight = false;
            widget.top = 0.5;
            widget.right = 0.24;
            cardNode.addChild(badge);
        }
        const label = badge.getComponent(Label);
        if (label) label.string = withDefenseGuideFallback((k, ...a) => services().i18n.t(k, ...a))('ui.battle.defense.guard_badge');
        badge.setSiblingIndex(cardNode.children.length - 1);
        badge.active = show;
    }

    /**
     * 各兵種的出牌狀態（doc_spec_1341 §4）：兵／糧費用章夠付綠、缺紅；缺資源的卡灰化並蓋紅色缺額帶。
     * 戰場橋接層每次兵力、糧草變動後呼叫；傳空物件代表沒有出征帳本，費用章與缺額帶全部收起。
     */
    public setDeployStatus(status: Readonly<Record<string, DeployShortfall>>): void {
        this._deployStatus = status;
        this._reapplyStatus();
    }

    /** 這張卡目前的出牌狀態：虎符卡讀自己品階那一格（含改派普通兵），一般兵種卡讀兵種格 */
    private _statusOf(data: TallyCardData): DeployShortfall | null {
        if (data.militia) return this._deployStatus.militia ?? null;
        const tally = data.tacticId ? this._deployStatus[tallyStatusKey(data.unitType, resolveTallyTier(data))] : undefined;
        return tally ?? this._deployStatus[data.unitType] ?? null;
    }

    /** 套裝羈絆成立的成員 id（戰場端每次場上變動後送入）；空集合＝全部收起 */
    public setActiveSetMembers(templateIds: Iterable<string>): void {
        this._setActiveTemplateIds = new Set(templateIds);
        this._reapplyStatus();
    }

    /** 規則允許降級時開啟（目前預設關，待 PM 裁決） */
    public setDowngradeAllowed(allowed: boolean): void {
        this._downgradeAllowed = allowed;
        this._reapplyStatus();
    }

    private _reapplyStatus(): void {
        this._withCardText(() => this._reapplyStatusInner());
    }

    private _reapplyStatusInner(): void {
        for (let i = 0; i < this._cardNodes.length; i++) {
            const data = this._cards[i];
            if (data && this._cardNodes[i].active) this._applyDeployStatus(this._cardNodes[i], i + 1, data);
        }
    }

    /** 實跑檢查用：某張卡目前顯示的狀態小標文字 */
    public readStateTags(slot: number): string[] {
        const card = this._cardNodes[slot - 1];
        const root = card?.getChildByName(`StateTags${slot}`);
        if (!root?.active) return [];
        return root.children.filter((n) => n.active).map((n) => n.getComponent(Label)?.string ?? '');
    }

    /**
     * 卡面狀態小標（規格 §2.2：糧草不足／Cap Full／將降級／Set Active／Locked）。
     * 掛在卡右上角（名稱在左上、稀有度在最右）：第一枚在稀有度左側同一列，第二枚在其下方靠右，
     * 以 Widget 貼邊錨定（不寫死像素座標）；最多顯示兩枚（再下面是共鳴字樣），沒有狀態時整組收起。
     */
    private _applyStateTags(cardNode: Node, slot: number, data: TallyCardData): void {
        const t = (k: string, ...a: string[]): string => services().i18n.t(k, ...a);
        const result = resolveTallyDeployBadges({
            shortfall: this._statusOf(data),
            downgradeAllowed: this._downgradeAllowed,
            setActive: !!data.tallyTemplateId && this._setActiveTemplateIds.has(data.tallyTemplateId),
            lockReason: data.deployLock ?? null,
        });
        const rootName = `StateTags${slot}`;
        let root = cardNode.getChildByName(rootName);
        if (result.tags.length === 0) {
            if (root) root.active = false;
            return;
        }
        if (!root) {
            root = new Node(rootName);
            root.layer = cardNode.layer;
            root.addComponent(UITransform).setAnchorPoint(1, 1);
            const widget = root.addComponent(Widget);
            widget.isAlignTop = widget.isAlignRight = true;
            widget.top = 4;
            widget.right = STATE_TAG_RARITY_INSET;
            cardNode.addChild(root);
        }
        const TONES: Record<TallyBadgeTone, Color> = {
            danger: new Color(255, 120, 104, 255),
            warn: new Color(255, 196, 92, 255),
            info: new Color(140, 210, 255, 255),
            gold: new Color(232, 200, 110, 255),
            muted: new Color(190, 190, 200, 255),
        };
        const lineH = 20;
        const lines = result.tags.slice(0, STATE_TAG_MAX_SHOWN).map((tag) => (tag.state === 'Downgrade'
            ? `${t(tag.key)}：${t('ui.tally.state.downgrade_to')}` : tag.state === 'Locked' ? `🔒 ${t(tag.key)}` : t(tag.key)));
        // 小標池：夠用就重用、不夠才補，不每次重建（手機記憶體）
        while (root.children.length < lines.length) {
            const n = new Node(`Tag${root.children.length}`);
            n.layer = cardNode.layer;
            n.addComponent(UITransform).setAnchorPoint(1, 1);
            const label = n.addComponent(Label);
            label.fontSize = 14;
            label.lineHeight = lineH;
            label.isBold = true;
            label.overflow = Label.Overflow.NONE;
            label.horizontalAlign = Label.HorizontalAlign.RIGHT;
            label.enableOutline = true;
            label.outlineColor = new Color(0, 0, 0, 230);
            label.outlineWidth = 2;
            root.addChild(n);
        }
        root.children.forEach((n, i) => {
            n.active = i < lines.length;
            if (i >= lines.length) return;
            const label = n.getComponent(Label)!;
            label.string = lines[i];
            label.color = TONES[result.tags[i].tone];
            n.setPosition(i === 0 ? 0 : STATE_TAG_RARITY_INSET - 4, -i * lineH, 0); // 第二枚列已無稀有度，靠卡右緣
        });
        root.getComponent(UITransform)!.setContentSize(120, lines.length * lineH);
        root.active = true;
        root.setSiblingIndex(cardNode.children.length - 1);
    }

    /** 實跑檢查用：某張卡目前的費用章與缺口徽章文字 */
    public readDeployChips(slot: number): { troops: string; food: string; band: string[]; grayed: boolean } | null {
        const card = this._cardNodes[slot - 1];
        const troops = card?.getChildByName(`TroopCost${slot}`);
        if (!troops?.active) return null;
        const badge = card.getChildByName(`ShortBadge${slot}`);
        return {
            troops: troops.getComponent(Label)?.string ?? '',
            food: this._slotNode(`CostBadge${slot}`)?.getComponent(Label)?.string ?? '',
            /** 缺口徽章上的字（沒缺就是空陣列；舊名 band 保留給實跑檢查腳本） */
            band: badge?.active ? badge.getComponentsInChildren(Label).filter((l) => l.node.active).map((l) => l.string) : [],
            grayed: !!this._slotNode(`DisabledMask${slot}`)?.active,
        };
    }

    private _applyDeployStatus(cardNode: Node, slot: number, data: TallyCardData): void {
        this._applyDeployStatusBody(cardNode, slot, data);
        this._applyStateTags(cardNode, slot, data);
        // 鎖定卡一律灰態（規格 Locked）
        if (data.deployLock) {
            const mask = this._slotNode(`DisabledMask${slot}`);
            if (mask) mask.active = true;
        }
        this._applyPhoneFace(cardNode, data);
    }

    private _applyDeployStatusBody(cardNode: Node, slot: number, data: TallyCardData): void {
        const status = this._statusOf(data);
        const t = (k: string, ...a: string[]): string => services().i18n.t(k, ...a);
        const foodLabel = this._slotNode(`CostBadge${slot}`)?.getComponent(Label) ?? null;
        const troopName = `TroopCost${slot}`;
        let troopNode = cardNode.getChildByName(troopName);
        // 底列留給兵／糧兩枚費用章；共鳴字樣讓到上一列（右側原本是空的），兩邊才不會疊在一起
        const resonanceWidget = this._slotNode(`ResonanceLabel${slot}`)?.getComponent(Widget) ?? null;
        if (resonanceWidget) {
            resonanceWidget.bottom = status ? 8 + 26 : 8;
            resonanceWidget.updateAlignment();
        }
        if (!status) {
            if (troopNode) troopNode.active = false;
            if (foodLabel) foodLabel.color = GRAIN_COST_COLOR;
            this._applyShortBadge(cardNode, slot, null);
            return;
        }
        const tone = (gap: number): Color => (gap > 0 ? DEPLOY_SHORT_COLOR : DEPLOY_OK_COLOR);
        if (!troopNode) {
            troopNode = new Node(troopName);
            troopNode.layer = cardNode.layer;
            troopNode.addComponent(UITransform).setAnchorPoint(0, 0.5);
            const label = troopNode.addComponent(Label);
            label.fontSize = 18;
            label.lineHeight = 22;
            label.isBold = true;
            label.overflow = Label.Overflow.NONE;
            label.horizontalAlign = Label.HorizontalAlign.LEFT;
            label.enableOutline = true;
            label.outlineColor = new Color(0, 0, 0, 220);
            label.outlineWidth = 2;
            cardNode.addChild(troopNode);
        }
        const troopsLabel = troopNode.getComponent(Label)!;
        const troopsText = t(status.plain ? 'battle.deploy.cost.plain_troops' : 'battle.deploy.cost.troops', String(status.troops.need));
        // 只有字串真的改變才寫入；顏色同理（避免每次刷新都重畫文字）
        if (troopsLabel.string !== troopsText) troopsLabel.string = troopsText;
        const troopsTone = tone(status.troops.gap);
        if (!troopsLabel.color.equals(troopsTone)) troopsLabel.color = troopsTone;
        troopNode.active = true;
        const cardUi = cardNode.getComponent(UITransform);
        const cw = cardUi?.width ?? 224;
        const ch = cardUi?.height ?? 111;
        troopNode.setPosition(-cw / 2 + 14, -ch / 2 + 20, 0);
        troopNode.setSiblingIndex(cardNode.children.length - 1);
        if (foodLabel) {
            foodLabel.string = t('battle.deploy.cost.food', String(status.food.need));
            // 糧耗字色：規格鮮黃高亮；缺糧仍改紅，保留出征不足的狀態提示
            foodLabel.color = status.food.gap > 0 ? DEPLOY_SHORT_COLOR : GRAIN_COST_COLOR;
            foodLabel.fontSize = 18;
            foodLabel.overflow = Label.Overflow.NONE;
            // 費用章並排：糧章貼在兵章右邊（兵章寬度依字數而變）
            // 量寬只在兵字實際改變時做一次（節點重建時 Label 是新物件，自然重新量）
            if (_troopMeasuredText.get(troopsLabel) !== troopsText) {
                troopsLabel.updateRenderData(true);
                _troopMeasuredText.set(troopsLabel, troopsText);
            }
            const widget = foodLabel.node.getComponent(Widget);
            if (widget) {
                widget.left = 14 + troopNode.getComponent(UITransform)!.width + 8;
                widget.updateAlignment();
            }
        }
        const mask = this._slotNode(`DisabledMask${slot}`);
        const short = status.kind !== 'ok';
        if (mask && short) mask.active = true;
        else if (mask && !data.isDisabled) mask.active = false;
        this._applyShortBadge(cardNode, slot, status);
    }

    /**
     * 缺口徽章（PROG-2-10881）：卡面灰化後，右上角探出一枚紅色圓徽章，只放缺口數字（兵優先，其次糧；場上已滿放單字）。
     * 取代原本蓋住卡名的整條紅帶；節點與 Graphics 每張卡只建一次，幾何不變不重畫，之後只切 active 與文字。
     */
    private _applyShortBadge(cardNode: Node, slot: number, status: DeployShortfall | null): void {
        const name = `ShortBadge${slot}`;
        let badge = cardNode.getChildByName(name);
        const info = tallyShortBadgeOf(status, tallyText);
        // 膠囊寬度依文字而定；品階字右側讓出實際徽章寬度（PROG-2-10881 後的版面修正，PROG-2-12691 改膠囊）
        const badgeW = info ? tallyShortBadgeWidth(info.text, SHORT_BADGE_SIZE) : SHORT_BADGE_SIZE;
        const rarityWidget = this._slotNode(`RarityLabel${slot}`)?.getComponent(Widget) ?? null;
        if (rarityWidget) {
            rarityWidget.right = tallyRarityRightInset(badgeW, info !== null, SHORT_BADGE_SIZE);
            rarityWidget.updateAlignment();
        }
        if (!info) {
            if (badge) badge.active = false;
            return;
        }
        if (!badge) {
            badge = new Node(name);
            badge.layer = cardNode.layer;
            badge.addComponent(UITransform).setContentSize(SHORT_BADGE_SIZE, SHORT_BADGE_SIZE);
            badge.addComponent(Graphics);
            const widget = badge.addComponent(Widget);
            widget.isAlignTop = widget.isAlignRight = true;
            widget.top = -SHORT_BADGE_SIZE / 4;
            widget.right = -SHORT_BADGE_SIZE / 4;
            const textNode = new Node('Text');
            textNode.layer = cardNode.layer;
            textNode.addComponent(UITransform);
            const label = textNode.addComponent(Label);
            label.fontSize = 15;
            label.lineHeight = 18;
            label.isBold = true;
            label.color = new Color(255, 255, 255, 255);
            label.overflow = Label.Overflow.SHRINK;
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            label.verticalAlign = Label.VerticalAlign.CENTER;
            badge.addChild(textNode);
            cardNode.addChild(badge);
        }
        // 膠囊：寬度隨文字變，高度不變；幾何鍵（寬）沒變就不重畫
        badge.getComponent(UITransform)!.setContentSize(badgeW, SHORT_BADGE_SIZE);
        const textNode = badge.getChildByName('Text');
        textNode?.getComponent(UITransform)?.setContentSize(badgeW, SHORT_BADGE_SIZE);
        // 圖集膠囊（邊色、描邊已烘進圖內，外擴 1px 描邊）；圖沒載到就退回 Graphics
        const capsule = peekBattleBoxFrame(BATTLE_CAPSULE_FRAME);
        if (paintBoxSprite(badge, 'Capsule', capsule, new Color(255, 255, 255, 255), badgeW + 2, SHORT_BADGE_SIZE + 2, 0, 0, true, 0)) {
            badge.getComponent(Graphics)!.clear();
        } else {
            redrawIfDrawKeyChanged(_drawKeys, badge.getComponent(Graphics)!, `capsule${badgeW}`, (g) => {
                g.fillColor = SHORT_BADGE_FILL;
                g.strokeColor = SHORT_BADGE_STROKE;
                g.lineWidth = 2;
                g.roundRect(-badgeW / 2, -SHORT_BADGE_SIZE / 2, badgeW, SHORT_BADGE_SIZE, SHORT_BADGE_SIZE / 2);
                g.fill();
                g.stroke();
            });
        }
        badge.getComponent(Widget)?.updateAlignment();
        const label = textNode?.getComponent(Label);
        if (label) label.string = info.text;
        badge.active = true;
        badge.setSiblingIndex(cardNode.children.length - 1);
    }

    public getCards(): TallyCardData[] {
        return [...this._cards];
    }

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        this._templateBinder = binder;
        this._cardNodes = [];
        this._extraNodes.clear();
        this._cardLoadSeq.length = 0;
        this._cardPressHandlers.length = 0;
        this._pressTimers.length = 0;
        for (let i = 1; i <= TALLY_TEMPLATE_CARD_COUNT; i++) {
            const card = binder.getNode(`TallyCard${i}`);
            if (card) this._cardNodes.push(card);
        }
        const template = this._cardNodes[TALLY_TEMPLATE_CARD_COUNT - 1];
        if (template && !this._cardPrototype) this._cardPrototype = instantiate(template);
        for (const card of this._cardNodes) this._enforceCardTouchMin(card);
        this._cardLoadSeq.push(...this._cardNodes.map(() => 0));
        this._cardPressHandlers.push(...this._cardNodes.map(() => null));
        this._pressTimers.push(...this._cardNodes.map(() => null));
        // 灰態遮罩墊在文字層下面（只暗化框與卡圖），卡名與費用章維持可讀（PROG-2-10881）
        this._cardNodes.forEach((card, idx) => this._orderCardMask(card, idx + 1));
        UCUFLogger.info(LogCategory.UI, `[TigerTallyComposite] ready - ${this._cardNodes.length} card slots`);

        // 診斷：_onAfterBuildReady 時記錄詳細位置
        const root = this.node.children[0];
        if (root) {
            logBattleUIPosition('TigerTallyComposite._onAfterBuildReady', root);
        }

        // 若 setCards() 在 buildScreen 完成前被呼叫（競態），此處重播
        if (this._cards.length > 0) {
            this._populateCards();
        }
    }

    private _populateCards(): void {
        this._withCardText(() => this._populateCardsInner());
    }

    private _populateCardsInner(): void {
        // 整列重畫（setCards／setGuardTicket／重綁）前：所有卡歸零，開著的快覽先收，免得卡在畫面上（PROG-2-10881）
        this._resetPressAll();
        if (!this._templateBinder) return;
        this._ensureCardSlots(this._cards.length);
        // 卡片尺寸可能被版面重排覆寫，每次刷新卡面前都重新撐到觸控下限（PROG-2-10474）
        for (const card of this._cardNodes) this._enforceCardTouchMin(card);

        for (let i = 0; i < this._cardNodes.length; i++) {
            const cardNode = this._cardNodes[i];
            if (!cardNode) continue;
            const slot = i + 1;
            const data = this._cards[i] ?? null;

            if (!data) {
                cardNode.active = false;
                continue;
            }
            cardNode.active = true;

            // 殼戰法（效果未實作）：灰態＋「效果待補」，判定只看 BattleSkillProfiles，不在 UI 內另列清單
            const face = buildTallyCardFaceB({ ...localizeTallyCard(data, battleTr), pendingEffect: isTallyCardPendingEffect(data) }, withTallyCardTextFallback((k, ...a) => services().i18n.t(k, ...a)));
            this._applyFaceTexts(slot, face);
            useBitmapCacheForCardLabels(cardNode);
            this._applyGuardTicketBadge(cardNode, slot, data);

            const loadSeq = ++this._cardLoadSeq[slot - 1];
            void this._applyTheme(cardNode, slot, face, loadSeq);
            void this._applyCardArt(slot, data, face, loadSeq);
            this._applyUnitTypeBadge(slot, data, loadSeq);

            // 派不出去（軍勢、糧草、條件不足）的灰態：遮罩蓋全卡，框圖與卡圖另外染暗（見 _applyTheme）
            const disabledMask = this._slotNode(`DisabledMask${slot}`);
            if (disabledMask) { disabledMask.active = face.grayed; }
            this._applyDeployStatus(cardNode, slot, data);

            this._bindCardPress(cardNode, i, data);
        }

        // Hide unused slots
        for (let i = this._cards.length; i < this._cardNodes.length; i++) {
            this._cardNodes[i].active = false;
        }
    }

    /**
     * 卡的按壓手勢（TallyCardPress 狀態機）：
     *   短按 → 開資訊面板（缺資源的卡先開缺口說明）；長按 0.4s 未移動 → 快覽；移動超過門檻 → 拖曳部署。
     * 不能靠按鈕的點擊事件：下面為了重綁會把這張卡的按下監聽整批拔掉，按鈕就收不到點擊了（PROG-2-9390）。
     * 拖曳改成「超過移動門檻才開始」（原本一按下就開始），這樣長按才不會同時冒出拖曳殘影。
     */
    private _bindCardPress(cardNode: Node, i: number, data: TallyCardData): void {
        cardNode.off(Button.EventType.CLICK);
        const prev = this._cardPressHandlers[i];
        if (prev) {
            cardNode.off(Node.EventType.TOUCH_MOVE, prev.move, this);
            cardNode.off(Node.EventType.TOUCH_END, prev.end, this);
            cardNode.off(Node.EventType.TOUCH_CANCEL, prev.cancel, this);
        }
        // 連按鈕自己掛的按下監聽一起拔掉（只留下面這組）
        cardNode.off(Node.EventType.TOUCH_START);
        this._clearPressTimer(i);
        this._runPressActions(cardNode, i, data, this._press.reset(i), null);
        this._floatCard(cardNode, false);

        const start = (ev: EventTouch): void => {
            const p = ev.getUILocation();
            this._press.down(i, p.x, p.y);
            this._floatCard(cardNode, true);
            this._clearPressTimer(i);
            const timer = (): void => {
                this._pressTimers[i] = null;
                this._runPressActions(cardNode, i, data, this._press.hold(i), null);
            };
            this._pressTimers[i] = timer;
            this.scheduleOnce(timer, CARD_LONG_PRESS_SEC);
        };
        const move = (ev: EventTouch): void => {
            const p = ev.getUILocation();
            const actions = this._press.move(i, p.x, p.y);
            if (actions.length > 0) this._clearPressTimer(i);
            this._runPressActions(cardNode, i, data, actions, ev);
        };
        const end = (ev: EventTouch): void => {
            this._attachOneCardText(cardNode);
            const done = this._press.up(i);
            this._clearPressTimer(i);
            this._floatCard(cardNode, false);
            this._runPressActions(cardNode, i, data, done.actions, ev);
            if (done.release !== 'tap') return;
            const s = ev.getUIStartLocation();
            const e = ev.getUILocation();
            if (!isCardTap(s.x, s.y, e.x, e.y)) return;
            emitDeployDragDebug('TigerTallyComposite', 'emit-card-selected', { index: i, unitType: data.unitType });
            // 派不出去的卡：點了先看「缺多少、怎麼補」說明面板；面板上另有「兵種資訊」鈕可回到原本的資訊面板
            const status = this._statusOf(data);
            if (status && status.kind !== 'ok') {
                services().event.emit(UI_EVENTS.CardShortTapped, { index: i, data });
                return;
            }
            services().event.emit(UI_EVENTS.CardSelected, { index: i, data });
        };
        const cancel = (ev: EventTouch): void => {
            this._attachOneCardText(cardNode);
            const actions = this._press.cancel(i);
            this._clearPressTimer(i);
            this._floatCard(cardNode, false);
            this._runPressActions(cardNode, i, data, actions, ev);
        };
        this._cardPressHandlers[i] = { start, move, end, cancel };
        cardNode.on(Node.EventType.TOUCH_START, start, this);
        cardNode.on(Node.EventType.TOUCH_MOVE, move, this);
        cardNode.on(Node.EventType.TOUCH_END, end, this);
        cardNode.on(Node.EventType.TOUCH_CANCEL, cancel, this);
    }

    private _runPressActions(cardNode: Node, i: number, data: TallyCardData, actions: CardPressAction[], ev: EventTouch | null): void {
        for (const action of actions) {
            if (action === 'show-peek') this._showPeek(cardNode, data);
            else if (action === 'hide-peek') this._hidePeek();
            else if (ev) {
                // begin-drag：交給 DeployComposite 啟動拖曳殘影（全場只重用一個殘影節點）
                emitDeployDragDebug('TigerTallyComposite', 'emit-card-drag-start', { index: i, unitType: data.unitType });
                // 拖曳中的卡不搬：先把這張卡的文字搬回卡上，放手（TOUCH_END／CANCEL）時再搬回文字層
                this._cardText.get(cardNode)?.detach();
                services().event.emit(UI_EVENTS.CardDragStart, { ev, data });
            }
        }
    }

    private _clearPressTimer(i: number): void {
        const timer = this._pressTimers[i];
        if (timer) this.unschedule(timer);
        this._pressTimers[i] = null;
    }

    /** 整列歸零：計時器拔掉、按壓狀態歸 idle、快覽收起 */
    private _resetPressAll(): void {
        for (let i = 0; i < this._pressTimers.length; i++) this._clearPressTimer(i);
        for (const action of this._press.resetAll()) {
            if (action === 'hide-peek') this._hidePeek();
        }
    }

    /** Selected 浮起：重用卡節點本身做 scale tween，不另建殘影節點 */
    private _floatCard(cardNode: Node, on: boolean): void {
        Tween.stopAllByTarget(cardNode);
        const to = on ? CARD_SELECTED_SCALE : 1;
        if (cardNode.scale.x === to && cardNode.scale.y === to) return;
        tween(cardNode).to(FLOAT_SEC, { scale: new Vec3(to, to, 1) }).start();
    }

    /** 實跑檢查用：快覽面板目前是否顯示、內文 */
    public readPeek(): { shown: boolean; lines: string[] } {
        const node = this._peekNode;
        if (!node?.active) return { shown: false, lines: [] };
        return { shown: true, lines: node.getComponentsInChildren(Label).map((l) => l.string) };
    }

    /**
     * 長按快覽（State B）：卡片右緣滑出，內容為投入兵力、糧耗、全場限調、效果文字與缺口；放開即收。
     * 面板節點全列只建一個、重用；底板 Graphics 以尺寸為鍵，不變就不重畫。
     */
    private _showPeek(cardNode: Node, data: TallyCardData): void {
        const cardUi = cardNode.getComponent(UITransform);
        if (!cardUi) return;
        const content = tallyPeekContentOf(data, this._statusOf(data));

        let panel = this._peekNode;
        if (!panel || !panel.isValid) {
            panel = new Node('TallyPeek');
            panel.layer = this.node.layer;
            panel.addComponent(UITransform).setAnchorPoint(0, 0.5);
            panel.addComponent(UIOpacity);
            const bg = new Node('Bg');
            bg.layer = panel.layer;
            bg.addComponent(UITransform).setAnchorPoint(0, 0.5);
            bg.addComponent(Graphics);
            panel.addChild(bg);
            const mk = (name: string, size: number, color: Color, bold: boolean): Label => {
                const n = new Node(name);
                n.layer = panel!.layer;
                n.addComponent(UITransform).setAnchorPoint(0, 1);
                const l = n.addComponent(Label);
                l.fontSize = size;
                l.lineHeight = size + 6;
                l.isBold = bold;
                l.color = color;
                l.overflow = Label.Overflow.RESIZE_HEIGHT;
                l.enableWrapText = true;
                l.horizontalAlign = Label.HorizontalAlign.LEFT;
                panel!.addChild(n);
                return l;
            };
            mk('Title', 22, new Color(255, 232, 160, 255), true);
            mk('Body', 18, new Color(238, 232, 220, 255), false);
            this.node.addChild(panel);
            this._peekNode = panel;
        }
        // 卡的寬與位置都換到快覽所在節點的座標（已乘過父層縮放，例如 touchEnlarge），快覽寬度才跟著實際卡寬走
        const card = this._cardRectInSelf(cardUi);
        // 手機卡片太窄，快覽改固定 240 px 寬並放大，內文約 12 px
        const phone = activeBattlePhoneFrame();
        const zoom = phone ? (phone.unitsPerPx * 12) / 18 : 1;
        panel.setScale(zoom, zoom, 1);
        const width = Math.round(phone ? (240 * phone.unitsPerPx) / zoom : (card.right - card.left) * PEEK_WIDTH_RATIO);
        const inner = width - PEEK_PAD * 2;
        const title = panel.getChildByName('Title')!.getComponent(Label)!;
        const body = panel.getChildByName('Body')!.getComponent(Label)!;
        title.string = content.title;
        body.string = content.lines.join('\n');
        for (const l of [title, body]) {
            l.node.getComponent(UITransform)!.setContentSize(inner, 0);
            l.updateRenderData(true);
        }
        const titleH = title.node.getComponent(UITransform)!.height;
        const bodyH = body.node.getComponent(UITransform)!.height;
        const height = PEEK_PAD * 2 + titleH + 4 + bodyH;
        panel.getComponent(UITransform)!.setContentSize(width, height);
        title.node.setPosition(PEEK_PAD, height / 2 - PEEK_PAD, 0);
        body.node.setPosition(PEEK_PAD, height / 2 - PEEK_PAD - titleH - 4, 0);
        const bgNode = panel.getChildByName('Bg')!;
        bgNode.getComponent(UITransform)!.setContentSize(width, height);
        redrawIfDrawKeyChanged(_drawKeys, bgNode.getComponent(Graphics)!, `${width}x${Math.round(height)}`, (g) => {
            g.fillColor = new Color(24, 18, 12, 238);
            g.strokeColor = new Color(214, 176, 92, 255);
            g.lineWidth = 2;
            g.roundRect(0, -height / 2, width, height, 8);
            g.fill();
            g.stroke();
        });

        // 定位：預設貼卡片右緣外、垂直對齊卡中心；右邊放不下改貼左緣外；最後夾進螢幕可視範圍（不被邊緣裁切）
        const placement = placeTallyPeek({
            cardLeft: card.left,
            cardRight: card.right,
            cardCenterY: card.centerY,
            panelWidth: width * zoom,
            panelHeight: height * zoom,
            gap: PEEK_GAP,
            bounds: this._visibleBoundsInSelf(),
        });
        panel.setSiblingIndex(this.node.children.length - 1);
        panel.active = true;
        // 快覽蓋在卡列上方時，常駐「尚未部署部隊」提示會疊在快覽字上，快覽期間先收起（放開後恢復）
        setNeedDeployHintPeekSuppressed(true);
        const opacity = panel.getComponent(UIOpacity)!;
        Tween.stopAllByTarget(panel);
        Tween.stopAllByTarget(opacity);
        const from = placement.flipped ? PEEK_SLIDE_DIST : -PEEK_SLIDE_DIST;
        panel.setPosition(placement.x + from, placement.y, 0);
        opacity.opacity = 0;
        tween(panel).to(PEEK_SLIDE_SEC, { position: new Vec3(placement.x, placement.y, 0) }, { easing: 'quadOut' }).start();
        tween(opacity).to(PEEK_SLIDE_SEC, { opacity: 255 }, { easing: 'quadOut' }).start();
    }

    /** 卡片左右緣與垂直中心，換到本節點座標（經過所有父層縮放與位移） */
    private _cardRectInSelf(ui: UITransform): { left: number; right: number; centerY: number } {
        const midY = (0.5 - ui.anchorY) * ui.height;
        const wl = ui.convertToWorldSpaceAR(new Vec3(-ui.width * ui.anchorX, midY, 0));
        const wr = ui.convertToWorldSpaceAR(new Vec3(ui.width * (1 - ui.anchorX), midY, 0));
        const l = new Vec3();
        const r = new Vec3();
        this.node.inverseTransformPoint(l, wl);
        this.node.inverseTransformPoint(r, wr);
        return { left: l.x, right: r.x, centerY: (l.y + r.y) / 2 };
    }

    /** 螢幕可視範圍（最近的 Canvas 矩形），換到本節點座標；找不到 Canvas 時不夾範圍 */
    private _visibleBoundsInSelf(): TallyPeekBounds {
        let canvasNode: Node | null = this.node;
        while (canvasNode && !canvasNode.getComponent(Canvas)) canvasNode = canvasNode.parent;
        const cu = canvasNode?.getComponent(UITransform);
        if (!cu) return { minX: -Infinity, maxX: Infinity, minY: -Infinity, maxY: Infinity };
        const lo = new Vec3();
        const hi = new Vec3();
        this.node.inverseTransformPoint(lo, cu.convertToWorldSpaceAR(new Vec3(-cu.width * cu.anchorX, -cu.height * cu.anchorY, 0)));
        this.node.inverseTransformPoint(hi, cu.convertToWorldSpaceAR(new Vec3(cu.width * (1 - cu.anchorX), cu.height * (1 - cu.anchorY), 0)));
        return { minX: Math.min(lo.x, hi.x), maxX: Math.max(lo.x, hi.x), minY: Math.min(lo.y, hi.y), maxY: Math.max(lo.y, hi.y) };
    }

    private _hidePeek(): void {
        const panel = this._peekNode;
        setNeedDeployHintPeekSuppressed(false);
        if (!panel?.isValid) return;
        Tween.stopAllByTarget(panel);
        const opacity = panel.getComponent(UIOpacity);
        if (opacity) Tween.stopAllByTarget(opacity);
        panel.active = false;
    }

    private _applyUnitTypeBadge(slot: number, data: TallyCardData, loadSeq: number): void {
        const badgeNode = this._slotNode(`UnitTypeBadge${slot}`);
        if (!badgeNode) return;

        const sprite = badgeNode.getComponent(Sprite);
        const textNode = badgeNode.getChildByName(`BadgeText${slot}`);
        if (!textNode) return;

        textNode.setSiblingIndex(badgeNode.children.length - 1);
        textNode.active = true;

        const badgeDef = UNIT_TYPE_BADGES[data.unitType] ?? DEFAULT_BADGE_DEF;
        const label = textNode.getComponent(Label);
        if (label) {
            label.string = badgeDef.icon;
            label.color = badgeDef.color;
            label.fontSize = 16;
            label.lineHeight = 18;
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            label.verticalAlign = Label.VerticalAlign.CENTER;
            label.overflow = Label.Overflow.NONE;
            label.isBold = true;
        }
        textNode.setPosition(0, 0, 0);
        textNode.active = false;

        if (sprite) {
            TroopTypeBadge.mount(sprite.node).setType(data.unitType);
        }
    }

    /** 乙版卡面文字：只放重點欄位，其餘改在短按面板（UnitInfoPanel）；文字全走 i18n */
    private _applyFaceTexts(slot: number, face: TallyCardFaceB): void {
        if (!this._templateBinder) return;
        const setText = (name: string, text: string, show = true): void => {
            const node = this._slotNode(`${name}${slot}`);
            if (!node) return;
            const label = node.getComponent(Label);
            if (label) label.string = text;
            node.active = show;
        };
        setText('UnitName', face.name);
        setText('UnitSub', face.ownerLine, face.ownerLine !== '');
        setText('StarsLabel', face.starsText);
        setText('CostBadge', face.grainText);
        const grainNode = this._slotNode(`CostBadge${slot}`)?.getComponent(Label);
        if (grainNode) grainNode.color = GRAIN_COST_COLOR;
        setText('ResonanceLabel', face.resonanceText);
        setText('RarityLabel', face.tier);
        setText('InfuseBadge', face.infuseText, face.infuseBadge !== null);
        // 殼戰法與出戰中共用同一個標籤位；殼卡不會出陣，兩者不會同時出現
        const flag = face.pendingText || face.deployedText;
        setText('DeployedFlag', flag, flag !== '');
    }

    /** 框圖、拉絲層、外光暈與文字色：全部依主題資料（外框 7 階色板與素材路徑）；缺正式框圖就用共用佔位框乘外框階色調 */
    private async _applyTheme(cardNode: Node, slot: number, face: TallyCardFaceB, loadSeq: number): Promise<void> {
        const theme = await loadTallyCardTheme();
        if (!theme || !this._isLoadSeqCurrent(slot, loadSeq)) return;
        if (!this._templateBinder) return;
        const tt = theme.tiers[face.tier];
        // 外框 7 階：品階＋星級查規則表（資料驅動）；沒有正式框圖的階統一用共用框圖乘色調暫代
        const ft = theme.frameTiers[tallyFrameTierOfCard(theme, face)];
        const bright = face.brightness;

        const own = ft.frame ? await loadTallyThemeFrame(ft.frame) : null;
        const frame = own ?? await loadTallyThemeFrame(theme.placeholderFrame);
        if (!this._isLoadSeqCurrent(slot, loadSeq)) return;
        const frameSprite = this._slotSprite(`FrameShell${slot}`);
        if (frame && frameSprite) {
            applyTallySliced(frameSprite, frame, theme);
            // 正式框圖自帶色，不再染；共用框圖是白底，乘外框階色調
            frameSprite.color = own ? toColor([255, 255, 255, 255], bright) : toColor(ft.tint, bright);
            fitTallyFrame(cardNode, frameSprite.node, theme, true);
        }
        // 彩階：共用框圖＋光暈做色相漸層（正式框圖自帶色就不染）
        if (!own && frameSprite && tallyFrameTierOfCard(theme, face) === 'rainbow') this._rainbowSlots.set(slot, bright);
        else this._rainbowSlots.delete(slot);
        this._syncRainbowTimer();
        applyTallyGlow(cardNode, `FrameGlow${slot}`, frame, theme, ft, face);

        const brushed = await loadTallyThemeFrame(theme.brushed);
        if (!this._isLoadSeqCurrent(slot, loadSeq)) return;
        const brushedSprite = this._slotSprite(`FrameBrushed${slot}`);
        if (brushed && brushedSprite) {
            brushedSprite.spriteFrame = brushed;
            brushedSprite.type = Sprite.Type.TILED;
            brushedSprite.color = new Color(255, 255, 255, Math.round(theme.brushedOpacity * bright));
            fitTallyFrame(cardNode, brushedSprite.node, theme, false);
            brushedSprite.node.active = true;
        } else if (brushedSprite) {
            brushedSprite.node.active = false;
        }

        const setColor = (name: string, color: Color): void => {
            const label = this._slotNode(`${name}${slot}`)?.getComponent(Label);
            if (label) label.color = color;
        };
        setColor('UnitName', toColor(ft.accent, bright));
        setColor('StarsLabel', toColor(ft.accent, bright));
        const rarityLabel = this._slotNode(`RarityLabel${slot}`)?.getComponent(Label);
        if (rarityLabel) {
            rarityLabel.color = toColor(tt.chipText, bright);
            rarityLabel.outlineColor = toColor([tt.chipBg[0], tt.chipBg[1], tt.chipBg[2], 255]);
        }
        if (face.infuseBadge) setColor('InfuseBadge', toColor(face.infuseBadge === 'lv8' ? theme.infuse.lv8Color : theme.infuse.lv5Color));
    }

    private _syncRainbowTimer(): void {
        const need = this._rainbowSlots.size > 0;
        if (need && !this._rainbowTicking) {
            this._rainbowTicking = true;
            this.schedule(this._tickRainbow, TALLY_RAINBOW_TICK_SEC);
        } else if (!need && this._rainbowTicking) {
            this._rainbowTicking = false;
            this.unschedule(this._tickRainbow);
        }
    }

    private readonly _tickRainbow = (): void => {
        if (!this._templateBinder) return;
        this._rainbowElapsed += TALLY_RAINBOW_TICK_SEC;
        for (const [slot, bright] of this._rainbowSlots) {
            const frameSprite = this._slotSprite(`FrameShell${slot}`);
            if (frameSprite?.isValid) frameSprite.color = toColor(tallyRainbowTint(this._rainbowElapsed), bright);
            const glow = this._cardNodes[slot - 1]?.getChildByName(`FrameGlow${slot}`);
            const glowSprite = glow?.active ? glow.getComponent(Sprite) : null;
            if (glowSprite?.isValid) glowSprite.color = toColor(tallyRainbowTint(this._rainbowElapsed, 0.5), bright, 0.82);
        }
    };

    /** 觸控下限（PROG-2-10474）：窄視窗縮小時把虎符卡撐到邏輯 44px 以上；寬視窗不動，保留直式彈性 */
    private _enforceCardTouchMin(cardNode: Node): void {
        this._withCardText(() => this._enforceCardTouchMinInner(cardNode));
    }

    private _enforceCardTouchMinInner(cardNode: Node): void {
        const ui = cardNode.getComponent(UITransform);
        if (!ui) return;
        const phone = activeBattlePhoneFrame();
        if (phone) {
            if (this._placePhoneCard(cardNode, phone)) {
                for (const childWidget of cardNode.getComponentsInChildren(Widget)) if (childWidget.node !== cardNode) childWidget.updateAlignment();
                // updateAlignment 可能連父節點一起對齊，最後再擺一次
                this._placePhoneCard(cardNode, phone);
            }
            return;
        }
        if (this._onPhoneSlots) this._leavePhoneSlots();
        // 先讓版面 Widget 還原寬度，再以它為基準撐觸控下限；否則連續轉向會越撐越大（冪等）
        cardNode.getComponent(Widget)?.updateAlignment();
        const frame = view.getFrameSize();
        const design = view.getDesignResolutionSize();
        const fixedWidth = pickResolutionPolicy(frame.width, frame.height, design.width, design.height) === ResolutionPolicy.FIXED_WIDTH;
        const scale = designToScreenScale(frame.width, frame.height, design.width, design.height, fixedWidth);
        // 卡比例鎖 287:142：寬度不小於列寬下限（窄視窗），高度由寬換算（PROG-2-10881）；再撐觸控下限
        const w = Math.min(Math.max(ui.width, TALLY_COLUMN_MIN_WIDTH), TALLY_COLUMN_MAX_WIDTH);
        const h = tallyCardHeightFor(w);
        // 熱區下限 48 螢幕 px（PROG-2-11210，統一戰場小螢幕門檻）
        const nextW = enforceTouchMinDesign(w, scale, BATTLE_HIT_MIN_PX);
        const nextH = enforceTouchMinDesign(h, scale, BATTLE_HIT_MIN_PX);
        if (Math.abs(ui.width - nextW) < 0.5 && Math.abs(ui.height - nextH) < 0.5) return;
        ui.setContentSize(nextW, nextH);
        // 卡內圖文的 Widget 不會每幀重算；卡片尺寸一變就要重新對齊，否則名稱、星星、卡圖會與框錯開
        for (const childWidget of cardNode.getComponentsInChildren(Widget)) {
            if (childWidget.node !== cardNode) childWidget.updateAlignment();
        }
    }

    private async _applyCardArt(slot: number, data: TallyCardData, face: TallyCardFaceB, loadSeq: number): Promise<void> {
        const artSprite = this._slotSprite(`ArtBg${slot}`) ?? this._slotSprite(`artBg${slot}`);
        if (!artSprite) return;

        const spriteFrame = await this._loadSpriteFrameWithFallback(
            `tally.card.art[${slot}]`,
            this._buildArtCandidates(data),
            TALLY_CARD_ART_FALLBACK_PATH,
            { preferTextureFallback: true },
        );
        if (!spriteFrame || !this._isLoadSeqCurrent(slot, loadSeq)) return;

        artSprite.spriteFrame = spriteFrame;
        // 卡圖當背景層：先暗化讓前景文字清楚；LOCKED 全黑剪影、DISCOVERED 更暗
        const shade = face.artMode === 'silhouette' ? 0 : face.artMode === 'dim' ? ART_BASE_SHADE * 0.6 : ART_BASE_SHADE;
        const v = Math.round(shade * face.brightness);
        artSprite.color = new Color(v, v, v, 255);
        artSprite.node.active = true;
    }

    private _buildArtCandidates(data: TallyCardData): string[] {
        return this._uniquePaths([data.artResource]);
    }

    /** 圖片載入失敗重試（300／900／2700 毫秒，最多 3 次）；離場（銷毀）後取消，不再重試 */
    private _loadSpriteWithRetry(load: () => Promise<SpriteFrame | null>): Promise<SpriteFrame | null> {
        return loadSpriteWithRetry(load, {
            wait: (ms) => this._waitSpriteRetry(ms),
            isCancelled: () => this._spriteRetryDisposed || !this.isValid,
        });
    }

    private _waitSpriteRetry(ms: number): Promise<void> {
        return new Promise<void>((resolve) => {
            const id = ++this._spriteRetrySeq;
            const timer = setTimeout(() => {
                this._spriteRetryWaits.delete(id);
                resolve();
            }, ms);
            this._spriteRetryWaits.set(id, () => {
                clearTimeout(timer);
                resolve();
            });
        });
    }

    /** 離場時呼叫：未完成的等待立刻結束，之後的重試一律不再發出 */
    private _cancelSpriteRetries(): void {
        this._spriteRetryDisposed = true;
        const pending = [...this._spriteRetryWaits.values()];
        this._spriteRetryWaits.clear();
        for (const finish of pending) finish();
    }

    private async _loadSpriteFrameWithFallback(
        slotKey: string,
        preferredPaths: string[],
        fallbackPath: string,
        preferredLoadOptions?: { preferTextureFallback?: boolean },
    ): Promise<SpriteFrame | null> {
        for (const path of preferredPaths) {
            const spriteFrame = await this._loadSpriteWithRetry(() => services().resource.loadSpriteFrame(path, preferredLoadOptions));
            if (spriteFrame) {
                return spriteFrame;
            }
        }

        const fallbackFrame = await this._loadSpriteWithRetry(() => services().resource.loadSpriteFrame(fallbackPath));
        if (!this.isValid) return null;
        if (fallbackFrame) {
            if (preferredPaths.length > 0) {
                this._warnFallback(slotKey, preferredPaths, fallbackPath);
            }
            return fallbackFrame;
        }

        this._warnMissing(slotKey, preferredPaths, fallbackPath);
        return null;
    }

    private _warnFallback(slotKey: string, preferredPaths: string[], fallbackPath: string): void {
        const key = `${slotKey}|${preferredPaths.join(',')}|${fallbackPath}`;
        if (this._warnedFallbacks.has(key)) return;
        this._warnedFallbacks.add(key);
        UCUFLogger.info(LogCategory.UI, 
            `[TigerTallyComposite] ${slotKey} 缺少正式資源，改用 fallback: ${fallbackPath} | tried=${preferredPaths.join(', ')}`,
        );
    }

    private _warnMissing(slotKey: string, preferredPaths: string[], fallbackPath: string): void {
        const key = `${slotKey}|missing|${preferredPaths.join(',')}|${fallbackPath}`;
        if (this._warnedFallbacks.has(key)) return;
        this._warnedFallbacks.add(key);
        UCUFLogger.warn(LogCategory.UI, 
            `[TigerTallyComposite] ${slotKey} 載入失敗，正式資源與 fallback 皆不存在 | tried=${preferredPaths.join(', ')} | fallback=${fallbackPath}`,
        );
    }

    private _uniquePaths(paths: Array<string | null | undefined>): string[] {
        const seen = new Set<string>();
        const result: string[] = [];
        for (const path of paths) {
            const normalized = path?.trim();
            if (!normalized || seen.has(normalized)) continue;
            seen.add(normalized);
            result.push(normalized);
        }
        return result;
    }

    private _normalizeKey(value: string): string {
        return value
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '');
    }

    private _isLoadSeqCurrent(slot: number, loadSeq: number): boolean {
        // 每個 await 之後都經過這裡：元件銷毀後欄位已清空
        return this.isValid && this._cardLoadSeq[slot - 1] === loadSeq;
    }
}

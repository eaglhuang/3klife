import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
// @spec-source → 見 docs/cross-reference-index.md (UCUF Wave 3)
/**
 * TigerTallyComposite — 虎符卡片區（Composite 版）
 * Wave 3 migration from TigerTallyPanel - manage complex 4-card battle unit roster
 * 
 * 職責：
 *   1. 顯示最多 4 張虎符卡（比例 287:142，PROG-2-10131 乙版精簡）
 *   2. 卡面只放重點：兵種章、名稱、品階、持有武將、星級、糧耗、共鳴、灌注小章、出戰中；
 *      攻／防／命、投入兵力、限調改由短按面板顯示（UnitInfoPanel）
 *   3. 品階 4 級 R／SR／SSR／UR 與四種收集狀態的色板、素材路徑全讀 ui-spec/tiger-tally-card-theme.json
 *   4. 點擊卡片 → emit CardSelected 事件；派不出去的卡（軍勢、糧草、條件不足）灰態，點擊仍可查看資訊
 */
import { _decorator, Button, Color, EventTouch, Graphics, Label, Node, ResolutionPolicy, Sprite, SpriteFrame, Tween, tween, UITransform, Vec3, view, Widget } from 'cc';
import { designToScreenScale, enforceTouchMinDesign } from '../core/TouchTargetMin';
import { pickResolutionPolicy } from '../core/AdaptiveResolution';
import { services } from '../../core/managers/ServiceLoader';
import { CompositePanel } from '../core/CompositePanel';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { UI_EVENTS } from '../core/UIEvents';
import { deployShortBand, type DeployShortfall } from '../../core/systems/SortieDeployScripts';
import { emitDeployDragDebug, isCardTap } from './DeployDragDebug';
import { logBattleUIPosition } from './BattleUIDiag';
import { TroopTypeBadge } from '../shared/TroopTypeBadge';
import { redrawIfDrawKeyChanged } from './ShortBandRedraw';
import {
    buildTallyCardFaceB,
    TallyCardFaceB,
    TallyCardTheme,
    TallyTierTheme,
    validateTallyCardTheme,
    withTallyCardTextFallback,
    Rgba,
} from '../../core/systems/TallyCardStyle';
import { resolveTallyDeployBadges, type TallyBadgeTone } from '../../core/systems/TallyCardDeployBadge';
import { isTallyCardPendingEffect } from '../shared/TallyPendingEffect';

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
const TALLY_THEME_PATH = 'ui-spec/tiger-tally-card-theme';
/** 費用章：夠付綠、缺紅（doc_spec_1341 §4） */
const DEPLOY_OK_COLOR = new Color(120, 224, 130, 255);
const DEPLOY_SHORT_COLOR = new Color(255, 104, 90, 255);
/** 缺額帶 Graphics 上次重畫時的幾何鍵（寬×高）。兵糧每次變動都會整批重刷，幾何沒變就不 clear 重畫（PROG-2-10697）。 */
const _shortBandDrawKey = new WeakMap<Graphics, string>();
/** 狀態小標：第一枚右緣與卡右緣的距離，留給右上角的稀有度字樣（PROG-2-10583） */
const STATE_TAG_RARITY_INSET = 38;
/** 狀態小標最多同時顯示幾枚（第三列起會壓到共鳴字樣） */
const STATE_TAG_MAX_SHOWN = 2;
/** 卡圖當背景層的基礎暗化（乘色），讓前景文字讀得清楚 */
const ART_BASE_SHADE = 150;
/** 星階共鳴卡的描邊色（淺金） */
const ENHANCED_RING_COLOR: Rgba = [255, 230, 140, 200];
/** 外光暈比框圖大一圈的倍率 */
const GLOW_SCALE = 1.06;

let themePromise: Promise<TallyCardTheme | null> | null = null;
/** 主題資料只載一次；載入失敗或欄位不全就回 null（呼叫端改用內建預設色，不讓卡面空白），且不快取失敗結果 */
function loadTallyCardTheme(): Promise<TallyCardTheme | null> {
    if (!themePromise) {
        themePromise = services().resource.loadJson<TallyCardTheme>(TALLY_THEME_PATH).then((raw) => {
            const problems = validateTallyCardTheme(raw);
            if (problems.length > 0) {
                UCUFLogger.warn(LogCategory.UI, `[TigerTallyComposite] 主題資料不合格：${problems.join('；')}`);
                themePromise = null;
                return null;
            }
            return raw;
        }).catch(() => { themePromise = null; return null; });
    }
    return themePromise;
}

function toColor(c: Rgba, brightness = 1, alphaScale = 1): Color {
    return new Color(
        Math.round(c[0] * brightness),
        Math.round(c[1] * brightness),
        Math.round(c[2] * brightness),
        Math.round(c[3] * alphaScale),
    );
}

import { TallyCardData } from '../../shared/TallyCardContract';

import { guardTicketApplies, withDefenseGuideFallback } from '../../core/systems/DefenseGuide';
export type { TallyCardData } from '../../shared/TallyCardContract';

@ccclass('TigerTallyComposite')
export class TigerTallyComposite extends CompositePanel {
    private _templateBinder: UITemplateBinder | null = null;
    private _cards: TallyCardData[] = [];
    private _guardTicketType: string | null = null;
    /** 各兵種目前派不派得出去與缺口（doc_spec_1341）；沒有出征帳本時為空 */
    private _deployStatus: Readonly<Record<string, DeployShortfall>> = {};
    private _cardNodes: Node[] = [];
    /** 目前成立的虎符 Set 成員 id；卡的 tallyTemplateId 在內就掛「套裝羈絆」小標 */
    private _setActiveTemplateIds: ReadonlySet<string> = new Set();
    /** 精銳名額滿時是否改產普通小兵（規則待裁決，預設不顯示降級小標） */
    private _downgradeAllowed = false;
    private _isMounted = false;
    private readonly _cardLoadSeq = [0, 0, 0, 0];
    /** 各卡的短按判定監聽，重畫卡片時要先拔掉舊的（PROG-2-9390） */
    private readonly _cardTapHandlers: Array<((ev: EventTouch) => void) | null> = [null, null, null, null];
    private readonly _warnedFallbacks = new Set<string>();
    /** 結束回合被擋的輕閃動畫（PROG-2-10812） */
    private _flashTween: Tween<Node> | null = null;

    async onLoad(): Promise<void> {
        services().initialize(this.node);
        await this.mount();
    }

    protected onDestroy(): void {
        this._flashTween?.stop();
        this._flashTween = null;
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

    public setCards(cards: TallyCardData[]): void {
        this._cards = cards;
        this._populateCards();
    }

    /** 守城保底券（PROG-2-10041）：持券兵種（null＝沒券）；符合的卡面顯示「保」小標，文字走 i18n */
    public setGuardTicket(unitType: string | null): void {
        this._guardTicketType = unitType;
        this._populateCards();
    }

    /** 卡面「保」小標：模板有 GuardTicketBadge{slot} 就用，否則在卡右上角以錨點（相對比例）建一個，不寫死座標 */
    private _applyGuardTicketBadge(cardNode: Node, slot: number, data: TallyCardData): void {
        const name = `GuardTicketBadge${slot}`;
        let badge = this._templateBinder?.getNode(name) ?? cardNode.getChildByName(name);
        const show = guardTicketApplies(this._guardTicketType, data.unitType);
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
            shortfall: this._deployStatus[data.unitType] ?? null,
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

    /** 實跑檢查用：某張卡目前的費用章與缺額帶文字 */
    public readDeployChips(slot: number): { troops: string; food: string; band: string[]; grayed: boolean } | null {
        const card = this._cardNodes[slot - 1];
        const troops = card?.getChildByName(`TroopCost${slot}`);
        if (!troops?.active) return null;
        const band = card.getChildByName(`ShortBand${slot}`);
        return {
            troops: troops.getComponent(Label)?.string ?? '',
            food: this._templateBinder?.getNode(`CostBadge${slot}`)?.getComponent(Label)?.string ?? '',
            band: band?.active ? band.getComponentsInChildren(Label).filter((l) => l.node.active).map((l) => l.string) : [],
            grayed: !!this._templateBinder?.getNode(`DisabledMask${slot}`)?.active,
        };
    }

    private _applyDeployStatus(cardNode: Node, slot: number, data: TallyCardData): void {
        this._applyDeployStatusBody(cardNode, slot, data);
        this._applyStateTags(cardNode, slot, data);
        // 鎖定卡一律灰態（規格 Locked）
        if (data.deployLock) {
            const mask = this._templateBinder?.getNode(`DisabledMask${slot}`);
            if (mask) mask.active = true;
        }
    }

    private _applyDeployStatusBody(cardNode: Node, slot: number, data: TallyCardData): void {
        const status = this._deployStatus[data.unitType];
        const t = (k: string, ...a: string[]): string => services().i18n.t(k, ...a);
        const foodLabel = this._templateBinder?.getNode(`CostBadge${slot}`)?.getComponent(Label) ?? null;
        const troopName = `TroopCost${slot}`;
        const bandName = `ShortBand${slot}`;
        let troopNode = cardNode.getChildByName(troopName);
        let band = cardNode.getChildByName(bandName);
        // 底列留給兵／糧兩枚費用章；共鳴字樣讓到上一列（右側原本是空的），兩邊才不會疊在一起
        const resonanceWidget = this._templateBinder?.getNode(`ResonanceLabel${slot}`)?.getComponent(Widget) ?? null;
        if (resonanceWidget) {
            resonanceWidget.bottom = status ? 8 + 26 : 8;
            resonanceWidget.updateAlignment();
        }
        if (!status) {
            if (troopNode) troopNode.active = false;
            if (band) band.active = false;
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
        troopsLabel.string = t('battle.deploy.cost.troops', String(status.troops.need));
        troopsLabel.color = tone(status.troops.gap);
        troopNode.active = true;
        const cardUi = cardNode.getComponent(UITransform);
        const cw = cardUi?.width ?? 224;
        const ch = cardUi?.height ?? 111;
        troopNode.setPosition(-cw / 2 + 14, -ch / 2 + 20, 0);
        troopNode.setSiblingIndex(cardNode.children.length - 1);
        if (foodLabel) {
            foodLabel.string = t('battle.deploy.cost.food', String(status.food.need));
            foodLabel.color = tone(status.food.gap);
            foodLabel.fontSize = 18;
            foodLabel.overflow = Label.Overflow.NONE;
            // 費用章並排：糧章貼在兵章右邊（兵章寬度依字數而變）
            troopsLabel.updateRenderData(true);
            const widget = foodLabel.node.getComponent(Widget);
            if (widget) {
                widget.left = 14 + troopNode.getComponent(UITransform)!.width + 8;
                widget.updateAlignment();
            }
        }
        const mask = this._templateBinder?.getNode(`DisabledMask${slot}`);
        const short = status.kind !== 'ok';
        if (mask && short) mask.active = true;
        else if (mask && !data.isDisabled) mask.active = false;

        // 缺額帶：卡面中央的紅色橫帶；兩者皆缺分兩行
        if (!short) {
            if (band) band.active = false;
            return;
        }
        const lines = deployShortBand(status).map((c) => t(c.key, ...c.args));
        if (!band) {
            band = new Node(bandName);
            band.layer = cardNode.layer;
            band.addComponent(UITransform);
            band.addComponent(Graphics);
            cardNode.addChild(band);
            for (let i = 0; i < 2; i++) {
                const n = new Node(`Line${i}`);
                n.layer = cardNode.layer;
                n.addComponent(UITransform).setContentSize(cw - 16, 26);
                const label = n.addComponent(Label);
                label.fontSize = 20;
                label.lineHeight = 24;
                label.isBold = true;
                label.color = new Color(255, 236, 224, 255);
                label.overflow = Label.Overflow.SHRINK;
                label.horizontalAlign = Label.HorizontalAlign.CENTER;
                label.verticalAlign = Label.VerticalAlign.CENTER;
                band.addChild(n);
            }
        }
        const h = 12 + lines.length * 24;
        band.getComponent(UITransform)!.setContentSize(cw - 12, h);
        const g = band.getComponent(Graphics)!;
        const drawKey = `${cw - 12}x${h}`;
        redrawIfDrawKeyChanged(_shortBandDrawKey, g, drawKey, (gg) => {
            gg.fillColor = new Color(132, 32, 28, 235);
            gg.strokeColor = new Color(238, 120, 104, 255);
            gg.lineWidth = 2;
            gg.roundRect(-(cw - 12) / 2, -h / 2, cw - 12, h, 6);
            gg.fill();
            gg.stroke();
        });
        band.setPosition(0, 4, 0);
        band.children.forEach((n, i) => {
            n.active = i < lines.length;
            if (i < lines.length) {
                n.getComponent(Label)!.string = lines[i];
                n.setPosition(0, (lines.length - 1) * 12 - i * 24, 0);
            }
        });
        band.setSiblingIndex(cardNode.children.length - 1);
        band.active = true;
    }

    public getCards(): TallyCardData[] {
        return [...this._cards];
    }

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        this._templateBinder = binder;
        this._cardNodes = [];
        for (let i = 1; i <= 4; i++) {
            const card = binder.getNode(`TallyCard${i}`);
            if (card) this._cardNodes.push(card);
        }
        for (const card of this._cardNodes) this._enforceCardTouchMin(card);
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
        if (!this._templateBinder) return;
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
            const face = buildTallyCardFaceB({ ...data, pendingEffect: isTallyCardPendingEffect(data) }, withTallyCardTextFallback((k, ...a) => services().i18n.t(k, ...a)));
            this._applyFaceTexts(slot, face);
            useBitmapCacheForCardLabels(cardNode);
            this._applyGuardTicketBadge(cardNode, slot, data);

            const loadSeq = ++this._cardLoadSeq[slot - 1];
            void this._applyTheme(cardNode, slot, face, loadSeq);
            void this._applyCardArt(slot, data, face, loadSeq);
            this._applyUnitTypeBadge(slot, data, loadSeq);

            // 派不出去（軍勢、糧草、條件不足）的灰態：遮罩蓋全卡，框圖與卡圖另外染暗（見 _applyTheme）
            const disabledMask = this._templateBinder.getNode(`DisabledMask${slot}`);
            if (disabledMask) { disabledMask.active = face.grayed; }
            this._applyDeployStatus(cardNode, slot, data);

            // 短按（按下到放開幾乎沒移動）→ 開兵種資訊面板。
            // 不能靠按鈕的點擊事件：下面為了重綁拖曳會把這張卡的按下監聽整批拔掉，按鈕就收不到點擊了（PROG-2-9390）。
            cardNode.off(Button.EventType.CLICK);
            const prevTap = this._cardTapHandlers[i];
            if (prevTap) cardNode.off(Node.EventType.TOUCH_END, prevTap, this);
            const onTapEnd = (ev: EventTouch) => {
                const start = ev.getUIStartLocation();
                const end = ev.getUILocation();
                if (!isCardTap(start.x, start.y, end.x, end.y)) return;
                emitDeployDragDebug('TigerTallyComposite', 'emit-card-selected', {
                    index: i,
                    unitType: data.unitType,
                });
                // 派不出去的卡：點了先看「缺多少、怎麼補」說明面板；面板上另有「兵種資訊」鈕可回到原本的資訊面板
                const status = this._deployStatus[data.unitType];
                if (status && status.kind !== 'ok') {
                    services().event.emit(UI_EVENTS.CardShortTapped, { index: i, data });
                    return;
                }
                services().event.emit(UI_EVENTS.CardSelected, { index: i, data });
            };
            this._cardTapHandlers[i] = onTapEnd;
            cardNode.on(Node.EventType.TOUCH_END, onTapEnd, this);

            // 長按拖曳 → emit CardDragStart，由 DeployComposite 接收啟動 ghost drag
            cardNode.off(Node.EventType.TOUCH_START);
            cardNode.on(Node.EventType.TOUCH_START, (ev: EventTouch) => {
                emitDeployDragDebug('TigerTallyComposite', 'emit-card-drag-start', {
                    index: i,
                    unitType: data.unitType,
                });
                services().event.emit(UI_EVENTS.CardDragStart, { ev, data });
            }, this);
        }

        // Hide unused slots
        for (let i = this._cards.length; i < this._cardNodes.length; i++) {
            this._cardNodes[i].active = false;
        }
    }

    private _applyUnitTypeBadge(slot: number, data: TallyCardData, loadSeq: number): void {
        const badgeNode = this._templateBinder?.getNode(`UnitTypeBadge${slot}`);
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
        const binder = this._templateBinder;
        if (!binder) return;
        const setText = (name: string, text: string, show = true): void => {
            const node = binder.getNode(`${name}${slot}`);
            if (!node) return;
            const label = node.getComponent(Label);
            if (label) label.string = text;
            node.active = show;
        };
        setText('UnitName', face.name);
        setText('UnitSub', face.ownerLine, face.ownerLine !== '');
        setText('StarsLabel', face.starsText);
        setText('CostBadge', face.grainText);
        setText('ResonanceLabel', face.resonanceText);
        setText('RarityLabel', face.tier);
        setText('InfuseBadge', face.infuseText, face.infuseBadge !== null);
        // 殼戰法與出戰中共用同一個標籤位；殼卡不會出陣，兩者不會同時出現
        const flag = face.pendingText || face.deployedText;
        setText('DeployedFlag', flag, flag !== '');
    }

    /** 框圖、拉絲層、外光暈與文字色：全部依主題資料（品階色板與素材路徑）；缺正式框圖就用共用佔位框乘品階色 */
    private async _applyTheme(cardNode: Node, slot: number, face: TallyCardFaceB, loadSeq: number): Promise<void> {
        const theme = await loadTallyCardTheme();
        if (!theme || !this._isLoadSeqCurrent(slot, loadSeq)) return;
        const binder = this._templateBinder;
        if (!binder) return;
        const tt = theme.tiers[face.tier];
        const bright = face.brightness;

        const own = await this._loadThemeFrame(tt.frame);
        const frame = own ?? await this._loadThemeFrame(theme.placeholderFrame);
        if (!this._isLoadSeqCurrent(slot, loadSeq)) return;
        const frameSprite = binder.getSprite(`FrameShell${slot}`);
        if (frame && frameSprite) {
            this._applySliced(frameSprite, frame, theme);
            // 正式框圖自帶色，不再染；佔位框是白底，乘品階色
            frameSprite.color = own ? toColor([255, 255, 255, 255], bright) : toColor(tt.frameTint, bright);
            this._fitToCard(cardNode, frameSprite.node, theme, true);
        }
        this._applyGlow(cardNode, slot, frame, theme, tt, face);

        const brushed = await this._loadThemeFrame(theme.brushed);
        if (!this._isLoadSeqCurrent(slot, loadSeq)) return;
        const brushedSprite = binder.getSprite(`FrameBrushed${slot}`);
        if (brushed && brushedSprite) {
            brushedSprite.spriteFrame = brushed;
            brushedSprite.type = Sprite.Type.TILED;
            brushedSprite.color = new Color(255, 255, 255, Math.round(theme.brushedOpacity * bright));
            this._fitToCard(cardNode, brushedSprite.node, theme, false);
            brushedSprite.node.active = true;
        } else if (brushedSprite) {
            brushedSprite.node.active = false;
        }

        const setColor = (name: string, color: Color): void => {
            const label = binder.getNode(`${name}${slot}`)?.getComponent(Label);
            if (label) label.color = color;
        };
        setColor('UnitName', toColor(tt.accent, bright));
        setColor('StarsLabel', toColor(tt.accent, bright));
        const rarityLabel = binder.getNode(`RarityLabel${slot}`)?.getComponent(Label);
        if (rarityLabel) {
            rarityLabel.color = toColor(tt.chipText, bright);
            rarityLabel.outlineColor = toColor([tt.chipBg[0], tt.chipBg[1], tt.chipBg[2], 255]);
        }
        if (face.infuseBadge) setColor('InfuseBadge', toColor(face.infuseBadge === 'lv8' ? theme.infuse.lv8Color : theme.infuse.lv5Color));
    }

    /** 外光暈：框圖放大一圈墊在後面。SSR／UR 依主題有常駐光暈；R／SR 只有星階共鳴時畫淺金描邊；節點只在需要時才建 */
    private _applyGlow(cardNode: Node, slot: number, frame: SpriteFrame | null, theme: TallyCardTheme, tt: TallyTierTheme, face: TallyCardFaceB): void {
        const name = `FrameGlow${slot}`;
        const color = tt.glow ?? (face.enhancedGlow ? ENHANCED_RING_COLOR : null);
        let glow = cardNode.getChildByName(name);
        if (!color || !frame) {
            if (glow) glow.active = false;
            return;
        }
        if (!glow) {
            glow = new Node(name);
            glow.layer = cardNode.layer;
            glow.addComponent(UITransform);
            glow.addComponent(Sprite);
            cardNode.addChild(glow);
            glow.setSiblingIndex(0);
        }
        const sprite = glow.getComponent(Sprite)!;
        this._applySliced(sprite, frame, theme);
        sprite.color = toColor(color, face.brightness);
        this._fitToCard(cardNode, glow, theme, true, GLOW_SCALE);
        glow.active = true;
    }

    private async _loadThemeFrame(path: string): Promise<SpriteFrame | null> {
        return services().resource.loadSpriteFrame(path, { preferTextureFallback: true }).catch(() => null);
    }

    private _applySliced(sprite: Sprite, frame: SpriteFrame, theme: TallyCardTheme): void {
        sprite.spriteFrame = frame;
        sprite.type = Sprite.Type.SLICED;
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        const [left, top, right, bottom] = theme.sliceBorder;
        frame.insetLeft = left;
        frame.insetTop = top;
        frame.insetRight = right;
        frame.insetBottom = bottom;
        sprite.node.active = true;
    }

    /**
     * 把框圖類節點鋪滿整張卡。scaled=true：節點等比縮放（卡寬 / 設計寬），尺寸補回設計座標，
     * 使九宮格切邊在 224 寬下維持 287 設計稿的比例；scaled=false：不縮放，直接用卡片尺寸（拉絲層用，平鋪格不跟著縮）。
     */
    /** 觸控下限（PROG-2-10474）：窄視窗縮小時把虎符卡撐到邏輯 44px 以上；寬視窗不動，保留直式彈性 */
    private _enforceCardTouchMin(cardNode: Node): void {
        const ui = cardNode.getComponent(UITransform);
        if (!ui) return;
        const frame = view.getFrameSize();
        const design = view.getDesignResolutionSize();
        const fixedWidth = pickResolutionPolicy(frame.width, frame.height, design.width, design.height) === ResolutionPolicy.FIXED_WIDTH;
        const scale = designToScreenScale(frame.width, frame.height, design.width, design.height, fixedWidth);
        const w = ui.width;
        const h = ui.height;
        ui.setContentSize(enforceTouchMinDesign(w, scale), enforceTouchMinDesign(h, scale));
    }

    private _fitToCard(cardNode: Node, node: Node, theme: TallyCardTheme, scaled: boolean, extra = 1): void {
        const cardUi = cardNode.getComponent(UITransform);
        const ui = node.getComponent(UITransform);
        if (!cardUi || !ui) return;
        const w = cardUi.width > 0 ? cardUi.width : theme.cardWidth;
        const h = cardUi.height > 0 ? cardUi.height : theme.cardHeight;
        node.setPosition(0, 0, 0);
        if (!scaled) {
            node.setScale(1, 1, 1);
            ui.setContentSize(w, h);
            return;
        }
        const base = w / theme.cardWidth;
        node.setScale(base * extra, base * extra, 1);
        ui.setContentSize(w / base, h / base);
    }

    private async _applyCardArt(slot: number, data: TallyCardData, face: TallyCardFaceB, loadSeq: number): Promise<void> {
        const artSprite = this._templateBinder?.getSprite(`ArtBg${slot}`) ?? this._templateBinder?.getSprite(`artBg${slot}`);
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

    private async _loadSpriteFrameWithFallback(
        slotKey: string,
        preferredPaths: string[],
        fallbackPath: string,
        preferredLoadOptions?: { preferTextureFallback?: boolean },
    ): Promise<SpriteFrame | null> {
        for (const path of preferredPaths) {
            const spriteFrame = await services().resource.loadSpriteFrame(path, preferredLoadOptions).catch(() => null);
            if (spriteFrame) {
                return spriteFrame;
            }
        }

        const fallbackFrame = await services().resource.loadSpriteFrame(fallbackPath).catch(() => null);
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
        return this._cardLoadSeq[slot - 1] === loadSeq;
    }
}

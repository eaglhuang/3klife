// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §2.3 版面資料、§4 獎勵四區、實作卡 PROG-2-11486
/**
 * VictoryResultComposite — 勝利結算窗（獎勵置中、戰報折疊於下）。
 *
 * 版面：ui-spec/screens/result-popup-victory-screen.json（layout result-popup-victory）。
 * 只負責「把 VictoryResultPresentation 寫進節點」：節點全部預建重用，演出（彩帶、星星彈出、經驗條動畫）
 * 與戰利品圖示、獲得面板由後續實作卡處理。畫面不做數值運算，數值全來自 buildVictoryResultPresentation。
 *
 * 目前未接進 ResultPopupComposite（勝利分支切換屬實作卡 9）；本元件可獨立 show() 測試。
 */
import { relayoutIgnoringPlates } from '../core/PlateSafeLayout';
import { _decorator, Button, Color, Graphics, Label, Layout, Mask, Node, Size, Sprite, SpriteFrame, tween, UIOpacity, UITransform, Vec3, Widget } from 'cc';
import { CompositePanel } from '../core/CompositePanel';
import type { UITemplateBinder } from '../core/UITemplateBinder';
import { borrowGeneralAvatar, borrowGeneralPortrait } from '../core/GeneralAvatarLoader';
import { borrowInto, dropBorrow } from '../core/AvatarBorrows';
import type { VictoryResultPresentation } from './VictoryResultPresenter';
import { fitResultButtonText, planVictoryReportPanel, VICTORY_EXP_VISIBLE_MAX } from './VictoryResultPresenter';
import { currentScreenCssScale } from '../core/ReadableText';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import { planVictoryCelebration, type VictoryConfettiConfig, type VictoryPosePlan } from '../../core/systems/VictoryCelebrationPlan';
import victoryResultConfigJson from '../../../resources/data/battle-victory-result.json';
import { VictoryConfettiPool } from './VictoryConfettiPool';
import { applyAvatarKeepRatio } from './AvatarContain';
import { writeNextStepLine } from './ResultNextStepLine';
import { countUpLabel, dressResultBar, dressResultButton, dressResultPanel, fitResultCardToSafeArea, raiseResultFonts, RESULT_POPUP_FILL, showResultRays } from './PremiumResultPopupSkin';
import { planPortraitSections, planVictorySections, VICTORY_PORTRAIT_ROWS } from './VictoryResultSections';

const { ccclass } = _decorator;

/** HeroAvatar 框寬佔 heroPoseSlot 寬的比例（result-popup-victory.json：width 90%） */
const HERO_AVATAR_WIDTH_RATIO = 0.9;

/** 結算窗 screen id（對應 ui-spec/screens/result-popup-victory-screen.json） */
export const VICTORY_RESULT_SCREEN_ID = 'result-popup-victory-screen';

/** 戰利品格外框色（依稀有度）；N 沿用皮膚的銅色邊框，不另畫 */
const LOOT_RARITY_RIM: Readonly<Record<string, string>> = {
    R: '#5FA0E0',
    SR: '#B070E0',
    SSR: '#FFB030',
};
const LOOT_RIM_NODE = 'LootRim';

/** 星形（五角星）：外半徑／內半徑佔格寬一半的比例，亮暗兩套顏色 */
const STAR_OUTER = 0.46;
const STAR_INNER = 0.19;
const STAR_LIT = { fill: '#FFD24A', stroke: '#FFF3B0', glow: '#FFD24A' };
const STAR_DIM = { fill: '#4A3A2A', stroke: '#6B5236' };
const NOTE_LEVEL_UP = '#FF7A5C';
const NOTE_NEAR = '#FFD24A';
const HERO_GLOW_NODE = 'HeroGlow';
/** 結算窗開啟後延遲多久開始慶祝（秒）：等 Widget 對齊出正確尺寸，約與規格 0.2 秒起彩帶一致 */
const CELEBRATE_DELAY_SEC = 0.1;
/** 結算鈕：文字框比鈕寬每邊少留的px */
const RESULT_BUTTON_TEXT_PAD = 8;
/** 結算鈕（需要時換成平均兩行） */
const RESULT_BUTTON_IDS = ['btnReportToggle', 'btnAgain', 'btnHome', 'lootMore'] as const;
/** 結算鈕字級下限（CSS px）；同 PremiumResultPopupSkin 的 MIN_FONT_CSS_PX */
const RESULT_BUTTON_MIN_CSS = 11;

/** 直式戰報面板上下留白（與版面 ReportText 的 top/bottom 一致） */
const REPORT_PADDING_PORTRAIT = 28;

/** 十六進位色（#RRGGBB）轉 Color；執行時才建立，避免模組載入時依賴引擎 */
function hexColor(hex: string, alpha = 255): Color {
    const n = parseInt(hex.slice(1), 16);
    return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, alpha);
}

/** 版面中戰利品格數（與 battle-victory-result.json loot.maxVisibleSlots 一致；多出的格不掛載） */
const LOOT_SLOT_COUNT = 8;
/** Upright experience cell (design units): large portrait for up to two generals, compact for more */
const EXP_CELL_BIG = { cellW: 936, ring: 150, mask: 138 } as const;
const EXP_CELL_SMALL = { cellW: 468, ring: 86, mask: 76 } as const;
const EXP_CELL_GAP = 2;
/** How far the level plate hangs below the portrait ring (plate height plus a gap) */
const EXP_PLATE_DROP = 48;

export interface VictoryResultHandlers {
    onHome?: () => void;
    onAgain?: () => void;
}

@ccclass('VictoryResultComposite')
export class VictoryResultComposite extends CompositePanel {
    private _mounting: Promise<void> | null = null;
    private _binder: UITemplateBinder | null = null;
    private _handlers: VictoryResultHandlers = {};
    /** 頭像載入序號：舊的非同步載入回來時不覆蓋新結果 */
    private _avatarSeq = 0;
    /** 目前主將立繪的圖（轉向重排時用來重算比例） */
    private _heroFrame: SpriteFrame | null = null;
    /** 經驗區標題原文（掛載時的 i18n 結果）；「另有 N 位」附加在它後面，不累加 */
    private _expTitle = '';
    /** 各戰利品格外框目前畫的稀有度（沒變就不重畫） */
    private readonly _lootRimRarity: string[] = [];
    /** 三顆星目前畫成亮或暗（避免每次 apply 重畫 Graphics） */
    private readonly _starDrawn: Array<boolean | null> = [null, null, null];
    private readonly _confetti = new VictoryConfettiPool();
    private _celebrateToken = 0;
    /** 「下一步建議」文字（PROG-2-11603，與戰敗結算共用 ResultNextStepLine）；null＝不顯示 */
    private _nextStepText: string | null = null;
    /** 戰報（首功、勝因）文字；null＝沒有戰報，折疊鈕藏起來（Issue #4849） */
    private _reportText: string | null = null;
    /** 結算鈕的原文（未換行），鈕寬或轉向改變時依此重排 */
    private readonly _buttonSrc = new Map<string, string>();
    /** 結算鈕的原字級（縮字後仍可回到原字級重排） */
    private readonly _buttonFont = new Map<string, number>();
    /** 結算卡原本的列距；沒有建議時把預留高度平分進去 */
    private _cardBaseSpacing = -1;

    /** 掛載（只掛一次）並寫入本場結算。 */
    async show(view: VictoryResultPresentation, handlers: VictoryResultHandlers = {}, celebrate = true): Promise<void> {
        this._handlers = handlers;
        if (!this._mounting) {
            this._mounting = this.mount(VICTORY_RESULT_SCREEN_ID);
        }
        await this._mounting;
        this.apply(view);
        // 轉向重建時不重播彩帶與跳數字
        if (celebrate) {
            this.celebrate(true);
            this._countUp(view);
        }
        showResultRays(this._binder?.getNode('heroPoseSlot'), loadReduceMotionPref());
    }

    /**
     * 慶祝演出：彩帶（RibbonLayer 節點池）＋主將勝利姿勢。只有玩家勝利才播（isVictory=false 直接略過）；
     * 減少動態時彩帶改靜態點綴、不彈跳。重複呼叫會先收回上一輪。
     */
    celebrate(isVictory: boolean, spineAnim: string | null = null): void {
        this.stopCelebration();
        const plan = planVictoryCelebration(
            isVictory,
            victoryResultConfigJson.celebration as VictoryConfettiConfig,
            loadReduceMotionPref(),
            false, // 目前沒有機型分級來源；有了再傳入（規格 lowEnd 16 枚）
            spineAnim,
        );
        if (!plan) return;
        const token = this._celebrateToken;
        this.scheduleOnce(() => {
            if (token !== this._celebrateToken) return;
            const layer = this._binder?.getNode('ribbonLayer');
            if (layer && plan.confetti.length > 0) this._confetti.play(layer, plan.confetti, plan.confetti.length);
            this._playPose(plan.pose);
        }, CELEBRATE_DELAY_SEC);
    }

    /** 停掉並收回所有慶祝節點（關窗、重播前呼叫） */
    stopCelebration(): void {
        this._celebrateToken += 1;
        this._confetti.recycleAll();
        const avatar = this._binder?.getNode('heroAvatar');
        if (avatar) {
            tween(avatar).stop();
            avatar.setScale(1, 1, 1);
        }
        const glow = this._binder?.getNode('heroPoseSlot')?.getChildByName(HERO_GLOW_NODE);
        if (glow) {
            const op = glow.getComponent(UIOpacity);
            if (op) tween(op).stop();
            glow.active = false;
        }
    }

    protected onDisable(): void {
        this.stopCelebration();
    }

    /** 主角姿勢：Spine 勝利動畫由外部接管（此處只留位置）；立繪走 scale 1→峰值→1 彈跳＋金色光暈。 */
    private _playPose(pose: VictoryPosePlan): void {
        if (pose.kind !== 'bounce') return;
        const avatar = this._binder?.getNode('heroAvatar');
        const slot = this._binder?.getNode('heroPoseSlot');
        if (!avatar || !slot) return;
        const half = pose.sec / 2;
        tween(avatar)
            .to(half, { scale: new Vec3(pose.peakScale, pose.peakScale, 1) })
            .to(half, { scale: new Vec3(1, 1, 1) })
            .start();
        if (!pose.glow) return;
        let glow = slot.getChildByName(HERO_GLOW_NODE);
        if (!glow) {
            glow = new Node(HERO_GLOW_NODE);
            glow.layer = slot.layer;
            glow.addComponent(UITransform);
            glow.addComponent(UIOpacity);
            const g = glow.addComponent(Graphics);
            const size = slot.getComponent(UITransform)?.contentSize;
            const w = size?.width ?? 200;
            const h = size?.height ?? 200;
            g.fillColor = hexColor('#FFD24A', 90);
            g.ellipse(0, 0, w * 0.46, h * 0.46);
            g.fill();
            g.fillColor = hexColor('#FFF3B0', 70);
            g.ellipse(0, 0, w * 0.3, h * 0.3);
            g.fill();
            slot.addChild(glow);
            glow.setSiblingIndex(0);
        }
        glow.active = true;
        const op = glow.getComponent(UIOpacity);
        if (op) {
            op.opacity = 0;
            tween(op).to(half, { opacity: 255 }).to(pose.sec + 0.3, { opacity: 0 }).start();
        }
    }

    /** 把結算資料寫進已預建的節點；不增減節點。 */
    apply(view: VictoryResultPresentation): void {
        const binder = this._binder;
        if (!binder) return;
        const seq = ++this._avatarSeq;

        const expSection = view.expMoreText ? ` ${view.expMoreText}` : '';
        binder.setTexts({
            titleLabel: view.title,
            heroName: view.heroName ?? '',
            sectionExp: `${this._expTitle}${expSection}`,
            prestigeFame: view.prestige.fameText ?? '',
            prestigeRankUp: view.prestige.rankUpText ?? '',
            prestigeCity: view.prestige.cityText ?? '',
            prestigeFaction: view.prestige.factionText ?? '',
            prestigeWorld: view.prestige.worldText ?? '',
            lootEmpty: view.lootEmptyText ?? '',
        });
        for (let i = 0; i < 3; i++) this._drawStar(i, view.starsFilled[i]);
        this._setButtonText('lootMore', view.lootAllText ?? '');

        binder.setActives({
            prestigeFame: view.prestige.fameText !== null,
            prestigeRankUp: view.prestige.rankUpText !== null,
            prestigeCity: view.prestige.cityText !== null,
            prestigeFaction: view.prestige.factionText !== null,
            prestigeWorld: view.prestige.worldText !== null,
            lootEmpty: view.lootEmptyText !== null,
            lootMore: view.lootAllText !== null,
        });

        this._arrangeSections(view);
        this._setAvatar('heroAvatar', view.heroGeneralId, seq);
        this._applyNextStep();
        this._applyReport();
        this.fitSafeArea();

        for (let i = 0; i < VICTORY_EXP_VISIBLE_MAX; i++) {
            const cell = view.exp[i];
            this._setActive(`expCell${i}`, cell !== undefined);
            if (!cell) continue;
            const note = cell.levelUpText ?? cell.nearText;
            binder.setTexts({
                [`expName${i}`]: cell.name,
                [`expLv${i}`]: cell.levelText,
                [`expGain${i}`]: cell.gainText,
                [`expMvp${i}`]: cell.mvpText ?? '',
                [`expNote${i}`]: note ?? '',
            });
            this._setActive(`expMvp${i}`, cell.mvpText !== null);
            this._setActive(`expNote${i}`, note !== null);
            const noteLabel = binder.getLabel(`expNote${i}`);
            if (noteLabel) noteLabel.color = hexColor(cell.levelUpText !== null ? NOTE_LEVEL_UP : NOTE_NEAR);
            this._setFillRatio(`expBarFill${i}`, `expBarTrack${i}`, cell.barRatio);
            void dressResultBar(binder.getNode(`expBarTrack${i}`), binder.getNode(`expBarFill${i}`), cell.barRatio);
            this._setAvatar(`expAvatar${i}`, cell.generalId, seq, cell.name);
        }

        for (let i = 0; i < LOOT_SLOT_COUNT; i++) {
            const drop = view.loot[i];
            this._setActive(`lootSlot${i}`, drop !== undefined);
            if (!drop) continue;
            binder.setTexts({
                [`lootName${i}`]: drop.name,
                [`lootIcon${i}`]: drop.iconText,
                [`lootQty${i}`]: drop.qtyText,
            });
            this._setLootRim(i, drop.rarity);
        }
    }

    /** 版面節點原本的尺寸（第一次排版時記下，之後每次都從這裡算） */
    private readonly _baseSizes = new Map<Node, { w: number; h: number }>();

    /** 沒有內容的區塊整塊不顯示，空出來的位置分給其他區塊；直式主將欄放大成立繪 */
    private _arrangeSections(view: VictoryResultPresentation): void {
        const binder = this._binder;
        const exp = binder?.getNode('expPanel');
        const loot = binder?.getNode('lootPanel');
        const prestige = binder?.getNode('prestigePanel');
        const pose = binder?.getNode('poseColumn');
        const center = loot?.parent;
        const row = pose?.parent;
        if (!binder || !exp || !loot || !prestige || !pose || !center || !row) return;
        const nodes = { exp, loot, prestige, pose, center, row };
        const base = (node: Node): { w: number; h: number } => {
            let size = this._baseSizes.get(node);
            if (!size) {
                const tf = node.getComponent(UITransform);
                size = { w: tf?.width ?? 0, h: tf?.height ?? 0 };
                this._baseSizes.set(node, size);
            }
            return size;
        };
        if (binder.getNode('heroInfo')) {
            this._arrangePortrait(view, nodes, base);
            return;
        }
        const portrait = false;
        const plan = planVictorySections({
            portrait,
            hasExp: view.exp.length > 0 || !!view.expMoreText,
            hasPrestige: [view.prestige.fameText, view.prestige.rankUpText, view.prestige.cityText, view.prestige.factionText, view.prestige.worldText].some((t) => t !== null),
            exp: base(exp), loot: base(loot), prestige: base(prestige), pose: base(pose), center: base(center),
            spacing: row.getComponent(Layout)?.[portrait ? 'spacingY' : 'spacingX'] ?? 0,
        });
        const resize = (node: Node, w: number, h: number): void => { node.getComponent(UITransform)?.setContentSize(w, h); };
        this._setActive('expPanel', plan.showExp);
        this._setActive('prestigePanel', plan.showPrestige);
        resize(pose, base(pose).w, plan.poseH);
        resize(center, plan.centerW, plan.centerH);
        resize(exp, plan.centerW, base(exp).h);
        resize(loot, plan.centerW, plan.lootH);
        for (const node of [nodes.pose, nodes.center, nodes.row]) relayoutIgnoringPlates(node.getComponent(Layout));
    }

    /** 直式：區塊高度照內容算，剩下的給立繪；太矮時按鈕列讓出高度 */
    private _arrangePortrait(
        view: VictoryResultPresentation,
        nodes: { exp: Node; loot: Node; prestige: Node; pose: Node; center: Node; row: Node },
        base: (node: Node) => { w: number; h: number },
    ): void {
        const binder = this._binder!;
        const { exp, loot, prestige, pose, center, row } = nodes;
        const resize = (node: Node | null | undefined, w: number, h: number): void => { node?.getComponent(UITransform)?.setContentSize(w, h); };
        const tall = (id: string, h: number): void => {
            const node = binder.getNode(id);
            if (node) resize(node, base(node).w, h);
        };
        const lines = [view.prestige.fameText, view.prestige.rankUpText, view.prestige.cityText, view.prestige.factionText, view.prestige.worldText]
            .filter((t) => t !== null).length;
        const buttons = binder.getNode('buttonRow');
        const plan = planPortraitSections({
            mainH: base(row).h,
            buttonRowH: buttons ? base(buttons).h : 0,
            spacing: row.getComponent(Layout)?.spacingY ?? 0,
            expCells: Math.min(view.exp.length, VICTORY_EXP_VISIBLE_MAX),
            lootSlots: Math.min(view.loot.length, LOOT_SLOT_COUNT),
            lootEmpty: view.lootEmptyText !== null,
            prestigeLines: lines,
        });
        // 只有「另有 N 位」沒有任何格子時，經驗區仍留標題
        const showExp = plan.expH > 0;
        this._setActive('expPanel', showExp);
        this._setActive('prestigePanel', plan.prestigeH > 0);
        resize(row, base(row).w, plan.mainH);
        resize(pose, base(pose).w, plan.poseH);
        resize(center, base(center).w, plan.centerH);
        resize(exp, base(center).w, plan.expH);
        resize(loot, base(center).w, plan.lootH);
        resize(prestige, base(prestige).w, plan.prestigeH);
        tall('expRow', plan.expRowH);
        tall('lootRow', plan.lootRowH);
        this._sizeExpCells(plan.expBig);
        if (buttons) {
            const k = plan.buttonRowH / Math.max(1, base(buttons).h);
            resize(buttons, base(buttons).w, plan.buttonRowH);
            for (const id of ['buttonTopRow', 'buttonBottomRow', 'btnReportToggle', 'btnAgain', 'btnHome']) {
                const node = binder.getNode(id);
                if (node) resize(node, base(node).w, base(node).h * k);
            }
        }
        const slot = binder.getNode('heroPoseSlot');
        const info = binder.getNode('heroInfo');
        if (slot && info) {
            const ratio = plan.poseH > base(pose).h * 1.3 ? 0.56 : 0.36;
            resize(slot, ratio > 0.36 ? base(pose).w * ratio : base(slot).w, plan.poseH);
            const infoW = ratio > 0.36 ? base(pose).w * (0.96 - ratio) : base(info).w;
            resize(info, infoW, plan.poseH);
            this._groupHeroText(infoW);
        }
        for (const node of [exp, loot, prestige, pose, center, row, buttons]) relayoutIgnoringPlates(node?.getComponent(Layout));
        this.refitHeroAvatar();
    }

    /** Upright experience cells: large or compact portrait, level plate below the portrait instead of on it */
    private _sizeExpCells(big: boolean): void {
        const binder = this._binder!;
        const { cellW, ring, mask } = big ? EXP_CELL_BIG : EXP_CELL_SMALL;
        const cellH = big ? VICTORY_PORTRAIT_ROWS.expCellBig : VICTORY_PORTRAIT_ROWS.expCell;
        const textW = cellW - ring - EXP_CELL_GAP;
        const resize = (id: string, w: number, h?: number): void => {
            const size = binder.getNode(id)?.getComponent(UITransform);
            size?.setContentSize(w, h ?? size.contentSize.height);
        };
        const grid = binder.getNode('expRow')?.getComponent(Layout);
        if (grid) {
            grid.constraintNum = big ? 1 : VICTORY_PORTRAIT_ROWS.expColumns;
            grid.cellSize = new Size(cellW, cellH);
        }
        for (let i = 0; i < VICTORY_EXP_VISIBLE_MAX; i++) {
            resize(`expCell${i}`, cellW, cellH);
            resize(`expAvatarRing${i}`, ring, ring);
            resize(`expAvatarMask${i}`, mask, mask);
            resize(`expAvatar${i}`, mask, mask);
            resize(`expTextCol${i}`, textW, cellH);
            for (const id of ['expName', 'expGain', 'expBarTrack', 'expNote']) resize(`${id}${i}`, textW);
            relayoutIgnoringPlates(binder.getNode(`expCell${i}`)?.getComponent(Layout));
            relayoutIgnoringPlates(binder.getNode(`expTextCol${i}`)?.getComponent(Layout));
            const holder = binder.getNode(`expAvatarRing${i}`);
            holder?.setPosition(holder.position.x, EXP_PLATE_DROP / 2, 0);
            const plate = binder.getNode(`expLvBadge${i}`)?.getComponent(Widget);
            if (plate) {
                plate.bottom = -EXP_PLATE_DROP;
                plate.updateAlignment?.();
            }
            binder.getNode(`expAvatarMask${i}`)?.getComponent(Widget)?.updateAlignment?.();
            binder.getNode(`expMvp${i}`)?.getComponent(Widget)?.updateAlignment?.();
        }
        relayoutIgnoringPlates(grid);
    }

    /** 直式「主將」與名字靠左疊成一組、放在欄中間（子標籤的百分比寬只在建立時換算，要自己改） */
    private _groupHeroText(width: number): void {
        let y = 0;
        for (const id of ['heroTitle', 'heroName']) {
            const node = this._binder?.getNode(id);
            const size = node?.getComponent(UITransform);
            const label = node?.getComponent(Label);
            if (!node || !size || !label) continue;
            const line = Math.ceil(label.fontSize * 1.4);
            size.setAnchorPoint(0.5, 0.5);
            size.setContentSize(width, line);
            node.setPosition(0, id === 'heroTitle' ? line / 2 : y - line / 2, 0);
            label.horizontalAlign = Label.HorizontalAlign.LEFT;
            y = 0;
        }
    }

    /** 經驗頭像：有圖就填進圓框；載不到寫姓氏，不留黑圓 */
    private _fillExpAvatar(sprite: Sprite, frame: SpriteFrame | null, name: string): void {
        const holder = sprite.node.parent;
        const mask = holder?.getComponent(UITransform)?.contentSize;
        if (!holder || !mask) return;
        let surname = holder.getChildByName('Surname');
        if (!frame) {
            sprite.spriteFrame = null;
            if (!surname) {
                surname = new Node('Surname');
                surname.layer = holder.layer;
                surname.addComponent(UITransform);
                surname.addComponent(Label);
                holder.addChild(surname);
            }
            const label = surname.getComponent(Label)!;
            label.string = name.slice(0, 1);
            label.fontSize = Math.round(mask.height * 0.6);
            label.lineHeight = Math.round(mask.height * 0.7);
            surname.active = true;
            return;
        }
        if (surname) surname.active = false;
        applyAvatarKeepRatio(sprite, frame, { w: mask.width, h: mask.height });
    }

    /** 經驗、戰利品數量、聲望的數字跳上去 */
    private _countUp(view: VictoryResultPresentation): void {
        if (loadReduceMotionPref()) return;
        const ids = [
            ...view.exp.slice(0, VICTORY_EXP_VISIBLE_MAX).map((_, i) => `expGain${i}`),
            ...view.loot.slice(0, LOOT_SLOT_COUNT).map((_, i) => `lootQty${i}`),
            'prestigeFame',
        ];
        for (const id of ids) countUpLabel(this._binder?.getLabel(id));
    }

    /** 設定下一步建議（已翻譯）；須在 show() 前呼叫。 */
    setNextStep(text: string | null): void {
        this._nextStepText = text;
    }

    /**
     * 顯示下一步建議一行。版面預留了這一行的高度（mainRow 已縮），沒有建議時把預留高度平分進列距，
     * 內容不會擠在上方、空白留在底部。
     */
    private _applyNextStep(): void {
        const node = this._binder?.getNode('nextStepLabel');
        const layout = this._binder?.getNode('victoryCard')?.getComponent(Layout);
        if (!node || !layout) return;
        if (this._cardBaseSpacing < 0) this._cardBaseSpacing = layout.spacingY;
        const base = this._cardBaseSpacing;
        const taken = writeNextStepLine(node, this._nextStepText, base);
        const reserved = (node.getComponent(UITransform)?.contentSize.height ?? 0) + base;
        // 列間隙：直式版面四列（多一條戰報折疊列）三個間隙，橫式三列兩個
        const gaps = this._binder?.getNode('foldRow') ? 3 : 2;
        layout.spacingY = taken > 0 ? base : base + reserved / gaps;
        relayoutIgnoringPlates(layout);
    }

    /** 不可重打（例如年終守城）時藏起「再來一場」 */
    setReplayAllowed(allowed: boolean): void {
        this._setActive('btnAgain', allowed);
    }

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        this._binder = binder;
        this._expTitle = binder.getLabel('sectionExp')?.string ?? '';
        // 經驗頭像圓形遮罩（只加一次；節點隨版面預建，之後只換圖）
        for (let i = 0; i < VICTORY_EXP_VISIBLE_MAX; i++) {
            const holder = binder.getNode(`expAvatarMask${i}`);
            if (holder && !holder.getComponent(Mask)) holder.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
        }
        this._dressPremium(binder);
        for (const id of RESULT_BUTTON_IDS) {
            const label = binder.getNode(id)?.getComponentInChildren(Label) ?? null;
            if (label && !this._buttonSrc.has(id)) this._buttonSrc.set(id, label.string);
        }
        this._fitButtons();
        this._bindClick('btnHome', () => this._handlers.onHome?.());
        this._bindClick('btnAgain', () => this._handlers.onAgain?.());
        this._bindClick('btnReportToggle', () => this._toggleReport());
    }

    /** 尊爵外觀：寶藍面板＋金框；回大廳金、其餘寶藍（只換外觀） */
    private _dressPremium(binder: UITemplateBinder): void {
        dressResultButton(binder.getNode('btnHome'), 'primary');
        for (const id of ['btnAgain', 'btnReportToggle', 'lootMore']) dressResultButton(binder.getNode(id), 'secondary');
        // 直式版面整張放大過，金框不能跟著再放大，否則角花壓到標題與戰利品
        const zoom = (): number => this.node.scale?.x || 1;
        void dressResultPanel(binder.getNode('victoryCard'), RESULT_POPUP_FILL.card, true, zoom);
        // 橫式區塊矮，九宮格角花會壓到小標：只鋪底色
        const framed = !!binder.getNode('heroInfo');
        for (const id of ['poseColumn', 'expPanel', 'lootPanel', 'prestigePanel']) {
            void dressResultPanel(binder.getNode(id), RESULT_POPUP_FILL.panel, framed, zoom);
        }
        void dressResultPanel(binder.getNode('reportBody'), RESULT_POPUP_FILL.panel, true, zoom);
        for (let i = 0; i < LOOT_SLOT_COUNT; i++) void dressResultPanel(binder.getNode(`lootSlot${i}`), RESULT_POPUP_FILL.card, false);
        raiseResultFonts(binder.getNode('victoryCard'));
    }

    /** 轉向或視窗改大小後由 ResultPopupComposite 呼叫 */
    fitSafeArea(): void {
        fitResultCardToSafeArea(this._binder?.getNode('victoryCard'));
        this._fitButtons();
    }

    /** 設定戰報（首功、勝因）文字（已翻譯）；須在 show() 前呼叫。null＝沒有戰報。 */
    setReportText(text: string | null): void {
        this._reportText = text;
    }

    /** 寫入戰報文字；沒有戰報時藏起折疊鈕，並收起上一場留下的浮層 */
    private _applyReport(): void {
        const binder = this._binder;
        if (!binder) return;
        binder.setTexts({ reportText: this._reportText ?? '' });
        this._setActive('btnReportToggle', this._reportText !== null);
        this._setActive('buttonTopRow', this._reportText !== null);
        this._setActive('reportBody', false);
    }

    /**
     * 打開／收合戰報（Issue #4849）：原本 reportBody 高度 0% 又沒有文字，按了看不出變化。
     * 打開時把它移到結算卡外層、浮在折疊列上方，高度依行數，不擠動卡片裡的其他列。
     */
    private _toggleReport(): void {
        const binder = this._binder;
        const body = binder?.getNode('reportBody');
        // 橫式版面的戰報鈕併在按鈕列，沒有獨立折疊列
        const fold = binder?.getNode('foldRow') ?? binder?.getNode('buttonRow');
        if (!binder || !body || !fold || this._reportText === null) return;
        if (body.active) {
            body.active = false;
            return;
        }
        const host = fold.parent?.parent ?? fold.parent;
        // 直式：底邊對齊戰利品面板的上緣，往上浮在主將那塊，戰利品格全部看得到
        const loot = binder.getNode('heroInfo') ? binder.getNode('lootPanel') : null;
        const foldTf = (loot ?? fold).getComponent(UITransform);
        const bodyTf = body.getComponent(UITransform);
        if (!host || !foldTf || !bodyTf) return;
        if (body.parent !== host) body.setParent(host);
        const label = binder.getLabel('reportText');
        const lineHeight = label ? Math.max(label.lineHeight, label.fontSize * 1.2) : 30;
        const hostTf = host.getComponent(UITransform);
        // 折疊列上緣換算到外層座標
        const foldTopWorld = foldTf.convertToWorldSpaceAR(new Vec3(0, foldTf.height * (1 - foldTf.anchorY), 0));
        const foldTop = hostTf ? hostTf.convertToNodeSpaceAR(foldTopWorld) : foldTopWorld;
        const plan = planVictoryReportPanel({
            lines: this._reportText.split('\n').length,
            lineHeight,
            // 直式面板有金框角花，字離上下緣要遠一點
            padding: loot ? REPORT_PADDING_PORTRAIT : 12,
            foldTopY: foldTop.y,
            maxHeight: hostTf ? hostTf.height * 0.5 : 400,
        });
        bodyTf.setAnchorPoint(0.5, 0.5);
        bodyTf.setContentSize(foldTf.width, plan.height);
        const foldCenterWorld = foldTf.convertToWorldSpaceAR(new Vec3(0, 0, 0));
        const foldCenter = hostTf ? hostTf.convertToNodeSpaceAR(foldCenterWorld) : foldCenterWorld;
        body.setPosition(foldCenter.x, plan.centerY, 0);
        body.active = true;
        body.setSiblingIndex(host.children.length - 1);
    }

    private _bindClick(id: string, fn: () => void): void {
        const button: Button | null = this._binder?.getButton(id) ?? null;
        button?.node.on(Button.EventType.CLICK, fn, this);
    }

    /** 星形圖：亮＝金色帶光暈，暗＝褐灰；狀態沒變就不重畫。 */
    private _drawStar(index: number, lit: boolean): void {
        if (this._starDrawn[index] === lit) return;
        const node = this._binder?.getNode(`star${index}`);
        if (!node) return;
        const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
        const size = node.getComponent(UITransform)?.width ?? 100;
        const outer = size * STAR_OUTER;
        const inner = size * STAR_INNER;
        const trace = (scale: number): void => {
            for (let k = 0; k < 10; k++) {
                const r = (k % 2 === 0 ? outer : inner) * scale;
                const a = Math.PI / 2 + (k * Math.PI) / 5;
                const x = Math.cos(a) * r;
                const y = Math.sin(a) * r - size * 0.02;
                if (k === 0) g.moveTo(x, y);
                else g.lineTo(x, y);
            }
            g.close();
        };
        g.clear();
        if (lit) {
            g.fillColor = hexColor(STAR_LIT.glow, 70);
            trace(1.18);
            g.fill();
        }
        const style = lit ? STAR_LIT : STAR_DIM;
        g.fillColor = hexColor(style.fill);
        g.strokeColor = hexColor(style.stroke);
        g.lineWidth = Math.max(3, size * 0.045);
        g.lineJoin = Graphics.LineJoin.ROUND;
        trace(1);
        g.fill();
        g.stroke();
        this._starDrawn[index] = lit;
    }

    /** 稀有度外框：只在 R／SR／SSR 畫一圈圓角框；節點第一次需要時才建、之後重用，換稀有度才重畫。 */
    private _setLootRim(index: number, rarity: string): void {
        const slot = this._binder?.getNode(`lootSlot${index}`);
        if (!slot) return;
        const color = LOOT_RARITY_RIM[rarity];
        let rim = slot.getChildByName(LOOT_RIM_NODE);
        if (!color && !rim) return;
        if (!rim) {
            rim = new Node(LOOT_RIM_NODE);
            rim.layer = slot.layer;
            rim.addComponent(UITransform);
            slot.addChild(rim);
        }
        rim.active = color !== undefined;
        if (!color || this._lootRimRarity[index] === rarity) return;
        const size = slot.getComponent(UITransform)?.contentSize;
        const w = size?.width ?? 124;
        const h = size?.height ?? 124;
        const g = rim.getComponent(Graphics) ?? rim.addComponent(Graphics);
        g.clear();
        g.lineWidth = 5;
        g.strokeColor = hexColor(color);
        g.roundRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 12);
        g.stroke();
        this._lootRimRarity[index] = rarity;
    }

    private _setButtonText(id: string, text: string): void {
        this._buttonSrc.set(id, text);
        this._fitButton(id);
    }

    /** 結算鈕文字：原文記在 _buttonSrc，依鈕寬與字級換成「一行或平均兩行」（見 fitResultButtonText） */
    private _fitButton(id: string): void {
        const node = this._binder?.getNode(id) ?? null;
        const label = node?.getComponentInChildren(Label) ?? null;
        const src = this._buttonSrc.get(id);
        if (!node || !label || src === undefined) return;
        const width = (node.getComponent(UITransform)?.width ?? 0) - RESULT_BUTTON_TEXT_PAD * 2;
        const base = this._buttonFont.get(id) ?? label.fontSize;
        this._buttonFont.set(id, base);
        // 字級下限：與 raiseResultFonts 同一把尺（最小可讀 11 CSS px）
        const minFont = Math.min(base, Math.ceil(RESULT_BUTTON_MIN_CSS / currentScreenCssScale()));
        const fit = fitResultButtonText(src, width, base, minFont);
        const text = fit.lines.join('\n');
        if (label.fontSize !== fit.font) label.fontSize = fit.font;
        if (label.string !== text) label.string = text;
    }

    private _fitButtons(): void {
        for (const id of RESULT_BUTTON_IDS) this._fitButton(id);
    }

    private _setActive(id: string, active: boolean): void {
        const node: Node | null = this._binder?.getNode(id) ?? null;
        if (node && node.active !== active) node.active = active;
    }

    /** 經驗條：填充寬度 = 軌道寬度 × 比例 */
    private _setFillRatio(fillId: string, trackId: string, ratio: number): void {
        const track = this._binder?.getNode(trackId)?.getComponent(UITransform);
        const fill = this._binder?.getNode(fillId)?.getComponent(UITransform);
        if (!track || !fill) return;
        fill.setContentSize(track.width * Math.min(1, Math.max(0, ratio)), fill.height);
    }

    private _setAvatar(imageId: string, generalId: string | null, seq: number, name = ''): void {
        const sprite: Sprite | null = this._binder?.getSprite(imageId) ?? null;
        if (!sprite) return;
        const hero = imageId === 'heroAvatar';
        if (!generalId) {
            sprite.spriteFrame = null;
            dropBorrow(sprite.node);
            if (hero) this._heroFrame = null;
            return;
        }
        // 直式的主將欄夠高，用全身立繪；沒有立繪的退回頭像
        const full = hero && !!this._binder?.getNode('heroInfo');
        borrowInto(sprite.node, async () => (full ? await borrowGeneralPortrait(generalId) : null) ?? borrowGeneralAvatar(generalId))
            .then((frame: SpriteFrame | null) => {
                if (seq !== this._avatarSeq || !sprite.isValid) return;
                if (!hero) { this._fillExpAvatar(sprite, frame, name); return; }
                if (!frame) return;
                this._heroFrame = frame;
                this.refitHeroAvatar();
            })
            .catch(() => { if (!hero && seq === this._avatarSeq && sprite.isValid) this._fillExpAvatar(sprite, null, name); });
    }

    /**
     * 主將立繪依「框當下的尺寸」等比重算（轉向重排時由 ResultPopupComposite 呼叫）。
     * 框 = heroPoseSlot 寬 × HERO_AVATAR_WIDTH_RATIO、高 100%，對應 result-popup-victory.json 的 HeroAvatar 90%／100%。
     */
    refitHeroAvatar(): void {
        const sprite = this._binder?.getSprite('heroAvatar') ?? null;
        const slot = this._binder?.getNode('heroPoseSlot')?.getComponent(UITransform);
        if (!sprite || !slot || !this._heroFrame || !sprite.isValid) return;
        const box = { w: slot.contentSize.width * HERO_AVATAR_WIDTH_RATIO, h: slot.contentSize.height };
        applyAvatarKeepRatio(sprite, this._heroFrame, box);
    }
}

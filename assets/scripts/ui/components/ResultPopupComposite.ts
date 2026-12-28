// @spec-source → 見 docs/cross-reference-index.md (UCUF Wave 2)
/**
 * ResultPopupComposite — 戰鬥結果彈窗（Composite 版）
 * Wave 2 migration from ResultPopup - shows victory/defeat/stalemate results
 */
import { relayoutIgnoringPlates } from '../core/PlateSafeLayout';
import { dressResultButton, dressResultPanel, RESULT_POPUP_FILL } from './PremiumResultPopupSkin';
import { _decorator, BlockInputEvents, Button, Color, Graphics, Label, Layout, Mask, Node, ScrollView, Sprite, SpriteFrame, Tween, tween, UIOpacity, UITransform, Vec3, Widget, view } from 'cc';
import { CompositePanel } from '../core/CompositePanel';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { borrowGeneralAvatar, type BorrowedPortrait } from '../core/GeneralAvatarLoader';
import { borrowInto, dropBorrow } from '../core/AvatarBorrows';
import { bindAvatarTalk } from '../core/AvatarTalkBubble';
import { playTitleFreeze } from '../core/TitleFreezeOverlay';
import type { AwakeningFreezeTiming } from '../../shared/interfaces/IBattleUIComponents';
import { resultPopupTone } from '../../shared/ResultPopupTone';
import { bringNodeToFront } from '../core/NodeBringToFront';
import { battleOverlayArbiter } from '../../core/systems/BattleOverlayPriority';
import { stretchWidgetToParent } from '../core/WidgetStretch';
import { ResultDetailsBuffer } from '../../shared/ResultDetailsBuffer';
import { awaitWithTimeout } from '../../core/utils/AwaitGuard';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { services } from '../../core/managers/ServiceLoader';
import { buildResultSections, RESULT_SECTION_TITLE, type ResultDetailRow, type ResultReliefView } from '../../shared/ResultDetailSections';
import { currentScreenCssScale, readableText } from '../core/ReadableText';
import type { ThemeService } from '../core/ThemeService';
import { enforceTouchMinDesign } from '../core/TouchTargetMin';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import { planResultReveal, touchButtonHeight } from '../../shared/ResultRevealPlan';
import { veilBeneath } from '../core/DrawVeil';
import { VictoryResultComposite } from './VictoryResultComposite';
import { applyAvatarKeepRatio } from './AvatarContain';
import { classicCardZoom, pickResultFitSize, victoryPanelFit, victoryPanelNeedsRebuild, type FitSize, resultDetailGrowth, stackResultRow } from './ResultFitSize';
import { resolveResultLayout, victoryReportText, type VictoryResultPresentation } from './VictoryResultPresenter';
import { NEXT_STEP_NODE_NAME, writeNextStepLine } from './ResultNextStepLine';
import { BATTLE_RESULT_SWITCH, battleResultInputOf } from '../coreux/BattleResultWire';
import { BattleResultPage } from '../coreux/BattleResultPage';
import { peekOrientation } from '../core/OrientationManager';

/** 結算畫面規格掛載的等待上限（毫秒，PROG-2-9404）：畫面規格或皮膚下載 404／卡住時不能讓玩家永遠看不到結果 */
const RESULT_MOUNT_MAX_MS = 15000;

/** 勝利版面子節點名（PROG-2-11494）；與舊結算卡並存，切換時只改 active */
const VICTORY_PANEL_NODE = 'VictoryResult';

const { ccclass } = _decorator;

export interface BattleResult {
    resultType: 'victory' | 'defeat' | 'stalemate';
    title: string;
    description: string;
    rewards?: string;
}

/** 主動撤退的結算說明（#2107-2） */
export const RETREAT_DESCRIPTION = '主動撤退，本場判定戰敗。';

/**
 * 依結束原因改寫說明第一行（PROG-2-9414）：主將倒下、回合用盡、奪營都不是「敵方突破防線」。
 * 沒對應的原因就用勝敗預設文案。cause 對應 BattleVictoryResolver 的 BattleEndCause。
 */
export const RESULT_CAUSE_DESCRIPTION: Readonly<Record<string, Partial<Record<BattleResult['resultType'], string>>>> = {
    general: { defeat: '主將倒下，我軍潰敗，再接再厲！' },
    fortress: { victory: '我軍攻破敵方城寨，取得大勝！', stalemate: '雙方城寨皆破，平手收兵。' },
    'time-up': { defeat: '時限已到仍未破敵，我軍鳴金撤兵。', victory: '時限已到，敵軍鳴金退兵，我方獲勝！' },
    camp: { victory: '我軍奪下敵營，敵軍不戰自潰！' },
    // PROG-2-9703：極速決戰是戰力模擬，城寨與主將都還在，不能說「敵方突破防線」
    auto: { victory: '極速決戰：敵軍潰散，我軍大獲全勝！', defeat: '極速決戰：我軍不支，只得收兵撤退。', stalemate: '極速決戰：日暮鳴金，雙方各自收兵。' },
};

/** 已有多語系的結束原因文案（PROG-2-9424）；找不到翻譯時用 RESULT_CAUSE_DESCRIPTION 的中文 */
const RESULT_CAUSE_I18N: Readonly<Record<string, Partial<Record<BattleResult['resultType'], string>>>> = {
    'general': { defeat: 'ui.result.cause.general_defeat' },
    'fortress': { victory: 'ui.result.cause.fortress_victory', stalemate: 'ui.result.cause.fortress_stalemate' },
    'time-up': { victory: 'ui.result.cause.time_up_victory', defeat: 'ui.result.cause.time_up_defeat' },
    'camp': { victory: 'ui.result.cause.camp_victory' },
    'auto': { victory: 'ui.result.cause.auto_victory', defeat: 'ui.result.cause.auto_defeat', stalemate: 'ui.result.cause.auto_stalemate' },
};

/** 取翻譯；多語系還沒載入或缺鍵（t 回傳鍵本身）時用預設中文 */
function tr(key: string, fallback: string): string {
    try {
        const text = services().i18n?.t(key);
        return text && text !== key ? text : fallback;
    } catch {
        return fallback;
    }
}

/** 結算明細排版（PROG-2-9424）：字級固定不縮，放不下就捲動 */
const DETAIL_STYLE = {
    headerFontSize: 28,
    headerLineHeight: 40,
    headerColor: new Color(232, 190, 96, 255),
    headerRuleColor: new Color(138, 106, 47, 200),
    rowFontSize: 26,
    rowLineHeight: 36,
    rowPadding: 6,
    keyWidth: 200,
    keyGap: 20,
    keyColor: new Color(214, 178, 110, 255),
    valueColor: new Color(243, 227, 184, 255),
    zebraColor: new Color(232, 190, 96, 22),
    /** 左右內縮；右側多留給捲軸 */
    insetLeft: 20,
    insetRight: 32,
} as const;

type DetailStyle = { -readonly [K in keyof typeof DETAIL_STYLE]: (typeof DETAIL_STYLE)[K] extends number ? number : (typeof DETAIL_STYLE)[K] };

/** 勝負說明（頭像旁大字）在皮膚 popup.label.verdict 的字級 */
const VERDICT_FONT = { fontSize: 32, lineHeight: 42 } as const;
/** 戰報重點收合時明細區的最低高度（PROG-2-10860），避免只剩一兩行時區塊過扁 */
const DETAIL_MIN_HEIGHT = 120;
/** Least visible height inside the highlights frame when the card is crowded (design units) */
const DETAIL_MIN_VIEW = 100;
/** 結算按鈕觸控下限（螢幕 CSS px） */
const RESULT_TOUCH_MIN_PX = 48;
/** 橫屏主要按鈕（返回大廳、再戰、建議）觸控下限；直屏的舊卡只在阿米小教學出現，高度沒有餘裕，維持 48 */
const RESULT_MAIN_TOUCH_PX = 60;

/**
 * 手機小螢幕放大明細字（PROG-2-9433）：812×375 時 26px 只剩約 9 CSS px，放大到至少 12 CSS px；
 * 欄名寬度跟著字級等比放大。桌機縮放夠大時原樣回傳，照網頁原稿。
 */
function detailStyleFor(cssScale: number, theme: ThemeService | null = null): DetailStyle {
    // 顏色走主題 settle.* token（換季／節慶整套換色）；沒有主題服務時用 DETAIL_STYLE 預設
    void theme;
    const header = readableText(DETAIL_STYLE.headerFontSize, DETAIL_STYLE.headerLineHeight, cssScale);
    const row = readableText(DETAIL_STYLE.rowFontSize, DETAIL_STYLE.rowLineHeight, cssScale);
    const grow = row.fontSize / DETAIL_STYLE.rowFontSize;
    return {
        ...DETAIL_STYLE,
        // 結算窗改戰場深金風（PROG-2-10322）：底色是深漆，文字固定用淺金色，不再讀淺紙底用的 settle.* 深色字 token
        headerFontSize: header.fontSize,
        headerLineHeight: header.lineHeight,
        rowFontSize: row.fontSize,
        rowLineHeight: row.lineHeight,
        keyWidth: Math.round(DETAIL_STYLE.keyWidth * grow),
    };
}

/** 結算窗背後的整面遮罩：不透明深藍，戰場不露出，也不是死黑 */
const MASK_NODE = 'ResultMask';
const MASK_COLOR = new Color(12, 29, 64, 255);
/** 遮罩比可見畫面大一圈，避開取整與轉向當下的尺寸落差 */
const MASK_OVERSCAN = 1.2;

/** 阿米對話框：版面原高、字到框緣的留白、卡下方與明細框的間隔（設計單位） */
const AMI_MIN_HEIGHT = 150;
const AMI_PAD = { x: 24, y: 16, gap: 6, below: 32 } as const;

/** 舊結算卡版面尺寸（result-popup-main.json 的 Card） */
const CLASSIC_CARD = { w: 1120, h: 944 } as const;
/** 明細區內容離金框的距離（螢幕 CSS px）：上緣避開角花，其餘避開框線 */
const DETAIL_INSET_CSS = { top: 16, side: 8, bottom: 14 } as const;

/** 轉向後等這麼久（秒）再重建勝利版面，拖拉視窗時不會每一格都重建 */
const VICTORY_REBUILD_DELAY_SEC = 0.12;

@ccclass('ResultPopupComposite')
export class ResultPopupComposite extends CompositePanel {
    private _binder: UITemplateBinder | null = null;
    /** 「再戰一次」是否可用（年終守城不可重打，PROG-2-9426） */
    private _replayAllowed = true;
    /** 「下一步建議」一句話（PROG-2-11603，勝利與戰敗共用規則）；null＝不顯示 */
    private _nextStepText: string | null = null;
    /** 阿米敗戰小教學卡內容（PROG-2-10322）；null＝不顯示。顯示時免費重打鈕取代再戰鈕 */
    private _amiCard: { tag: string; line: string; name: string; retry: string } | null = null;
    /** 明細捲動區原本的高度（阿米卡顯示時讓出空間，隱藏時還原） */
    private _scrollBaseHeight = 0;
    /** 結算卡原本的高度（戰報重點收合時縮高，展開時還原） */
    private _cardBaseHeight = 0;
    /** 戰報重點收合時明細內容需要的高度；null＝不收縮（展開或沒有重點） */
    private _compactDetailHeight: number | null = null;
    /** 返回大廳鈕原本的寬度（藏起再戰鈕時拉寬，恢復時還原） */
    private _backBaseWidth = 0;
    /** 小螢幕加高展開鈕與按鈕列後多吃掉的設計高度（由明細區讓出，PROG-2-11071） */
    private _toggleGrowth = 0;
    private _rowGrowth = 0;
    /** Button heights as built, so touch growth can be recomputed after a rotation */
    private readonly _touchBase = new Map<Node, number>();
    private _isMounted = false;
    /** 主題服務：明細顏色取 settle.* token（PROG-2-9832 家族）；取不到用預設色 */
    private _theme: ThemeService | null = null;
    private _mounting: Promise<void> | null = null;
    private _visible = false;
    private _description = '';
    /** 結算窗掛載完成前追加的細項先存這裡，顯示後補上（PROG-2-9132） */
    private readonly _details = new ResultDetailsBuffer();
    /** 戰報重點三列（PROG-2-10137）；null＝沒有重點，直接顯示完整明細 */
    private _highlights: readonly ResultDetailRow[] | null = null;
    private _detailExpanded = false;
    /** 援兵救場呈現（PROG-2-10601）；null＝一般結算 */
    private _relief: ResultReliefView | null = null;
    /** 明細列節點池：結算窗重複使用，列節點只建一次，下一場重設文字（手機省節點） */
    private readonly _detailRows: Node[] = [];
    /** 這次結算窗是否減少動態（開啟時讀一次，決定卡片彈入、標題回彈與明細淡入是否播放） */
    private _reduceMotion = false;
    /** 上一次排版實際使用的明細列數（逐列淡入只動這些列） */
    private _activeRowCount = 0;
    /** 本次逐列淡入的列透明度節點；點擊結算卡可跳過到全部顯示 */
    private _revealRows: UIOpacity[] = [];
    /** 預載中的主將頭像（PROG-2-9427） */
    private _avatarPreload: { id: string; art: Promise<BorrowedPortrait | null> } | null = null;
    /** 這次結算窗等著換上的主將頭像；null 表示沒有要等的 */
    private _avatarPendingId: string | null = null;
    /** 勝利結算資料（PROG-2-11494）：戰場橋接層在 showResult 前設定；只有勝利分支會用，hide 後清掉 */
    private _victoryView: VictoryResultPresentation | null = null;
    /** 戰果頁新版（coreux）；開關關著就不建立、不顯示 */
    private _newPage: BattleResultPage | null = null;
    /** 勝利版面子節點（獎勵置中版），第一次勝利時才建立 */
    private _victoryPanel: VictoryResultComposite | null = null;
    /** 勝利版面建立當下的畫面尺寸；尺寸變了要整張重建（百分比列高只在建立時換算） */
    private _victoryBuiltSize: FitSize | null = null;
    /** 正在背後重建勝利版面，避免同時建兩張 */
    private _victoryRebuilding = false;

    /** 轉橫／轉直時重排結算窗（直屏轉橫後按鈕列掉出畫面，#第12版修錯 2）；只在窗開著時做 */
    private _onCanvasResize = (): void => {
        if (!this._visible || !this.node.isValid) return;
        this._refitLayout();
        // 父層 Popup 的尺寸可能晚一影格才跟上畫布，下一影格再重排一次
        this.scheduleOnce(() => { if (this._visible && this.node.isValid) this._refitLayout(); }, 0);
        // 等尺寸穩定再重建勝利版面（同一個 callback 重複排程只會跑一次）
        this.unschedule(this._rebuildVictoryPanelIfResized);
        this.scheduleOnce(this._rebuildVictoryPanelIfResized, VICTORY_REBUILD_DELAY_SEC);
    };

    /** 畫面尺寸與建立時不同就重建勝利版面；新版面好了才收掉舊的，失敗就留著舊的 */
    private _rebuildVictoryPanelIfResized = (): void => {
        const old = this._victoryPanel;
        const data = this._victoryView;
        if (this._victoryRebuilding || !this._visible || !this.node.isValid || !data || !old?.node.active) return;
        if (!victoryPanelNeedsRebuild(this._victoryBuiltSize, this._visibleSize())) return;
        this._victoryRebuilding = true;
        const next = this._createVictoryPanel();
        void this._fillVictoryPanel(next, data, false)
            .then(() => {
                this._victoryRebuilding = false;
                if (!this.node?.isValid) return;
                old.unmount();
                old.node.destroy();
                if (!this._visible) { next.node.active = false; return; }
                this._refitLayout();
                // 重建途中又轉向一次，或入帳後資料更新過，再補一次
                if (this._victoryView && this._victoryView !== data) this._showVictoryPanel(this._victoryView);
                this._rebuildVictoryPanelIfResized();
            })
            .catch((error) => {
                this._victoryRebuilding = false;
                UCUFLogger.warn(LogCategory.BATTLE, '[ResultPopupComposite] 轉向後重建勝利版面失敗，沿用原版面', error);
                this._victoryPanel = old;
                if (next.node?.isValid) next.node.destroy();
            });
    };

    private _visibleSize(): FitSize {
        const size = view.getVisibleSize();
        return { w: size.width, h: size.height };
    }

    /** 版面對齊與按鈕列重排；show 與畫面尺寸變動都會呼叫 */
    private _refitLayout(): void {
        // 轉向後節點尺寸要跟著重設；只在 show 設一次會沿用直式高度（按鈕列掉到畫面外）。
        // 尺寸優先取畫布可見尺寸（轉向當下即新值），父層較晚更新時不會拿到舊值（ResultFitSize.ts）。
        const parentTf = this.node.parent?.getComponent(UITransform)?.contentSize;
        const fit = pickResultFitSize({ w: view.getVisibleSize().width, h: view.getVisibleSize().height },
            parentTf ? { w: parentTf.width, h: parentTf.height } : null);
        this.node.getComponent(UITransform)?.setContentSize(fit.w, fit.h);
        this._coverScreen(fit);
        if (this._binder) this._applyTouchHeights(this._binder);
        this._binder?.getNode('Card')?.setScale(this._cardZoom(), this._cardZoom(), 1);
        this._applyDetailArea();
        stretchWidgetToParent(this.node.getComponent(Widget) ?? this.node.addComponent(Widget));
        const childWidgets = (this.node as unknown as { getComponentsInChildren?: (ctor: typeof Widget) => Widget[] })
            .getComponentsInChildren?.(Widget) ?? [];
        for (const widget of childWidgets) {
            widget.updateAlignment?.();
        }
        // 子層 Widget 對齊後，按鈕列與各 Layout 才拿到最終尺寸；前面先排的按鈕會留在對齊前的座標，
        // 造成畫面位置與命中區錯開（PROG-2-10474）。這裡補排一次並刷新世界矩陣。
        this._applyReplayVisibility();
        const subLayouts = (this.node as unknown as { getComponentsInChildren?: (ctor: typeof Layout) => Layout[] })
            .getComponentsInChildren?.(Layout) ?? [];
        for (const layout of subLayouts) relayoutIgnoringPlates(layout);
        // 勝利版面的立繪框隨版面變，依當下框尺寸重算比例
        this._victoryPanel?.refitHeroAvatar();
        this._victoryPanel?.fitSafeArea();
        this.node.updateWorldTransform?.();
        // 開著時轉向：明細字級跟著卡片縮放重算
        if (this._visible) {
            this._applyReadableVerdict();
            this._applyAmiCard();
            this._renderDetails(this._description.split('\n').slice(1));
        }
    }

    /** 整面遮罩：蓋滿可見畫面（直橫、轉向後都重畫）並吃掉點擊；排在暗幕之上、結算內容之下 */
    private _coverScreen(size: FitSize): void {
        let mask = this.node.getChildByName(MASK_NODE);
        if (!mask) {
            mask = new Node(MASK_NODE);
            mask.layer = this.node.layer;
            mask.addComponent(UITransform);
            mask.addComponent(Graphics);
            mask.addComponent(BlockInputEvents);
            this.node.addChild(mask);
            mask.setSiblingIndex?.((this.node.getChildByName('Overlay')?.getSiblingIndex() ?? -1) + 1);
        }
        mask.active = true;
        const width = size.w * MASK_OVERSCAN;
        const height = size.h * MASK_OVERSCAN;
        mask.getComponent(UITransform)?.setContentSize(width, height);
        const g = mask.getComponent(Graphics);
        if (!g?.clear) return;
        g.clear();
        g.fillColor = MASK_COLOR;
        g.rect(-width / 2, -height / 2, width, height);
        g.fill();
    }

    /** 舊結算卡目前的整張縮放 */
    private _cardZoom(): number {
        return classicCardZoom(this._visibleSize(), CLASSIC_CARD);
    }

    /** 卡上的字在螢幕上的實際縮放（畫面縮放 × 卡片放大） */
    private _cardCssScale(): number {
        return currentScreenCssScale() * this._cardZoom();
    }

    /** 明細區捲動視窗內縮，標題與列不壓在金框上；回傳上下吃掉的高度 */
    private _insetDetailView(): number {
        const scroll = this._binder?.getNode('DetailScroll');
        const port = scroll?.getChildByName?.('view');
        const widget = port?.getComponent(Widget);
        const outer = scroll?.getComponent(UITransform);
        if (!port || !widget || !outer) return 0;
        const top = Math.ceil(DETAIL_INSET_CSS.top / this._cardCssScale());
        const side = Math.ceil(DETAIL_INSET_CSS.side / this._cardCssScale());
        const bottom = Math.ceil(DETAIL_INSET_CSS.bottom / this._cardCssScale());
        widget.top = top;
        widget.bottom = bottom;
        widget.left = widget.right = side;
        widget.updateAlignment?.();
        const content = port.getChildByName('Content')?.getComponent(UITransform);
        content?.setContentSize(outer.contentSize.width - side * 2, content.contentSize.height);
        return top + bottom;
    }

    /** 按鈕自己的文字：略過共用材質底下的空字幕節點 */
    private _ownLabel(button: Node): Label | null {
        const own = button.getComponent(Label);
        if (own) return own;
        for (const child of button.children ?? []) {
            if (child.name.startsWith('PremiumHolder')) continue;
            const label = child.getComponent(Label);
            if (label) return label;
        }
        return button.children ? null : button.getComponentInChildren(Label);
    }

    protected onDestroy(): void {
        view.off('canvas-resize', this._onCanvasResize, this);
        this._releasePreload();
        this.unmount();
        this._isMounted = false;
        this._mounting = null;
    }

    /**
     * 結算窗開著時登記 result 層（PROG-2-11308）：一般提示與撤退提示讓路，不被結算窗蓋住；
     * 節點停用（收窗或離開戰場）才釋放，被壓下的提示在收窗後補播。
     */
    protected onDisable(): void {
        this._restoreBattle();
        battleOverlayArbiter().release('result');
    }

    /**
     * BattleScene.scene 的 Canvas/Popup 預設為 active=false 且尺寸為 100x100；
     * 必須在掛內容前先開啟節點、撐滿全螢幕尺寸並對齊，否則子層百分比佈局會以 100x100 建構（Issue #2159）。
     * 橫屏舊結算卡與直屏新戰果頁都掛在這個節點下，兩條路都要先走這裡。
     */
    private _openHost(): void {
        this.node.active = true;
        const parentSize = this.node.parent?.getComponent(UITransform)?.contentSize;
        const tf = this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
        tf.setContentSize(parentSize ? parentSize.width : 1920, parentSize ? parentSize.height : 1080);
        bringNodeToFront(this.node);
        stretchWidgetToParent(this.node.getComponent(Widget) ?? this.node.addComponent(Widget));
    }

    public async show(result: BattleResult): Promise<void> {
        this._restoreBattle();
        battleOverlayArbiter().claimOpen('result');
        this._openHost();

        if (!this._isMounted) {
            if (!this._mounting) {
                // 掛載失敗或逾時：不丟錯、不標記已掛載（下次顯示會重試），改走下方的保底結果卡
                this._mounting = awaitWithTimeout(this.mount('result-popup-screen').then(() => true), RESULT_MOUNT_MAX_MS, false,
                    { label: 'result-popup:mount', warn: (m, e) => UCUFLogger.warn(LogCategory.BATTLE, m, e) })
                    .then((ok) => { this._isMounted = ok; });
            }
            try { await this._mounting; } finally { this._mounting = null; }
        }

        this._description = result.description;
        this._reduceMotion = loadReduceMotionPref();
        this._theme = await services().specLoader.getThemeService().catch(() => null);
        if (!this.isValid) return;
        if (!this._isMounted) { this._showEmergencyCard(result); return; }
        // 第一行是勝負說明，放頭像旁大字；其餘明細分區排進捲動區（PROG-2-9424）
        const [verdict, ...detailLines] = result.description.split('\n');
        this._binder?.setTexts({
            TitleLabel: result.title,
            DescLabel: verdict ?? '',
        });
        if (this._binder) this._applyTouchHeights(this._binder);
        this._applyReadableVerdict();
        this._applyAmiCard();
        this._applyDetailToggle();
        this._renderDetails(detailLines);
        this._applyResultTone(result.resultType);
        // 勝利且有勝利資料 → 獎勵置中版；敗北、平手、撤退照舊（PROG-2-11494）
        const route = resolveResultLayout(result.resultType, this._victoryView !== null);
        this._setClassicVisible(route === 'classic');
        if (route === 'victory' && this._victoryView) this._showVictoryPanel(this._victoryView);
        // 地格標籤層、戰鬥紀錄等面板在場景載入後才加進 Canvas，會排在結算窗之上（PROG-2-1878）
        bringNodeToFront(this.node);
        // 場景裡的 Popup host 只設置中、固定 100×100，全螢幕深色遮罩跟著縮小看不到（規格書 §4.2，PROG-2-1879）
        this._refitLayout();

        this.node.active = true;
        this._visible = true;
        this._writeDetails(this._details.markShown());
        const opacity = this.node.getComponent(UIOpacity) ?? this.node.addComponent(UIOpacity);
        opacity.opacity = this._reduceMotion ? 255 : 0;
        // 窗完全不透明後底下的戰場才停畫；淡入中還看得到
        if (this._reduceMotion) this._veilBattle();
        else tween(opacity).to(0.3, { opacity: 255 }).call(() => this._veilBattle()).start();
        this._playRowReveal();
    }

    /**
     * 明細列逐列淡入（結算演出）：每列依 planResultReveal 的延遲淡入；減少動態時直接顯示。
     * 點結算卡任一處即跳過到全部顯示（_skipRowReveal）。
     */
    private _playRowReveal(): void {
        this._revealRows = [];
        const plan = planResultReveal(this._activeRowCount, this._reduceMotion);
        for (let i = 0; i < this._activeRowCount; i++) {
            const op = this._detailRows[i]?.getComponent(UIOpacity);
            if (!op) continue;
            Tween.stopAllByTarget(op);
            if (plan.rowFadeSec <= 0) {
                op.opacity = 255;
                continue;
            }
            op.opacity = 0;
            tween(op).delay(plan.rowDelays[i]).to(plan.rowFadeSec, { opacity: 255 }).start();
            this._revealRows.push(op);
        }
    }

    /** 點擊結算卡：逐列淡入還在跑就停掉，全部列直接顯示；沒有進行中的淡入時不做事 */
    private _skipRowReveal(): void {
        if (this._revealRows.length === 0) return;
        for (const op of this._revealRows) {
            if (!op.isValid) continue;
            Tween.stopAllByTarget(op);
            op.opacity = 255;
        }
        this._revealRows = [];
    }

    /**
     * 保底結果卡（PROG-2-9404）：畫面規格掛載失敗時，用一個 Label 按鈕顯示勝負並可返回大廳，
     * 玩家才不會卡在沒有結果、沒有出口的戰場。
     */
    private _showEmergencyCard(result: BattleResult): void {
        UCUFLogger.warn(LogCategory.BATTLE, '[ResultPopupComposite] 結算畫面掛載失敗，改顯示保底結果卡');
        let card = this.node.getChildByName('EmergencyResult');
        if (!card) {
            card = new Node('EmergencyResult');
            card.layer = this.node.layer;
            card.addComponent(UITransform).setContentSize(900, 300);
            card.addComponent(Label);
            card.addComponent(BlockInputEvents);
            this.node.addChild(card);
            card.addComponent(Button).node.on(Button.EventType.CLICK, this._onClickBack, this);
        }
        const label = card.getComponent(Label)!;
        label.fontSize = 44;
        label.lineHeight = 60;
        const causes = this._relief ? [this._relief.causeHeading, ...this._relief.causes.map((c) => `・${c}`)] : [];
        label.string = [result.title, result.description, ...causes, tr('ui.result.hint.return_lobby', '（點此返回大廳）')].join('\n');
        card.active = true;
        this.node.active = true;
        this._visible = true;
    }

    /** 「下一步建議」文字（已翻譯）：戰場橋接層在 showResult 前呼叫；null＝不顯示。勝利版面一併帶過去。 */
    public setNextStep(text: string | null): void {
        this._nextStepText = text;
    }

    /** 勝利結算資料（PROG-2-11494）：戰場橋接層在 showResult 前呼叫；null 表示沒有，勝利也走舊版。 */
    public setVictoryView(view: VictoryResultPresentation | null): void {
        this._victoryView = view;
    }

    /** 入帳完成後改用實際入帳值（倉庫滿會被截）；窗已開就原地更新文字，沒開就等 showResult 用 */
    public updateVictoryView(view: VictoryResultPresentation): void {
        if (this._victoryView === null) return;
        this._victoryView = view;
        this._newPage?.updateRewards(view);
        if (this._visible && this._victoryPanel?.node.active) this._showVictoryPanel(view);
    }

    /** 勝利版面顯示時收起舊結算卡（保留暗幕 Overlay）；舊版路徑整包還原。 */
    private _setClassicVisible(classic: boolean): void {
        for (const child of this.node.children) {
            if (child.name === VICTORY_PANEL_NODE) {
                child.active = !classic;
            } else if (child.name !== 'Overlay' && child.name !== MASK_NODE) {
                child.active = classic;
            }
        }
        if (classic && this._victoryPanel) this._victoryPanel.node.active = false;
    }

    /** 建立（只一次）勝利版面子節點並顯示；失敗就還原舊版，玩家仍有結果與出口。 */
    private _showVictoryPanel(view: VictoryResultPresentation): void {
        // 上一場建的版面若是另一個方向的尺寸，這一場直接重建
        const stale = this._victoryPanel;
        if (stale && !this._visible && !this._victoryRebuilding
            && victoryPanelNeedsRebuild(this._victoryBuiltSize, this._visibleSize())) {
            stale.unmount();
            stale.node.destroy();
            this._victoryPanel = null;
        }
        const panel = this._victoryPanel ?? this._createVictoryPanel();
        panel.node.active = true;
        this._fillVictoryPanel(panel, view, true).catch((error) => {
            UCUFLogger.warn(LogCategory.BATTLE, '[ResultPopupComposite] 勝利結算版面掛載失敗，改回舊版', error);
            if (!this.isValid) return;
            this._setClassicVisible(true);
        });
    }

    /** 新增一張空的勝利版面節點，記下建立當下的畫面尺寸 */
    private _createVictoryPanel(): VictoryResultComposite {
        const node = new Node(VICTORY_PANEL_NODE);
        node.layer = this.node.layer;
        const tf = node.addComponent(UITransform);
        const size = this._visibleSize();
        const { orientation, scale } = victoryPanelFit(size);
        node.setScale(scale, scale, 1); // Widget 拉滿時會用縮放反算節點尺寸
        if (size.w > 0 && size.h > 0) tf.setContentSize(size.w / scale, size.h / scale);
        this.node.addChild(node);
        stretchWidgetToParent(node.addComponent(Widget));
        this._victoryBuiltSize = size;
        this._victoryPanel = node.addComponent(VictoryResultComposite);
        this._victoryPanel.layoutOrientation = orientation;
        return this._victoryPanel;
    }

    private _fillVictoryPanel(panel: VictoryResultComposite, data: VictoryResultPresentation, celebrate: boolean): Promise<void> {
        // 星星下面沒有空位：三星還差什麼與下一步建議寫在同一行
        panel.setNextStep([data.starHint, this._nextStepText].filter(Boolean).join('　') || null);
        // 戰報（首功、勝因）：沿用結算窗的戰報重點列（Issue #4849）
        panel.setReportText(victoryReportText(this._highlights));
        return panel.show(data, {
            onHome: () => this._onClickBack(),
            onAgain: () => this._onClickReplay(),
        }, celebrate).then(() => panel.setReplayAllowed(this._replayAllowed));
    }

    private _unveil: (() => void) | null = null;

    private _veilBattle(): void {
        if (!this._visible || this._unveil || !this.node?.isValid) return;
        this._unveil = veilBeneath(this.node);
    }

    private _restoreBattle(): void {
        this._unveil?.();
        this._unveil = null;
    }

    public hide(): void {
        this._restoreBattle();
        this._newPage?.close();
        this._details.reset();
        this._relief = null;
        this._victoryView = null;
        this._highlights = null;
        this._detailExpanded = false;
        const emergency = this.node.getChildByName?.('EmergencyResult');
        if (emergency) emergency.active = false;
        if (!this._visible) return;
        this._visible = false;
        const opacity = this.node.getComponent(UIOpacity);
        if (opacity) {
            tween(opacity).to(0.2, { opacity: 0 }).call(() => {
                this.node.active = false;
                // 淡出途中又開了新的結算窗就不還
                if (!this._visible) this._releaseAvatar();
            }).start();
        } else {
            this.node.active = false;
            this._releaseAvatar();
        }
    }

    /** BattleScene 使用的結果 key 相容入口。 */
    /** generalId：我方主將（kebab id），結算窗上方顯示其頭像（PROG-2-1128）；沒有則留剪影 */
    public async showResult(result: string, details?: string, generalId?: string, retreated = false, cause?: string): Promise<void> {
        this._backRefused = false; // 每一場結算窗重新算（節點重用；阿米重打也走這裡）
        const typeMap: Record<string, BattleResult['resultType']> = {
            'player-win': 'victory', 'victory': 'victory',
            'enemy-win': 'defeat',   'defeat': 'defeat',
            'draw': 'stalemate',     'stalemate': 'stalemate',
        };
        const titleMap: Record<BattleResult['resultType'], string> = {
            victory: tr('ui.result.victory', '勝利'),
            defeat: tr('ui.result.defeat', '失敗'),
            stalemate: tr('ui.result.title.stalemate', '平手'),
        };
        const descMap: Record<BattleResult['resultType'], string> = {
            victory: tr('ui.result.desc.victory', '我方成功擊敗敵軍，取得大勝！'),
            defeat: tr('ui.result.desc.defeat', '敵方突破防線，再接再厲！'),
            stalemate: tr('ui.result.desc.stalemate', '雙方勢均力敵，不分勝負。'),
        };
        const resultType = typeMap[result] ?? 'stalemate';
        // 主動撤退也判戰敗，但標題與文案要說撤退（#2107-2）
        const retreat = retreated && resultType === 'defeat';
        // 回合用盡也帶 retreated（標題仍是「撤退」），但說明要講時限到，不是玩家主動撤退
        const causeZh = cause ? RESULT_CAUSE_DESCRIPTION[cause]?.[resultType] : undefined;
        const causeKey = cause ? RESULT_CAUSE_I18N[cause]?.[resultType] : undefined;
        const causeDesc = causeZh && causeKey ? tr(causeKey, causeZh) : causeZh;
        // 援兵救場不是打出來的大勝：標題與說明都換掉，也不套結束原因文案（PROG-2-10601）
        const relief = resultType === 'victory' ? this._relief : null;
        const desc = relief?.summary ?? causeDesc ?? (retreat ? tr('ui.result.desc.retreat', RETREAT_DESCRIPTION) : descMap[resultType]);
        // 頭像跟掛載同時開始載；結算窗開出來時還沒載好就先藏著（PROG-2-9427）
        // 阿米敗戰小教學卡目前只畫在舊結算卡上：有卡就先走舊畫面，新頁上的卡位待設計圖後再接（#4796 派工 12:50）
        if (BATTLE_RESULT_SWITCH.enabled && this._amiCard === null && peekOrientation() === 'portrait') {
            const lookup = (key: string, ...args: string[]): string => services().i18n?.t(key, ...args) ?? key;
            const input = battleResultInputOf({
                lookup,
                show: { result, generalId, retreated, cause },
                // 只傳已知的說明（援兵、結束原因）；沒有就空，由 wire 依結束原因挑主因或換中性句，不用「突破防線」等預設句
                verdict: relief?.summary ?? causeDesc ?? '',
                nextStep: this._nextStepText,
                victory: this._victoryView,
                highlights: this._highlights,
                replayAllowed: this._replayAllowed,
                // 開窗前已經追加的行一起帶上；之後追加的走 _writeDetails 轉給新頁
                details: [...(details ? details.split('\n') : []), ...this._details.markShown()],
            });
            this._newPage ??= new BattleResultPage(this.node, {
                onRetry: () => this._onClickReplay(),
                onLobby: () => this._onClickBack(),
            }, lookup);
            // 宿主沒打開整頁看不到；記成開著，hide() 才會把宿主收掉、轉向時才會重排
            this._restoreBattle();
            battleOverlayArbiter().claimOpen('result');
            this._openHost();
            if (this._isMounted) this._setClassicVisible(false);
            this._newPage.open(input);
            this._visible = true;
            const hostOpacity = this.node.getComponent(UIOpacity);
            if (hostOpacity) hostOpacity.opacity = 255;
            return;
        }
        this.preloadAvatar(generalId);
        this._avatarPendingId = generalId ?? null;
        await this.show({
            resultType,
            title: retreat ? tr('ui.result.title.retreat', '撤退') : relief?.title ?? titleMap[resultType],
            description: details ? `${desc}\n${details}` : desc,
        });
        this._applyReplayVisibility();
        void this._applyGeneralAvatar(generalId);
    }

    /** 設定下一次結算窗要不要顯示「再戰一次」；不可重打時返回大廳鈕佔滿整列 */
    public setReplayAllowed(allowed: boolean): void {
        this._replayAllowed = allowed;
        this._applyReplayVisibility();
    }

    /** 設定下一次結算窗的戰報重點（首功、最強技能、勝敗原因）；傳 null 或空陣列就維持完整明細 */
    public setHighlights(rows: readonly ResultDetailRow[] | null): void {
        this._highlights = rows && rows.length > 0 ? rows : null;
        this._detailExpanded = false;
        this._applyDetailToggle();
    }

    /** 設定下一次結算窗改用援兵救場呈現（PROG-2-10601）；傳 null 回到一般結算 */
    public setRelief(relief: ResultReliefView | null): void {
        this._relief = relief;
    }

    /**
     * 設定下一次結算窗的阿米敗戰小教學卡（PROG-2-10322）；傳 null 就不顯示。
     * 文字已由呼叫端翻好（名稱走 ui.guide.name），這裡只負責排版。
     */
    public setAmiCard(card: { tag: string; line: string; name: string; retry: string } | null): void {
        this._amiCard = card;
        this._applyAmiCard();
        this._applyReplayVisibility();
    }

    private _applyAmiCard(): void {
        const cardNode = this._binder?.getNode('AmiCard');
        if (!cardNode) return;
        const show = this._amiCard !== null;
        cardNode.active = show;
        if (show && this._amiCard) {
            this._layoutAmiBubble(cardNode, this._amiCard.tag, this._amiCard.line);
            const avatarChar = this._binder?.getNode('AmiAvatarChar')?.getComponent(Label);
            if (avatarChar) {
                avatarChar.string = this._amiCard.name;
                // 固定框內置中縮字，避免比圓圈寬而往左溢出
                avatarChar.fontSize = 30;
                avatarChar.lineHeight = 36;
                avatarChar.horizontalAlign = Label.HorizontalAlign.CENTER;
                avatarChar.verticalAlign = Label.VerticalAlign.CENTER;
                avatarChar.overflow = Label.Overflow.SHRINK;
                avatarChar.color = new Color(232, 190, 96, 255);
            }
            const retry = this._binder?.getButton('BtnAmiRetry')?.node;
            const retryLabel = retry ? this._ownLabel(retry) : null;
            if (retryLabel) retryLabel.string = this._amiCard.retry;
        }
        // 阿米卡尺寸定了才分明細區高度
        this._applyDetailArea();
        relayoutIgnoringPlates(this._binder?.getNode('Card')?.getComponent(Layout));
    }

    /**
     * 阿米對話框：小標一行、內文換行，框高跟著字走；整張阿米卡下方留白，重打鈕不貼明細框。
     * 字級用卡片放大後的縮放算。
     */
    private _layoutAmiBubble(card: Node, tag: string, line: string): void {
        const bubble = this._binder?.getNode('AmiBubble');
        const bubbleTf = bubble?.getComponent(UITransform);
        const cardTf = card.getComponent(UITransform);
        if (!bubble || !bubbleTf || !cardTf) return;
        const layout = bubble.getComponent(Layout);
        if (layout) layout.enabled = false;
        const text = readableText(24, 30, this._cardCssScale());
        const width = bubbleTf.contentSize.width;
        const tagNode = this._binder?.getNode('AmiTagLabel') ?? null;
        const speechNode = this._binder?.getNode('AmiSpeechLabel') ?? null;
        const write = (node: Node | null, value: string, color: Color, bold: boolean): number => {
            const label = node?.getComponent(Label);
            if (label) label.enableWrapText = true;
            return this._styleLabel(node, value, width - AMI_PAD.x * 2, text.fontSize, text.lineHeight, color, bold, Label.HorizontalAlign.LEFT);
        };
        const tagH = write(tagNode, tag, DETAIL_STYLE.headerColor, true);
        const speechH = write(speechNode, line, DETAIL_STYLE.valueColor, false);
        const height = Math.max(AMI_MIN_HEIGHT, AMI_PAD.y * 2 + tagH + AMI_PAD.gap + speechH);
        bubbleTf.setContentSize(width, height);
        const tagY = height / 2 - AMI_PAD.y - tagH / 2;
        tagNode?.setPosition(0, tagY, 0);
        speechNode?.setPosition(0, tagY - tagH / 2 - AMI_PAD.gap - speechH / 2, 0);
        const retryH = this._binder?.getButton('BtnAmiRetry')?.node.getComponent(UITransform)?.contentSize.height ?? 0;
        cardTf.setContentSize(cardTf.contentSize.width, Math.max(height, retryH) + AMI_PAD.below);
    }

    /**
     * 明細區高度（PROG-2-10860）：阿米卡顯示時讓出空間；戰報重點收合且內容較少時，
     * 明細區與結算卡一起縮到內容高度（最低 DETAIL_MIN_HEIGHT），按鈕列跟著上移，卡片仍由中心置中。
     */
    private _applyDetailArea(): void {
        const scrollTf = this._binder?.getNode('DetailScroll')?.getComponent(UITransform);
        const cardNode = this._binder?.getNode('Card');
        const cardTf = cardNode?.getComponent(UITransform);
        if (!scrollTf || !cardTf) return;
        if (this._scrollBaseHeight <= 0) this._scrollBaseHeight = scrollTf.contentSize.height;
        if (this._cardBaseHeight <= 0) this._cardBaseHeight = cardTf.contentSize.height;
        const gap = cardNode?.getComponent(Layout)?.spacingY ?? 12;
        const inset = this._insetDetailView();
        const amiTaken = this._amiCard !== null ? (this._binder?.getNode('AmiCard')?.getComponent(UITransform)?.contentSize.height ?? 150) + gap : 0;
        const toggleTaken = this._binder?.getButton('BtnToggleDetail')?.node.active ? this._toggleGrowth : 0;
        // 下一步建議這一行從明細區讓出高度，不與明細或按鈕列重疊
        const nextStepNode = this._binder?.getNode(NEXT_STEP_NODE_NAME);
        let nextStepTaken = writeNextStepLine(nextStepNode, this._nextStepText, gap);
        const room = this._scrollBaseHeight - amiTaken - toggleTaken - this._rowGrowth;
        // The highlights box needs a readable window inside its frame
        const floor = Math.max(DETAIL_MIN_HEIGHT, inset + DETAIL_MIN_VIEW);
        // Short screens: Ami already says what to do next, so the advice line gives its room to the highlights
        if (this._amiCard !== null && room - nextStepTaken < floor) nextStepTaken = writeNextStepLine(nextStepNode, null, gap);
        const available = room - nextStepTaken;
        const wanted = this._compactDetailHeight !== null
            ? Math.min(available, Math.max(DETAIL_MIN_HEIGHT, this._compactDetailHeight + inset))
            : available;
        const target = this._amiCard !== null && available < floor ? floor : wanted;
        const cardHeight = this._cardBaseHeight - (available - target);
        // 明細（例如敗北的軍師診斷）放不下時往下長，不讓文字被切掉
        const content = this._binder?.getNode('DetailScroll')?.getComponent(ScrollView)?.content;
        const extra = content && this._activeRowCount > 0
            ? resultDetailGrowth(this._measureDetailContent(content, this._activeRowCount) + inset, target, cardHeight,
                (this.node.getComponent(UITransform)?.contentSize.height ?? 0) / this._cardZoom())
            : 0;
        scrollTf.setContentSize(scrollTf.contentSize.width, target + extra);
        cardTf.setContentSize(cardTf.contentSize.width, cardHeight + extra);
        relayoutIgnoringPlates(cardNode?.getComponent(Layout));
    }

    /** 量出前 count 列（含區段標題）加上 Layout 的上下留白與列距（排版後高度） */
    private _measureDetailContent(content: Node, count: number): number {
        const layout = content.getComponent(Layout);
        let height = (layout?.paddingTop ?? 0) + (layout?.paddingBottom ?? 0);
        for (let i = 0; i < count; i++) {
            if (i > 0) height += layout?.spacingY ?? 0;
            height += this._detailRows[i]?.getComponent(UITransform)?.contentSize.height ?? 0;
        }
        return height;
    }

    private _applyDetailToggle(): void {
        const btn = this._binder?.getButton('BtnToggleDetail')?.node;
        if (!btn) return;
        btn.active = this._highlights !== null;
        const label = this._ownLabel(btn);
        if (label) label.string = this._detailExpanded ? tr('ui.result.hl.collapse', '收合詳細戰報') : tr('ui.result.hl.expand', '展開詳細戰報');
    }

    private _onClickToggleDetail(): void {
        this._detailExpanded = !this._detailExpanded;
        this._applyDetailToggle();
        this._renderDetails(this._description.split('\n').slice(1));
    }

    /** 按鈕列排版：返回大廳＋再打（可重打、且沒有阿米免費重打時才有）。兩顆並排時不碰版面（照網頁原稿的 48%）。 */
    private _applyReplayVisibility(): void {
        // 阿米卡顯示時，卡上的「免費重打」取代再打鈕：同樣是重打，畫面上只留一顆
        const replayVisible = this._replayAllowed && !this._amiCard;
        if (replayVisible && this._backBaseWidth <= 0) return;
        const replay = this._binder?.getButton('BtnReplay')?.node;
        const back = this._binder?.getButton('BtnBack')?.node.getComponent(UITransform);
        const rowNode = this._binder?.getNode('ButtonRow');
        if (!replay || !back) return;
        if (this._backBaseWidth <= 0) this._backBaseWidth = back.contentSize.width;
        replay.active = replayVisible;
        const rowWidth = rowNode?.getComponent(UITransform)?.contentSize.width ?? this._backBaseWidth * 2;
        back.setContentSize(replayVisible ? this._backBaseWidth : rowWidth, back.contentSize.height);
        relayoutIgnoringPlates(rowNode?.getComponent(Layout));
    }

    /** 結算窗開著時在描述下方追加行（戰後覺醒等非同步結果，PROG-2-1133） */
    public appendDetails(lines: readonly string[]): void {
        this._writeDetails(this._details.push(lines));
    }

    private _writeDetails(lines: readonly string[]): void {
        if (lines.length === 0) return;
        if (this._newPage?.node.active) { this._newPage.appendDetails(lines); return; }
        this._description = [this._description, ...lines].join('\n');
        this._renderDetails(this._description.split('\n').slice(1));
    }

    /**
     * 明細分區排版（PROG-2-9424）：區段標題＋底線，每列左側粗體欄名、右側內容自動換行，交錯淡底。
     * 列節點放在 DetailScroll 的 Content 裡（垂直 Layout 自動排），超過高度就捲動。
     */
    private _renderDetails(lines: readonly string[]): void {
        const scroll = this._binder?.getNode('DetailScroll')?.getComponent(ScrollView);
        const content = scroll?.content;
        if (!scroll || !content) return;
        const width = content.getComponent(UITransform)?.contentSize.width ?? 1000;
        const style = detailStyleFor(this._cardCssScale(), this._theme);
        let used = 0;
        // 援兵救場的敗因固定排在最上面、永遠展開（PROG-2-10601）
        const relief = this._relief;
        if (relief && relief.causes.length > 0) {
            this._fillHeader(this._takeRow(content, used++), relief.causeHeading, width, style);
            relief.causes.forEach((cause, index) => this._fillRow(this._takeRow(content, used++), { key: '', value: `・${cause}` }, width, index % 2 === 0, style));
        }
        const hl = this._highlights;
        if (hl) {
            this._fillHeader(this._takeRow(content, used++), tr('ui.result.hl.title', '戰報重點'), width, style);
            hl.forEach((row, index) => this._fillRow(this._takeRow(content, used++), row, width, index % 2 === 0, style));
        }
        // 日文段落各自換行：Cocos 換行不認詞界，橫排接在一起時會在「ターン」「回復まで」中間斷開（PROG-2-10659）
        const partSeparator = services().i18n?.currentLocale === 'ja' ? '\n' : undefined;
        for (const section of hl && !this._detailExpanded ? [] : buildResultSections(lines, tr, partSeparator)) {
            const title = RESULT_SECTION_TITLE[section.id];
            this._fillHeader(this._takeRow(content, used++), tr(title.key, title.fallback), width, style);
            section.rows.forEach((row, index) => this._fillRow(this._takeRow(content, used++), row, width, index % 2 === 0, style));
        }
        // 戰報重點收合時只有重點列（沒有展開的完整明細），量出內容高度讓明細區縮到剛好
        this._compactDetailHeight = hl && !this._detailExpanded ? this._measureDetailContent(content, used) : null;
        this._activeRowCount = used;
        for (let i = used; i < this._detailRows.length; i++) this._detailRows[i].active = false;
        relayoutIgnoringPlates(content.getComponent(Layout));
        this._applyDetailArea();
        scroll.scrollToTop(0);
    }

    private _takeRow(content: Node, index: number): Node {
        let row = this._detailRows[index];
        if (!row || !row.isValid) {
            row = new Node(`DetailRow${index}`);
            row.layer = content.layer;
            row.addComponent(UITransform).setAnchorPoint(0.5, 0.5);
            row.addComponent(UIOpacity);
            const bg = new Node('Bg');
            bg.layer = content.layer;
            bg.parent = row;
            bg.addComponent(UITransform);
            bg.addComponent(Graphics);
            for (const name of ['Key', 'Value']) {
                const child = new Node(name);
                child.layer = content.layer;
                child.parent = row;
                child.addComponent(UITransform).setAnchorPoint(0, 1);
                const label = child.addComponent(Label);
                label.enableWrapText = true;
                label.verticalAlign = Label.VerticalAlign.TOP;
            }
            this._detailRows[index] = row;
        }
        if (row.parent !== content) row.parent = content;
        row.setSiblingIndex(index);
        row.active = true;
        return row;
    }

    /** 設定一個明細標籤並回傳排版後高度；空字串時隱藏、高度 0 */
    private _styleLabel(node: Node | null, text: string, width: number, fontSize: number, lineHeight: number, color: Color, bold: boolean, align: number): number {
        const label = node?.getComponent(Label);
        const tf = node?.getComponent(UITransform);
        if (!node || !label || !tf) return 0;
        node.active = text.length > 0;
        label.string = text;
        label.fontSize = fontSize;
        label.lineHeight = lineHeight;
        label.color = color;
        label.isBold = bold;
        label.horizontalAlign = align;
        label.overflow = Label.Overflow.RESIZE_HEIGHT;
        tf.setContentSize(Math.max(1, width), lineHeight);
        // 立即排字取得換行後高度（否則要等下一幀渲染，Layout 會用錯高度）
        (label as unknown as { updateRenderData?: (force: boolean) => void }).updateRenderData?.(true);
        return node.active ? Math.max(lineHeight, tf.contentSize.height) : 0;
    }

    /** 頭像旁勝負說明在手機上也放大到可讀字級（PROG-2-9433）；桌機維持皮膚字級 */
    private _applyReadableVerdict(): void {
        const label = this._binder?.getLabel('DescLabel');
        if (!label) return;
        const text = readableText(VERDICT_FONT.fontSize, VERDICT_FONT.lineHeight, this._cardCssScale());
        label.fontSize = text.fontSize;
        label.lineHeight = text.lineHeight;
    }

    private _fillHeader(row: Node, text: string, width: number, s: DetailStyle): void {
        const key = row.getChildByName('Key');
        const height = this._styleLabel(key, text, width - s.insetLeft - s.insetRight, s.headerFontSize, s.headerLineHeight, s.headerColor, true, Label.HorizontalAlign.LEFT) + 14;
        this._styleLabel(row.getChildByName('Value'), '', 0, s.rowFontSize, s.rowLineHeight, s.valueColor, false, Label.HorizontalAlign.LEFT);
        row.getComponent(UITransform)?.setContentSize(width, height);
        key?.setPosition(-width / 2 + s.insetLeft, height / 2 - 6, 0);
        const g = this._prepareBg(row, width, height);
        if (g) {
            g.strokeColor = s.headerRuleColor;
            g.lineWidth = 2;
            g.moveTo(-width / 2 + s.insetLeft, -height / 2 + 3);
            g.lineTo(width / 2 - s.insetRight, -height / 2 + 3);
            g.stroke();
        }
    }

    private _fillRow(row: Node, data: ResultDetailRow, width: number, zebra: boolean, s: DetailStyle): void {
        const valueX = data.key.length > 0 ? s.keyWidth + s.keyGap : 0;
        const inner = width - s.insetLeft - s.insetRight;
        const keyH = this._styleLabel(row.getChildByName('Key'), data.key, s.keyWidth, s.rowFontSize, s.rowLineHeight, s.keyColor, true, Label.HorizontalAlign.RIGHT);
        let valueH = this._styleLabel(row.getChildByName('Value'), data.value, inner - valueX, s.rowFontSize, s.rowLineHeight, s.valueColor, false, Label.HorizontalAlign.LEFT);
        const stacked = valueX > 0 && stackResultRow(valueH, s.rowLineHeight);
        if (stacked) {
            this._styleLabel(row.getChildByName('Key'), data.key, inner, s.rowFontSize, s.rowLineHeight, s.keyColor, true, Label.HorizontalAlign.LEFT);
            valueH = this._styleLabel(row.getChildByName('Value'), data.value, inner, s.rowFontSize, s.rowLineHeight, s.valueColor, false, Label.HorizontalAlign.LEFT);
        }
        const height = (stacked ? keyH + valueH : Math.max(keyH, valueH)) + s.rowPadding * 2;
        row.getComponent(UITransform)?.setContentSize(width, height);
        const left = -width / 2 + s.insetLeft;
        row.getChildByName('Key')?.setPosition(left, height / 2 - s.rowPadding, 0);
        row.getChildByName('Value')?.setPosition(stacked ? left : left + valueX, height / 2 - s.rowPadding - (stacked ? keyH : 0), 0);
        const g = this._prepareBg(row, width, height);
        if (g && zebra) {
            g.fillColor = s.zebraColor;
            g.roundRect(-width / 2 + 8, -height / 2, width - 8 - s.insetRight + 12, height, 8);
            g.fill();
        }
    }

    private _prepareBg(row: Node, width: number, height: number): Graphics | null {
        const bg = row.getChildByName('Bg');
        bg?.getComponent(UITransform)?.setContentSize(width, height);
        const g = bg?.getComponent(Graphics) ?? null;
        g?.clear();
        return g;
    }

    /** 戰場覺醒定格演出（PROG-2-1702）：暗幕＋大字逐一彈出、停留後淡出；結算窗未開時略過 */
    public async playAwakeningFreeze(titles: readonly string[], timing: AwakeningFreezeTiming): Promise<void> {
        for (const title of titles) {
            if (!this._visible || !this.node?.isValid) return;
            await playTitleFreeze(this.node, title, timing, 'AwakeningFreeze');
        }
    }

    /**
     * 依勝敗切外觀（主戰場UI規格書 §4.2，PROG-2-1877）：勝利朱紅標題彈入、失敗整張卡轉灰。
     * 結算窗會重複使用，每次都要重設上一場的狀態。
     */
    private _isAvatarSprite(node: Node): boolean {
        for (let n: Node | null = node; n; n = n.parent) {
            if (n.name === 'Avatar') return true;
            if (n.name === 'Card') return false;
        }
        return false;
    }

    private _applyResultTone(resultType: BattleResult['resultType']): void {
        const tone = resultPopupTone(resultType);
        // 減少動態：卡片不縮放、標題不回彈，直接定位（planResultReveal 依設定決定）
        const plan = planResultReveal(0, this._reduceMotion, tone.celebrate);
        const card = this._binder?.getNode('Card');
        if (card) {
            // 只把頭像轉灰；卡片、阿米氣泡、明細底是深金風色塊，轉灰會變成低對比灰底（PROG-2-10322）
            for (const sprite of card.getComponentsInChildren(Sprite)) sprite.grayscale = tone.grayscale && this._isAvatarSprite(sprite.node);
            // 卡片隨遮罩淡入時微縮彈出，不是平平地浮現（PROG-2-9427）
            Tween.stopAllByTarget(card);
            if (plan.cardPopSec > 0) {
                const zoom = this._cardZoom();
                card.setScale(plan.cardPopFrom * zoom, plan.cardPopFrom * zoom, 1);
                tween(card).to(plan.cardPopSec, { scale: new Vec3(zoom, zoom, 1) }, { easing: 'backOut' }).start();
            } else {
                card.setScale(this._cardZoom(), this._cardZoom(), 1);
            }
        }
        this._hideAvatarWhilePending();
        const title = this._binder?.getLabel('TitleLabel');
        if (!title) return;
        const [r, g, b] = tone.titleColor;
        title.color = new Color(r, g, b, 255);
        Tween.stopAllByTarget(title.node);
        title.node.setScale(1, 1, 1);
        if (plan.titlePulse) {
            title.node.setScale(1.35, 1.35, 1);
            tween(title.node).to(0.35, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        }
    }

    /**
     * 先載主將頭像（PROG-2-9427）：戰場勝敗停頓那一拍就開始載，結算窗開出來時多半已載好。
     * 同一位主將重複呼叫不重載；載入失敗當作沒有頭像（留剪影）。
     */
    public preloadAvatar(generalId?: string): void {
        if (!generalId || this._avatarPreload?.id === generalId) return;
        this._releasePreload();
        this._avatarPreload = { id: generalId, art: borrowGeneralAvatar(generalId).catch(() => null) };
    }

    private _releasePreload(): void {
        const preload = this._avatarPreload;
        this._avatarPreload = null;
        void preload?.art.then((art) => art?.release());
    }

    private _releaseAvatar(): void {
        this._releasePreload();
        const sprite = this._binder?.getNode('Avatar')?.getComponent(Sprite);
        if (sprite) { sprite.spriteFrame = null; dropBorrow(sprite.node); }
    }

    /** 結算窗開出來時頭像還沒載好就先藏著，載好再現身，不先閃一下問號剪影 */
    private _hideAvatarWhilePending(): void {
        const sprite = this._binder?.getNode('Avatar')?.getComponent(Sprite);
        if (sprite && this._avatarPendingId) sprite.enabled = false;
    }

    private async _applyGeneralAvatar(generalId: string | undefined): Promise<void> {
        const holder = this._binder?.getNode('AvatarMask');
        const sprite = this._binder?.getNode('Avatar')?.getComponent(Sprite);
        if (!holder || !sprite) return;
        if (!holder.getComponent(Mask)) holder.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
        this.preloadAvatar(generalId);
        bindAvatarTalk(sprite.node, generalId);
        const frame = generalId ? await borrowInto(sprite.node, () => borrowGeneralAvatar(generalId)).catch(() => null) : null;
        // 等頭像期間又開了下一場的結算窗：交給新的那次處理
        if (this._avatarPendingId !== (generalId ?? null) || !sprite.isValid) return;
        this._avatarPendingId = null;
        if (frame) {
            const holder = this._binder?.getNode('AvatarMask')?.getComponent(UITransform);
            applyAvatarKeepRatio(sprite, frame, { w: holder?.contentSize.width ?? 156, h: holder?.contentSize.height ?? 156 });
        }
        sprite.enabled = true;
    }

    /**
     * 小螢幕觸控下限（PROG-2-11071）：812x375 時原高 52／72／96 只剩約 18／25／33 CSS px。
     * 依目前縮放把按鈕撐到 48 CSS px；大螢幕本來就夠大，尺寸不變。多出的高度由明細區讓出。
     */
    private _applyTouchHeights(binder: UITemplateBinder): void {
        const scale = currentScreenCssScale();
        const visible = view.getVisibleSize();
        const mainPx = visible.width > visible.height ? RESULT_MAIN_TOUCH_PX : RESULT_TOUCH_MIN_PX;
        const grow = (node: Node | null | undefined, minPx: number = RESULT_TOUCH_MIN_PX): number => {
            const tf = node?.getComponent(UITransform);
            if (!tf) return 0;
            const base = this._touchBase.get(node!) ?? tf.contentSize.height;
            this._touchBase.set(node!, base);
            const next = Math.max(base, Math.ceil(enforceTouchMinDesign(base, scale, minPx)));
            // Buttons also keep the design floor applied at build time
            const height = node!.getComponent(Button) ? touchButtonHeight(next) : next;
            if (height !== tf.contentSize.height) tf.setContentSize(tf.contentSize.width, height);
            return next - base;
        };
        this._toggleGrowth = grow(binder.getButton('BtnToggleDetail')?.node);
        this._rowGrowth = grow(binder.getNode('ButtonRow'), mainPx);
        for (const name of ['BtnBack', 'BtnReplay']) grow(binder.getButton(name)?.node, mainPx);
        grow(binder.getButton('BtnAmiRetry')?.node);
    }

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        this._binder = binder;
        view.off('canvas-resize', this._onCanvasResize, this);
        view.on('canvas-resize', this._onCanvasResize, this);
        this._applyTouchHeights(binder);
        // 尊爵外觀：返回／展開寶藍，再打／阿米重打金；卡片與明細區寶藍底＋金框
        for (const name of ['BtnBack', 'BtnToggleDetail']) dressResultButton(binder.getButton(name)?.node, 'secondary');
        for (const name of ['BtnReplay', 'BtnAmiRetry']) dressResultButton(binder.getButton(name)?.node, 'primary');
        void dressResultPanel(binder.getNode('Card'), RESULT_POPUP_FILL.card, true, () => this._cardZoom());
        void dressResultPanel(binder.getNode('DetailScroll'), RESULT_POPUP_FILL.panel, true, () => this._cardZoom());
        // 對話框矮，九宮格角花會壓到字：只鋪底色
        void dressResultPanel(binder.getNode('AmiBubble'), RESULT_POPUP_FILL.panel, false);
        binder.getButton('BtnBack')?.node.on(Button.EventType.CLICK, this._onClickBack, this);
        binder.getButton('BtnReplay')?.node.on(Button.EventType.CLICK, this._onClickReplay, this);
        binder.getButton('BtnAmiRetry')?.node.on(Button.EventType.CLICK, this._onClickAmiRetry, this);
        binder.getButton('BtnToggleDetail')?.node.on(Button.EventType.CLICK, this._onClickToggleDetail, this);
        // 觸控按鈕最低 48px，版型高度較矮時補到下限（手指按得到）
        for (const name of ['BtnBack', 'BtnToggleDetail', 'BtnReplay', 'BtnAmiRetry']) {
            const tf = binder.getButton(name)?.node.getComponent(UITransform);
            if (tf) tf.setContentSize(tf.contentSize.width, touchButtonHeight(tf.contentSize.height));
        }
        // 點結算卡跳過明細逐列淡入（演出可跳過）
        binder.getNode('Card')?.on(Node.EventType.TOUCH_END, this._skipRowReveal, this);
        this._applyDetailToggle();
        this._applyAmiCard();
        this._applyReplayVisibility();
        // 點暗幕不關閉結算窗：戰鬥已結束、棋盤不能再操作，關掉後玩家沒有任何出口會卡在戰場（PROG-2-9307）。
        // 只能從「返回大廳」或「再戰一次」離開；暗幕只負責擋住底下的點擊。
        const overlay = binder.getNode('Overlay');
        if (overlay && !overlay.getComponent(BlockInputEvents)) overlay.addComponent(BlockInputEvents);
    }

    /** 上一次按返回時戰果寫不進去：再按一次照樣放行（暫存留著，大廳會補寫），不把玩家困在結算窗 */
    private _backRefused = false;

    private _onClickBack(): void {
        const go = (): void => { this._backRefused = false; this.hide(); this.node.emit('back'); };
        if (this._backRefused) { go(); return; }
        // 和再戰一樣等戰果落盤
        this._afterReplayGate(go, () => { this._backRefused = true; });
    }

    /** 戰場接的：回 null＝不用等；回 Promise＝上一場還在寫存檔，true 才往下走 */
    public replayGate: (() => Promise<boolean> | null) | null = null;
    private _replayWaiting = false;

    private _afterReplayGate(go: () => void, refused?: () => void): void {
        if (this._replayWaiting) return;
        const wait = this.replayGate?.() ?? null;
        if (!wait) { go(); return; }
        this._replayWaiting = true;
        void wait.then((ok) => {
            this._replayWaiting = false;
            if (!ok) refused?.();
            else if (this.node?.isValid) go();
        });
    }

    private _onClickReplay(): void {
        this._afterReplayGate(() => {
            this._backRefused = false;
            this.hide();
            this.node.emit('replay');
        });
    }

    /** 阿米免費重打（PROG-2-10322）：由戰場橋接層消耗免費重打券後再戰 */
    private _onClickAmiRetry(): void {
        // 不先關窗：橋接層確認券可用且戰場載入成功後才呼叫 done(true)；失敗就留著窗讓玩家再按
        this._afterReplayGate(() => { this.node.emit('amiRetry', (started: boolean) => { if (started) this.hide(); }); });
    }
}

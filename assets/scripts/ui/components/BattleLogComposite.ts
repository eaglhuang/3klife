import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
// @spec-source → 見 docs/cross-reference-index.md (UCUF Wave 2)
/**
 * BattleLogComposite — 右側面板（控制列 + 戰鬥日誌）（CompositePanel 版）
 *
 * UCUF Wave 2 — 將 BattleLogPanel（UIPreviewBuilder）遷移至 CompositePanel 架構。
 *
 * 職責：
 *   1. 顯示滾動式戰鬥日誌
 *   2. BtnCollapse：折疊/展開日誌區（tween 0.3s）
 *   3. 自動／委任／加速／戰報／設定 5 個功能鈕在頂欄右側橫排（常駐顯示，PROG-2-10133 B1；
 *      外觀由 BattleButtonStyle 統一繪製，開關型按鈕用「啟用中」狀態）
 *
 * 遷移重點：
 *   - buildScreen() → mount('battle-log-screen')
 *   - onReady(binder) → _onAfterBuildReady(binder)
 *   - append() / clear() / waitUntilReady() 公開 API 相同
 *   - 控制列事件發射相同（AutoBattleToggled / BattleSpeedToggled）
 *
 * Unity 對照：BattleRightPanel，含 BattleLog + 控制列
 */
import { relayoutIgnoringPlates } from '../core/PlateSafeLayout';
import { _decorator, Button, Label, Layout, Node, ScrollView, Tween, tween, UIOpacity, UITransform, view, Widget } from "cc";
import { styleBattleDialogButton } from './BattleDialogStyle';
import { BATTLE_LOG_EXPANDED_HEIGHT_RATIO, BATTLE_LOG_TOGGLE_VISUAL_SIZE, computeBattleLogHeights } from '../../shared/BattleLogExpand';
import { pushLogLine } from '../../battle/shared/BattleLogLines';
import { retranslateLogLines, type LogLineSource } from '../../battle/shared/BattleLogRetranslate';
import { battleTr } from '../../core/managers/BattleTr';
import { BattleSettingsComposite } from './BattleSettingsComposite';
import { BattleLogRunLabels } from './BattleLogRunLabels';
import { BattleTouchEnlargeApplier } from '../core/BattleTouchEnlargeApplier';
import { CompositePanel } from '../core/CompositePanel';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { EVENT_NAMES } from '../../core/config/Constants';
import { services } from '../../core/managers/ServiceLoader';
import { BattleButtonStyle } from './BattleButtonStyle';
import type { BattleIconId } from './BattleButtonIcons';

const { ccclass, property } = _decorator;

/** 取翻譯；缺鍵用預設中文 */
function trLog(key: string, fallback: string): string {
  try {
    const text = services().i18n?.t(key);
    return text && text !== key ? text : fallback;
  } catch {
    return fallback;
  }
}

/** 日誌文字節點的高度上限（像素）；再高就超過文字貼圖能畫的範圍 */
const BATTLE_LOG_MAX_LABEL_HEIGHT = 1920;

@ccclass("BattleLogComposite")
export class BattleLogComposite extends CompositePanel {

    // ── Inspector 備用綁定（@property 優先；未綁定時由 _onAfterBuildReady 自動填入）──
    @property(Label)
    logLabel: Label = null!;

    @property(ScrollView)
    scrollView: ScrollView = null!;

    @property
    maxLines = 80;

    // ── 私有狀態 ─────────────────────────────────────────────────────────────
    private readonly _lines: string[] = [];
    /** 與 _lines 逐格對齊：鍵＋參數來源（appendTr 寫入），沒有來源的行為 null */
    private readonly _srcs: (LogLineSource | null)[] = [];
    private _unsubLocale: (() => void) | null = null;
    /** 分陣營色的文字段落（PROG-2-11101） */
    private readonly _runLabels = new BattleLogRunLabels();
    private _contentNode: Node | null = null;
    private _collapsed = true;
    private _logPanelNode: Node | null = null;
    /** 展開詳細戰報（PROG-2-10569）：日誌面板是否拉高到規格的 ~38%H */
    private _logExpanded = false;
    private _logBaseHeight = 0;
    /** 標題列高度（首次量到後固定；捲動區吃整數行後不能再用「面板－捲動區」反推） */
    private _logHeaderHeight = 0;
    private _btnExpandLog: Node | null = null;
    /** 手機版指定的面板高度（設計單位）；0＝照規格比例 */
    private _phoneHeight = 0;
    private _isMounted = false;
    private readonly _readyWaiters: Array<(ready: boolean) => void> = [];
    // 控制列狀態
    private _speed    = 1;      // 遊戲速度（1 | 2）
    private _settings: BattleSettingsComposite | null = null;
    // 控制列節點引用（供視覺反饋使用）
    private _btnAuto:    Node | null = null;
    private _btnSpeed:   Node | null = null;
    /** 5 個功能鈕的統一外觀（key＝節點名） */
    private readonly _fnStyles = new Map<string, BattleButtonStyle>();

    // ── 生命週期 ─────────────────────────────────────────────────────────────

    private readonly _touchEnlarge = new BattleTouchEnlargeApplier('BattleLogComposite');

    async onLoad(): Promise<void> {
        services().initialize(this.node);
        this._touchEnlarge.load();
        await this.mount();
    }

    /** 小螢幕（如 812x375）放大戰報控制列；1920 不套用（PROG-2-10634） */
    protected update(): void {
        this._touchEnlarge.refresh(this.node);
    }

    protected onDestroy(): void {
        this._unsubLocale?.();
        this._unsubLocale = null;
        // 場景切換／銷毀時節點可能已先被釋放；對已銷毀節點 getComponent 會讀 null 的元件表而崩潰（PROG-2 編輯器戰鬥結尾崩潰）
        const panel = this._logPanelNode;
        if (panel?.isValid) {
            const logOpacity = panel.getComponent(UIOpacity);
            if (logOpacity?.isValid) Tween.stopAllByTarget(logOpacity);
        }
        this.unmount();
        this._isMounted = false;
    }

    // ── 公開 API ──────────────────────────────────────────────────────────────

    /**
     * 掛載並初始化面板。
     * 初次呼叫時掛載 screen；後續呼叫無效（已掛載）。
     */
    public async mount(): Promise<void> {
        if (this._isMounted) return;
        try {
            await super.mount('battle-log-screen');
            this._isMounted = true;
            this.clear();
            if (!this._unsubLocale) this._unsubLocale = services().i18n?.onLocaleChanged(() => this._retranslate()) ?? null;
        } catch (e) {
            UCUFLogger.warn(LogCategory.UI, '[BattleLogComposite] mount 失敗', e);
            if (!this.isValid) return;
            this._isMounted = true;
            this._flushReadyWaiters(false);
        }
    }

    /** 清空日誌。Unity 對照：ClearLog() */
    public clear(): void {
        this._lines.length = 0;
        this._srcs.length = 0;
        this._flush();
    }

    /**
     * 追加一行文字到日誌末尾。
     * 超出 maxLines 時自動刪除最舊一行。
     * Unity 對照：AppendLine(string text)
     */
    public append(text: string): void {
        this._pushLine(text, null);
    }

    /**
     * 追加一行「鍵＋參數」的戰報；語系切換時會用同一組參數重譯，已在畫面上的行也會跟著變。
     * 鍵未載入或缺譯時顯示繁中預設字（battleTr 的退回規則）。
     */
    public appendTr(key: string, fallback: string, ...args: (string | number)[]): void {
        this._pushLine(battleTr(key, fallback, ...args), { key, fallback, args });
    }

    private _pushLine(text: string, src: LogLineSource | null): void {
        if (!text) return;
        if (!pushLogLine(this._lines, text)) this._srcs.push(src);
        while (this._lines.length > Math.max(1, this.maxLines)) {
            this._lines.shift();
            this._srcs.shift();
        }
        this._flush();
    }

    /** 語系切換：依來源重譯畫面上的戰報行 */
    private _retranslate(): void {
        if (retranslateLogLines(this._lines, this._srcs, battleTr)) this._flush();
    }

    public waitUntilReady(timeoutMs = 5000): Promise<boolean> {
        if (this._isMounted) {
            return Promise.resolve(true);
        }

        return new Promise<boolean>((resolve) => {
            let settled = false;
            const finish = (ready: boolean) => {
                if (settled) return;
                settled = true;
                resolve(ready);
            };

            this._readyWaiters.push(finish);
            this.scheduleOnce(() => finish(this._isMounted), Math.max(0, timeoutMs) / 1000);
        });
    }

    // ── CompositePanel 鉤子 ───────────────────────────────────

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        // 日誌捲動區
        if (!this.scrollView) {
            this.scrollView = binder.getScrollView('ScrollView') ?? null!;
        }

        // 日誌 Label（ContentNode → LogLabel）
        if (!this.logLabel) {
            this.logLabel = binder.getLabel('LogLabel') ?? null!;
        }
        this._contentNode = binder.getNode('ContentNode');
        // content 是頂端錨點，文字也要頂端對齊；否則上半段會長到遮罩／標題之上。
        const contentTf = this._contentNode?.getComponent(UITransform);
        const labelTf = this.logLabel?.node.getComponent(UITransform);
        if (contentTf && labelTf) {
            labelTf.setAnchorPoint(0.5, 1);
            labelTf.setContentSize(Math.max(1, contentTf.width - 24), labelTf.height);
            this.logLabel.node.setPosition(0, -12, 0);
            this.logLabel.overflow = Label.Overflow.RESIZE_HEIGHT;
            this.logLabel.enableWrapText = true;
        }

        // 可折疊的日誌面板節點
        this._logPanelNode = binder.getNode('BattleLogPanel');

        // ── 控制列按鈕（BtnAuto / BtnSpeed / BtnSetting）────────────────────
        this._btnAuto  = binder.getNode('BtnAuto');
        this._btnSpeed = binder.getNode('BtnSpeed');
        this._attachFnButtons(binder);
        this.setAutoActive(false);
        binder.getNode('BtnSkip')?.on(Button.EventType.CLICK, this._onSkipClick, this);
        this._btnAuto?.on(Button.EventType.CLICK,    this._onAutoClick,    this);
        this._btnSpeed?.on(Button.EventType.CLICK,   this._onSpeedClick,   this);
        this._syncSpeedButton();
        binder.getNode('BtnSetting')?.on(Button.EventType.CLICK, this._onSettingClick, this);

        // BtnCollapse：折疊 / 展開日誌
        binder.getNode('BtnCollapse')?.on(Button.EventType.CLICK, this._onCollapseClick, this);

        // BtnLogToggle：規格 §2.5 的 32×32「📋」收合鈕（日誌收合後只剩它）；與頂欄戰報鈕同一個狀態
        const btnLogToggle = binder.getNode('BtnLogToggle');
        if (btnLogToggle) {
            // 錨點 (1,1) 會讓按鈕圖只畫在右上象限而被切出畫面，改中心錨點後重排 Widget
            btnLogToggle.getComponent(UITransform)?.setAnchorPoint(0.5, 0.5);
            btnLogToggle.getComponent(Widget)?.updateAlignment();
            const inset = Math.max(0, ((btnLogToggle.getComponent(UITransform)?.width ?? 72) - BATTLE_LOG_TOGGLE_VISUAL_SIZE) / 2);
            this._fnStyles.set('BtnLogToggle', BattleButtonStyle.attach(btnLogToggle, {
                variant: 'secondary', icon: 'log', iconLayout: 'center', iconSize: 22, insetX: inset, insetY: inset,
            }));
            btnLogToggle.on(Button.EventType.CLICK, this._onCollapseClick, this);
        }

        // BtnExpandLog：展開／收合詳細戰報（規格 §2.5 展開高度 ~38%H）
        this._btnExpandLog = binder.getNode('BtnExpandLog');
        if (this._btnExpandLog) {
            styleBattleDialogButton(this._btnExpandLog, { variant: 'secondary', fontSize: 18 });
            this._btnExpandLog.on(Button.EventType.CLICK, this._onExpandLogClick, this);
            this._applyLogExpanded();
        }

        UCUFLogger.info(LogCategory.UI, 
            `[BattleLogComposite] 綁定完成 — ` +
            `scrollView:${!!this.scrollView} label:${!!this.logLabel} contentNode:${!!this._contentNode}`
        );

        this._applyCollapsedState(this._collapsed, false);
        this._flushReadyWaiters(true);
    }

    // ── 私有：日誌刷新 ───────────────────────────────────────────────────────

    private _flush(): void {
        if (!this.logLabel) return;
        let textHeight = this._runLabels.render(this.logLabel, this._lines);
        // 一則日誌可能含多行又會自動換行，只限制則數不夠：總高度超過上限時依實際高度再裁掉最舊的幾則。
        while (textHeight > BATTLE_LOG_MAX_LABEL_HEIGHT && this._lines.length > 1) {
            const drop = Math.max(1, Math.ceil(this._lines.length * 0.1));
            this._lines.splice(0, drop);
            this._srcs.splice(0, drop);
            textHeight = this._runLabels.render(this.logLabel, this._lines);
        }

        const contentTf = this._contentNode?.getComponent(UITransform);
        if (contentTf) {
            const lineH = this.logLabel.lineHeight || 18;
            const renderedHeight = textHeight || this._lines.length * lineH;
            const viewportHeight = this.scrollView?.node.getComponent(UITransform)?.height ?? 180;
            const estimated = Math.max(viewportHeight, renderedHeight + 24);
            contentTf.setContentSize(contentTf.width, estimated);
        }
        this.scrollView?.scrollToBottom(0.05);
    }

    /**
     * 頂欄 5 個功能鈕掛上統一外觀（圖示在上、2 字說明在下；觸控範圍吃滿 76×72，可視底板 68×60）。
     * 文字走 i18n key，語系切換時由 BattleButtonStyle 自己重寫。
     */
    private _attachFnButtons(binder: UITemplateBinder): void {
        const defs: Array<[string, BattleIconId, string, string?]> = [
            ['BtnAuto', 'auto', 'battle.hud.fn.autoplay', '代打'],
            ['BtnSkip', 'speed', 'battle.hud.fn.skip', '跳過演出'],
            ['BtnSpeed', 'speed', 'battle.hud.fn.speed'],
            ['BtnCollapse', 'log', 'battle.hud.fn.log'],
            ['BtnSetting', 'settings', 'battle.hud.fn.settings'],
        ];
        for (const [name, icon, captionKey, captionFallback] of defs) {
            const node = binder.getNode(name);
            if (!node) continue;
            this._fnStyles.set(name, BattleButtonStyle.attach(node, {
                variant: 'secondary', icon, iconLayout: 'top', captionKey, captionFallback, fontSize: 22, bold: true, insetX: 4, insetY: 6,
            }));
        }
    }

    // ── 私有：按鈕事件處理 ───────────────────────────────────────────────────

    /**
     * 代打鈕（PROG-2-9707）：每次按下都只通知「被按了」，開啟或停止由戰場橋接層決定，
     * 外觀由橋接層呼叫 setAutoActive 同步。
     */
    private _onAutoClick(): void {
        services().event.emit(EVENT_NAMES.AutoBattleToggled, true);
        UCUFLogger.info(LogCategory.UI, '[BattleLogComposite] AutoBattle pressed');
    }

    /** 自動代打鈕的「啟用中」跟戰場實際狀態走（PROG-2-9707）；由戰場橋接層呼叫 */
    public setAutoActive(active: boolean): void {
        this._fnStyles.get('BtnAuto')?.setActive(active);
        this._fnStyles.get('BtnSkip')?.setDisabled(!active);
    }

    private _onSkipClick(): void {
        services().event.emit(EVENT_NAMES.AutoBattleSkipRequested, undefined);
    }

    /**
     * 由戰場橋接層指定速度（首戰教學預設 x2，PROG-2-10072）：只同步按鈕外觀與內部狀態，
     * 實際倍率由橋接層自己呼叫 setBattleTimeScale；玩家仍可按速度鈕切回 x1。
     */
    public setSpeed(speed: 1 | 2): void {
        this._speed = speed;
        this._syncSpeedButton();
    }

    /** x2 時加速鈕進入「啟用中」（首戰一開場就是 x2 也成立） */
    private _syncSpeedButton(): void {
        this._fnStyles.get('BtnSpeed')?.setActive(this._speed === 2);
    }

    /** 戰鬥速度切換（x1 ↔ x2） */
    private _onSpeedClick(): void {
        this._speed = this._speed === 1 ? 2 : 1;
        this._syncSpeedButton();
        services().event.emit(EVENT_NAMES.BattleSpeedToggled, this._speed);
        UCUFLogger.info(LogCategory.UI, `[BattleLogComposite] BattleSpeed → ${this._speed}x`);
    }

    private _onSettingClick(): void {
        void this._ensureSettings().show().catch(() => {
            services().event.emit(EVENT_NAMES.ShowToast, { text: services().i18n.t('battle.hud.settings_load_failed') });
        });
        services().event.emit(EVENT_NAMES.ShowSettingsRequested);
        UCUFLogger.info(LogCategory.UI, '[BattleLogComposite] ShowSettings requested');
    }

    /** 設定面板掛在戰報面板的父節點（戰場 UI 根）上，蓋住整個畫面（PROG-2-1890） */
    private _ensureSettings(): BattleSettingsComposite {
        if (this._settings && this._settings.isValid) return this._settings;
        const host = this.node.parent ?? this.node;
        const panelNode = host.getChildByName('BattleSettings') ?? new Node('BattleSettings');
        panelNode.layer = this.node.layer;
        if (!panelNode.parent) panelNode.parent = host;
        const ut = panelNode.getComponent(UITransform) ?? panelNode.addComponent(UITransform);
        ut.setContentSize(1920, 1080);
        const widget = panelNode.getComponent(Widget) ?? panelNode.addComponent(Widget);
        widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
        widget.top = widget.bottom = widget.left = widget.right = 0;
        this._settings = panelNode.getComponent(BattleSettingsComposite) ?? panelNode.addComponent(BattleSettingsComposite);
        return this._settings;
    }

    private _onExpandLogClick(): void {
        this._logExpanded = !this._logExpanded;
        this._applyLogExpanded();
    }

    /**
     * 展開／收合詳細戰報：面板高度改成畫面高度的固定比例（見 BattleLogExpand），捲動區與可視遮罩跟著改，
     * 再重排並捲到最新一行。按鈕字樣走 i18n 四語系。
     */
    private _applyLogExpanded(): void {
        const label = this._btnExpandLog?.getComponentInChildren(Label);
        if (label) label.string = trLog(this._logExpanded ? 'battle.log.collapse' : 'battle.log.expand', this._logExpanded ? '收合詳細戰報' : '展開詳細戰報');
        const panelTf = this._logPanelNode?.getComponent(UITransform);
        const scrollTf = this.scrollView?.node.getComponent(UITransform);
        if (!panelTf || !scrollTf) return;
        if (this._logBaseHeight <= 0) {
            this._logBaseHeight = panelTf.height;
            this._logHeaderHeight = Math.max(0, panelTf.height - scrollTf.height);
        }
        const lineH = this.logLabel?.lineHeight || this.logLabel?.fontSize || 0;
        const h = this._phoneHeight > 0
            ? computeBattleLogHeights(this._phoneHeight, this._logHeaderHeight, this._phoneHeight / BATTLE_LOG_EXPANDED_HEIGHT_RATIO, false, lineH)
            : computeBattleLogHeights(this._logBaseHeight, this._logHeaderHeight, view.getVisibleSize().height || 1080, this._logExpanded, lineH);
        panelTf.setContentSize(panelTf.width, h.panel);
        scrollTf.setContentSize(scrollTf.width, h.scroll);
        const viewTf = this.scrollView.content?.parent?.getComponent(UITransform);
        if (viewTf && viewTf !== scrollTf) viewTf.setContentSize(viewTf.width, h.scroll);
        // 面板貼右側邊緣、頂緣走比例錨點（版面 JSON 的 right／top）；尺寸改了要立刻重排 Widget，
        // 底緣 = 頂緣＋面板高度，由 computeBattleLogHeights 限制在底排頂緣之上
        this._logPanelNode?.getComponent(Widget)?.updateAlignment();
        relayoutIgnoringPlates(this._logPanelNode?.getComponent(Layout));
        this._flush();
    }

    /** 手機版：面板高度由手機版面決定（0＝還原），展開鈕在手機版不需要 */
    public setPhonePanelHeight(height: number): void {
        if (this._phoneHeight === height) return;
        this._phoneHeight = height;
        if (this._btnExpandLog) this._btnExpandLog.active = height <= 0;
        this._applyLogExpanded();
    }

    /** 內文字級（設計單位） */
    public get logFontSize(): number { return this.logLabel?.fontSize || 24; }

    /** 行動演出藏起還原後：停掉收合淡入淡出的半途動畫、依目前收合狀態設終值，並重排戰報 */
    public settleAfterVeil(): void {
        const panel = this._logPanelNode;
        const op = panel?.isValid ? panel.getComponent(UIOpacity) : null;
        if (op?.isValid) Tween.stopAllByTarget(op);
        this._applyCollapsedState(this._collapsed, false);
        this._applyLogExpanded();
    }

    /** 手機版：由選單開關戰報（重複設同一個值不會動） */

    public setLogOpen(open: boolean): void {
        if (this._collapsed === !open) return;
        this._collapsed = !open;
        this._applyCollapsedState(this._collapsed, false);
    }

    private _onCollapseClick(): void {
        this._collapsed = !this._collapsed;
        this._applyCollapsedState(this._collapsed, true);
    }

    /**
     * 展開／收合只切換顯示與淡入淡出，不改面板高度。
     * 以前用改高度做動畫：面板錨點在中央，收合狀態下若版面重新對齊，展開時整塊會往上長半個面板高，
     * 蓋到敵方主將與棋盤最右兩行（PROG-2-9389）。
     */
    private _applyCollapsedState(collapsed: boolean, animated: boolean): void {
        // 戰報鈕：日誌展開中＝啟用中
        this._fnStyles.get('BtnCollapse')?.setActive(!collapsed);
        this._fnStyles.get('BtnLogToggle')?.setActive(!collapsed);
        const panelNode = this._logPanelNode;
        if (!panelNode) return;
        const op = panelNode.getComponent(UIOpacity) ?? panelNode.addComponent(UIOpacity);
        Tween.stopAllByTarget(op);
        if (!animated) {
            op.opacity = collapsed ? 0 : 255;
            panelNode.active = !collapsed;
            return;
        }
        if (!collapsed) {
            panelNode.active = true;
            op.opacity = 0;
            this._flush(); // 收合期間新增的段落要在顯示後重量高度（PROG-2-11101）
            this.scrollView?.scrollToBottom(0);
        }
        tween(op)
            .to(0.2, { opacity: collapsed ? 0 : 255 }, { easing: 'quadOut' })
            .call(() => { if (collapsed && panelNode.isValid) panelNode.active = false; })
            .start();
    }

    private _flushReadyWaiters(ready: boolean): void {
        while (this._readyWaiters.length > 0) {
            const resolve = this._readyWaiters.shift();
            resolve?.(ready);
        }
    }
}

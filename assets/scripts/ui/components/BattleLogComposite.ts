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
import { _decorator, Button, Label, Layout, Node, ScrollView, tween, UIOpacity, UITransform, view, Widget } from "cc";
import { styleBattleDialogButton } from './BattleDialogStyle';
import { BATTLE_LOG_TOGGLE_VISUAL_SIZE, computeBattleLogHeights } from '../../shared/BattleLogExpand';
import { BattleSettingsComposite } from './BattleSettingsComposite';
import { BattleLogRunLabels } from './BattleLogRunLabels';
import { BattleTouchEnlargeApplier } from '../core/BattleTouchEnlargeApplier';
import type { CompactLogLayout } from '../../core/systems/BattleTouchEnlarge';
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
    /** 小螢幕戰報面板版面（null＝原版面）與套用前的原值 */
    private _compactLog: CompactLogLayout | null = null;
    private _wideLog: { absTop: boolean; top: number; header: number; base: number; btnW: number; btnH: number } | null = null;
    private _isMounted = false;
    private readonly _readyWaiters: Array<(ready: boolean) => void> = [];
    // 控制列狀態
    private _speed    = 1;      // 遊戲速度（1 | 2）
    private _settings: BattleSettingsComposite | null = null;
    // 控制列節點引用（供視覺反饋使用）
    private _btnAuto:    Node | null = null;
    private _btnSpeed:   Node | null = null;
    private _btnDelegate: Node | null = null;
    private _delegateActive = false;
    /** 5 個功能鈕的統一外觀（key＝節點名） */
    private readonly _fnStyles = new Map<string, BattleButtonStyle>();

    // ── 生命週期 ─────────────────────────────────────────────────────────────

    private readonly _touchEnlarge = new BattleTouchEnlargeApplier('BattleLogComposite');

    async onLoad(): Promise<void> {
        services().initialize(this.node);
        this._touchEnlarge.load();
        await this.mount();
    }

    /** 小螢幕（如 812x375）功能鈕改排右上兩排、戰報面板下移；1920 不套用（PROG-2-10634／11098） */
    protected update(): void {
        this._touchEnlarge.refresh(this.node);
        this._syncCompactLog();
    }

    protected onDestroy(): void {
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
        } catch (e) {
            UCUFLogger.warn(LogCategory.UI, '[BattleLogComposite] mount 失敗', e);
            this._isMounted = true;
            this._flushReadyWaiters(false);
        }
    }

    /** 清空日誌。Unity 對照：ClearLog() */
    public clear(): void {
        this._lines.length = 0;
        this._flush();
    }

    /**
     * 追加一行文字到日誌末尾。
     * 超出 maxLines 時自動刪除最舊一行。
     * Unity 對照：AppendLine(string text)
     */
    public append(text: string): void {
        if (!text) return;
        this._lines.push(text);
        while (this._lines.length > Math.max(1, this.maxLines)) {
            this._lines.shift();
        }
        this._flush();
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
        this._btnDelegate = binder.getNode('BtnDelegate');
        this._attachFnButtons(binder);
        this.setDelegateActive(false);
        this._btnDelegate?.on(Button.EventType.CLICK, this._onDelegateClick, this);
        this._btnAuto?.on(Button.EventType.CLICK,    this._onAutoClick,    this);
        this._btnSpeed?.on(Button.EventType.CLICK,   this._onSpeedClick,   this);
        this._syncSpeedButton();
        binder.getNode('BtnSetting')?.on(Button.EventType.CLICK, this._onSettingClick, this);

        // BtnCollapse：折疊 / 展開日誌
        binder.getNode('BtnCollapse')?.on(Button.EventType.CLICK, this._onCollapseClick, this);

        // BtnLogToggle：規格 §2.5 的 32×32「📋」收合鈕（日誌收合後只剩它）；與頂欄戰報鈕同一個狀態
        const btnLogToggle = binder.getNode('BtnLogToggle');
        if (btnLogToggle) {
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
            this._lines.splice(0, Math.max(1, Math.ceil(this._lines.length * 0.1)));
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
        const defs: Array<[string, BattleIconId, string]> = [
            ['BtnAuto', 'auto', 'battle.hud.fn.auto'],
            ['BtnDelegate', 'delegate', 'battle.hud.fn.delegate'],
            ['BtnSpeed', 'speed', 'battle.hud.fn.speed'],
            ['BtnCollapse', 'log', 'battle.hud.fn.log'],
            ['BtnSetting', 'settings', 'battle.hud.fn.settings'],
        ];
        for (const [name, icon, captionKey] of defs) {
            const node = binder.getNode(name);
            if (!node) continue;
            this._fnStyles.set(name, BattleButtonStyle.attach(node, {
                variant: 'secondary', icon, iconLayout: 'top', captionKey, fontSize: 22, bold: true, insetX: 4, insetY: 6,
            }));
        }
    }

    /** 委任鈕的「啟用中」跟控制器實際狀態走（PROG-2-1766）；由戰場橋接層呼叫 */
    public setDelegateActive(active: boolean): void {
        this._delegateActive = active;
        this._fnStyles.get('BtnDelegate')?.setActive(active);
    }

    // ── 私有：按鈕事件處理 ───────────────────────────────────────────────────

    /**
     * 自動鈕（PROG-2-9707）：每次按下都只通知「被按了」，開啟自動代打或跳過演出由戰場橋接層決定，
     * 外觀由橋接層呼叫 setAutoActive 同步。
     */
    private _onAutoClick(): void {
        services().event.emit(EVENT_NAMES.AutoBattleToggled, true);
        UCUFLogger.info(LogCategory.UI, '[BattleLogComposite] AutoBattle pressed');
    }

    /** 自動代打鈕的「啟用中」跟戰場實際狀態走（PROG-2-9707）；由戰場橋接層呼叫 */
    public setAutoActive(active: boolean): void {
        this._fnStyles.get('BtnAuto')?.setActive(active);
    }

    private _onDelegateClick(): void {
        services().event.emit(EVENT_NAMES.DelegateToggled, !this._delegateActive);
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
        void this._ensureSettings().show();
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

    /**
     * 小螢幕：戰報面板移到右上功能鈕下方，標題列與「展開詳細戰報」鈕加高到觸控下限；回到大螢幕時還原。
     */
    private _syncCompactLog(): void {
        const next = this._touchEnlarge.compactLog();
        if ((next?.top ?? 0) === (this._compactLog?.top ?? 0)) return;
        const panel = this._logPanelNode;
        const widget = panel?.getComponent(Widget);
        const headerTf = panel?.getChildByName('Header')?.getComponent(UITransform);
        const btnTf = this._btnExpandLog?.getComponent(UITransform);
        if (!widget || !headerTf || !btnTf) return;
        if (this._logBaseHeight <= 0) this._applyLogExpanded();
        if (this._logBaseHeight <= 0) return;
        const wide = this._wideLog ??= {
            absTop: widget.isAbsoluteTop, top: widget.top, header: headerTf.height, base: this._logBaseHeight, btnW: btnTf.width, btnH: btnTf.height,
        };
        this._compactLog = next;
        const header = next ? next.header : wide.header;
        widget.isAbsoluteTop = next ? true : wide.absTop;
        widget.top = next ? next.top : wide.top;
        headerTf.setContentSize(headerTf.width, header);
        btnTf.setContentSize(next ? next.expandWidth : wide.btnW, next ? next.header : wide.btnH);
        this._logHeaderHeight = header;
        this._logBaseHeight = wide.base + (header - wide.header);
        this._applyLogExpanded();
        headerTf.node.getComponent(Layout)?.updateLayout();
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
        const canvasH = view.getVisibleSize().height || 1080;
        const compact = this._compactLog;
        const h = computeBattleLogHeights(this._logBaseHeight, this._logHeaderHeight, canvasH, this._logExpanded, lineH,
            compact ? { topRatio: compact.top / canvasH, maxBottomRatio: compact.maxBottomRatio } : undefined);
        panelTf.setContentSize(panelTf.width, h.panel);
        scrollTf.setContentSize(scrollTf.width, h.scroll);
        const viewTf = this.scrollView.content?.parent?.getComponent(UITransform);
        if (viewTf && viewTf !== scrollTf) viewTf.setContentSize(viewTf.width, h.scroll);
        // 面板貼右側邊緣、頂緣走比例錨點（版面 JSON 的 right／top）；尺寸改了要立刻重排 Widget，
        // 底緣 = 頂緣＋面板高度，由 computeBattleLogHeights 限制在底排頂緣之上
        this._logPanelNode?.getComponent(Widget)?.updateAlignment();
        this._logPanelNode?.getComponent(Layout)?.updateLayout();
        this._flush();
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
        tween(op).stop();
        if (!animated) {
            op.opacity = collapsed ? 0 : 255;
            panelNode.active = !collapsed;
            this._touchEnlarge.invalidate();
            return;
        }
        if (!collapsed) {
            panelNode.active = true;
            op.opacity = 0;
            this._flush(); // 收合期間新增的段落要在顯示後重量高度（PROG-2-11101）
            this.scrollView?.scrollToBottom(0);
            this._touchEnlarge.invalidate();
        }
        tween(op)
            .to(0.2, { opacity: collapsed ? 0 : 255 }, { easing: 'quadOut' })
            .call(() => { if (collapsed && panelNode.isValid) panelNode.active = false; this._touchEnlarge.invalidate(); })
            .start();
    }

    private _flushReadyWaiters(ready: boolean): void {
        while (this._readyWaiters.length > 0) {
            const resolve = this._readyWaiters.shift();
            resolve?.(ready);
        }
    }
}

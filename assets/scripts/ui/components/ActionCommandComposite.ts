import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
// @spec-source → 見 docs/cross-reference-index.md (UCUF Wave 2)
/**
 * ActionCommandComposite — Zone 7: 奧義指令區（CompositePanel 版）
 *
 * UCUF Wave 2 — 將 ActionCommandPanel（UIPreviewBuilder）遷移至 CompositePanel 架構。
 *
 * 職責：
 *   1. 顯示奧義大圓（120px，含 SP 填充環）
 *   2. 顯示 3 個操作小圓：結束回合 / 計謀 / 單挑
 *   3. 監聽 GeneralSpChanged 事件更新 SP 環視覺與文字
 *   4. 奧義大圓點擊：SP < 100% 提示「奧義蓄力中」；SP >= 100% 彈出奧義選擇小窗
 *   5. 按鈕事件：endTurn / tactics / 單挑廣播
 *
 * 遷移重點：
 *   - buildScreen() → mount('action-command-screen')
 *   - onReady(binder) → _onAfterBuildReady(binder)
 *   - 保留 waitUntilReady() + setUltimateSkills() 公開 API
 *   - 事件發射相同（endTurn / tactics / GeneralDuelChallenge）
 *
 * Unity 對照：UltimateButtonController + ActionBtnGroup，但透過 CompositePanel 統一管理
 */
import { _decorator, Button, Canvas, Color, Label, Node, Sprite, Tween, tween, UITransform, Vec3, Widget } from 'cc';
import { BattleButtonStyle } from './BattleButtonStyle';
import { ULTIMATE_READY_PULSE, ultimateRingState } from '../../core/systems/UltimateRingView';
import { EVENT_NAMES, Faction } from '../../core/config/Constants';
import { services } from '../../core/managers/ServiceLoader';
import { CompositePanel } from '../core/CompositePanel';
import { TACTIC_REASON_NO_POINTS, TACTIC_REASON_WEATHER, tacticReasonText } from '../core/TacticAvailabilityPresenter';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { UltimateSelectPopup, UltimateSkillItem, UNASSIGNED_ULTIMATE_SKILL_ID } from './UltimateSelectPopup';
import { markUsedUltimates, ultimateUsageKey } from '../core/UltimateUsage';
import { SkillSourceType } from '../../shared/SkillRuntimeContract';
import { logBattleUIPosition } from './BattleUIDiag';
import { BattleTouchEnlargeApplier } from '../core/BattleTouchEnlargeApplier';
import { duelButtonLabel } from '../../battle/shared/AutoEndTurnHint';
import { bindKillSpTarget, releaseKillSpTarget } from '../../battle/shared/KillSpTargetRegistry';

const { ccclass, property } = _decorator;

/**
 * 計謀鈕灰階顯示。不使用 interactable=false：Button 不可互動時收不到 CLICK，
 * 就無法跳出不可用原因的 Toast，因此按鈕保持可點，由 _onTacticsClick 擋下。
 */
function applyTacticsDim(button: Button | null, enabled: boolean, style?: BattleButtonStyle | null): void {
    if (!button) return;
    button.interactable = true;
    if (style) { style.setDisabled(!enabled); return; }
    for (const sprite of button.node.getComponentsInChildren(Sprite)) sprite.grayscale = !enabled;
}

@ccclass('ActionCommandComposite')
export class ActionCommandComposite extends CompositePanel {

    /**
     * 奧義選擇小窗（Inspector 可選綁定；未綁定時在首次點擊時懶初始化）
     * Unity 對照：[SerializeField] UltimateSkillSelectPopup ultimateSelectPopup;
     */
    @property({ type: UltimateSelectPopup, tooltip: '可選綁定；不綁定也能使用（懶初始化）' })
    ultimateSelectPopup: UltimateSelectPopup | null = null;

    // ── 節點引用（由 _onAfterBuildReady 填入）──────────────────
    private _spRingSprite: Sprite | null = null;
    private _ultLabel:     Label  | null = null;
    private _spPctLabel:   Label  | null = null;
    private _tacticsButtonCaption = '';
    private _tacticsLabel: Label  | null = null;
    /** 三個操作鈕的統一外觀（PROG-2-10133 B2） */
    private _endTurnStyle: BattleButtonStyle | null = null;
    private _tacticsStyle: BattleButtonStyle | null = null;
    private _duelStyle: BattleButtonStyle | null = null;
    private _ultimateBtnNode: Node | null = null;
    private _ultimateSkills: UltimateSkillItem[] = [];
    /** 本場玩家已施放的奧義 skillId（PROG-2-1512） */
    private readonly _usedUltimateSkillIds = new Set<string>();
    private _tacticsSummaryLabel = '';

    // ── 目前 SP 狀態 ──────────────────────────────────────────
    private _tacticEnabled = true;
    private _tacticClickable = true;
    /** 計謀不可用的原因（由 setTacticSummary 傳入，用於點擊時的 Toast 說明） */
    private _tacticReason: string | null = null;
    private _tacticsButton: Button | null = null;
    private _duelButtonNode: Node | null = null;
    private _duelLocked = false;
    /** 鎖定時按鈕第二行的字：一般是「鎖定」，主將已在棋盤上是「已出陣」 */
    private _duelLockedText = '';
    /** 單挑鈕原始文字（不含 🔒），第一次套鎖時記下 */
    private _duelLabelText: string | null = null;
    private _maxSp = 100;
    private _currentSp = 0;
    /** SP 滿時奧義大圓的呼吸脈衝（doc_ui_0001 §2.4，PROG-2-1892） */
    private _readyPulse: Tween<Node> | null = null;
    private _isMounted = false;

    private readonly _readyWaiters: Array<(ready: boolean) => void> = [];
    private readonly _unsubs: (() => void)[] = [];
    /** 語系切換／語系字串晚到時重繪動態字的取消訂閱函數（PROG-2-10124） */
    private _unsubLocaleRefresh: (() => void) | null = null;
    /** 最近一次 setTacticSummary 的輸入；語系切換時用它重組字串 */
    private _lastTacticSummary: { label: string; points?: { current?: number; max?: number; enabled: boolean }; reason?: string | null; shortReason?: string } | null = null;

    // ── 生命週期 ─────────────────────────────────────────────

    private readonly _touchEnlarge = new BattleTouchEnlargeApplier('ActionCommandComposite');
    /** 本面板登記到 KillSpTargetRegistry 的 SP 環節點（onDestroy 時只清自己的登記） */
    private _killSpNode: Node | null = null;

    async onLoad(): Promise<void> {
        services().initialize(this.node);
        this._touchEnlarge.load();
        await this.mount();
    }

    /** 小螢幕（如 812x375）放大操作群；1920 不套用（PROG-2-10634） */
    protected update(): void {
        this._touchEnlarge.refresh(this.node);
    }

    protected onDestroy(): void {
        this._setReadyPulse(false);
        // 只清自己登記的節點；若已有新面板綁定新節點則不動（PROG-2-10889）
        releaseKillSpTarget(this._killSpNode);
        this._killSpNode = null;
        this.unmount();
        this._unsubs.forEach(fn => fn());
        this._unsubs.length = 0;
        this._unsubLocaleRefresh?.();
        this._unsubLocaleRefresh = null;
        this._isMounted = false;
    }

    // ── 公開 API ─────────────────────────────────────────────

    /**
     * 掛載並初始化面板。
     * 初次呼叫時掛載 screen；後續呼叫無效（已掛載）。
     */
    public async mount(): Promise<void> {
        if (this._isMounted) return;
        try {
            UCUFLogger.info(LogCategory.UI, '[ActionCommandComposite] mount() start — node:', this.node.name, 'parent:', this.node.parent?.name);
            // 先訂閱事件，避免非同步掛載期間錯失初始 GeneralSpChanged（Issue #2159）
            this._subscribeEvents();
            await super.mount('action-command-screen');
            this._isMounted = true;
            // 診斷：mount 完成後記錄位置資訊
            const root = this.node.children[0];
            if (root) {
                logBattleUIPosition('ActionCommandComposite', root);
            }
        } catch (e) {
            UCUFLogger.warn(LogCategory.UI, '[ActionCommandComposite] mount 失敗', e);
            this._isMounted = true;
            this._flushReadyWaiters(false);
        }
    }

    public setUltimateSkills(skills: UltimateSkillItem[]): void {
        this._ultimateSkills = [...skills];
        this._usedUltimateSkillIds.clear();
        // 預先建好奧義小窗：範本載入要好幾幀，等到玩家第一次點「發動」才建，面板會空著一陣子（issue #2238）
        if (this.node.scene) this._ensureUltimatePopup();
    }

    public setTacticSummary(label: string, points?: { current?: number; max?: number; enabled: boolean }, reason?: string | null, shortReason?: string): void {
        // 不能施放時顯示原因（PROG-2-0408），否則顯示計點
        this._lastTacticSummary = { label, points, reason, shortReason };
        const i18n = services().i18n;
        const tacticsName = i18n.t('battle.tactics');
        this._tacticsSummaryLabel = (label.trim() || tacticsName) +
            (reason ? `\n${reason}` : points?.current !== undefined ? `\n${i18n.t('battle.tactics.points_full', String(points.current), String(points.max))}` : '');
        // 有兩個字的原因就直接寫在按鈕上（例如「待風」），沒有才寫「受限」（PROG-2-9333）
        // 點數不夠時照樣寫目前點數（灰字），玩家才看得到還差多少，不會只看到「受限」
        const pointText = points?.current !== undefined
            ? (points.current > 99 ? '99+' : i18n.t('battle.tactics.points', String(Math.max(0, Math.floor(points.current))))) : null;
        this._tacticsButtonCaption = reason === tacticReasonText(TACTIC_REASON_NO_POINTS) && pointText ? `${tacticsName}\n${pointText}`
            : reason ? `${tacticsName}\n${shortReason || i18n.t('battle.tactics.limited')}`
            : pointText ? `${tacticsName}\n${pointText}` : tacticsName;
        this._tacticEnabled = points?.enabled ?? true;
        // 天氣禁用：變灰但保留點擊，讓點擊後的天氣 Toast 出得來（PROG-2-0597）
        this._tacticClickable = this._tacticEnabled || reason === tacticReasonText(TACTIC_REASON_WEATHER);
        this._tacticReason = reason ?? null;
        applyTacticsDim(this._tacticsButton, this._tacticEnabled, this._tacticsStyle);
        if (this._tacticsLabel) this._tacticsLabel.string = this._tacticsButtonCaption;
    }

    /**
     * 單挑鈕條件不足時灰度 + 🔒（主戰場UI規格補充_v3 小按鈕 3，PROG-2-1873）。
     * 保留點擊，讓按下後的原因 Toast（前排有小兵、已上場…）照常出現。
     */
    public setDuelLocked(locked: boolean, lockedText?: string): void {
        this._duelLocked = locked;
        this._duelLockedText = lockedText ?? '';
        this._applyDuelLock();
    }

    /**
     * 結束回合鈕灰化（PROG-2-10557）：部署額度用完、自動結束回合期間暫時停用，結束後恢復。
     * 與單挑鈕同樣沿用 BattleButtonStyle 禁用樣式；點擊由 TurnFlowManager 擋下。
     */
    public setEndTurnLocked(locked: boolean): void {
        this._endTurnStyle?.setDisabled(locked);
    }

    private _applyDuelLock(): void {
        const btn = this._duelButtonNode;
        if (!btn) return;
        if (this._duelStyle) this._duelStyle.setDisabled(this._duelLocked);
        else for (const sprite of btn.getComponentsInChildren(Sprite)) sprite.grayscale = this._duelLocked;
        const label = this._duelStyle?.getLabel() ?? btn.getChildByName('DuelLabel')?.getComponent(Label) ?? null;
        if (!label) return;
        const i18n = services().i18n;
        // 鎖定時單行顯示、不換行，避免「出陣鎖定」擠成兩行（PROG-2-10828）
        label.enableWrapText = false;
        label.string = duelButtonLabel(i18n.t('battle.sortie'), this._duelLocked, this._duelLockedText, i18n.t('battle.hud.locked'));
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

    /**
     * 結束回合（墨綠）、出陣（金漆）、計謀（次要）掛上統一外觀。
     * 計謀與出陣的字由本元件動態組字（點數／原因／鎖定），不給 captionKey；結束回合是固定字，由樣式元件跟語系重寫。
     */
    private _attachOperationButtons(binder: UITemplateBinder): void {
        const endNode = binder.getNode('EndTurnBtn');
        if (endNode) {
            this._endTurnStyle = BattleButtonStyle.attach(endNode, {
                variant: 'jade', icon: 'endturn', iconLayout: 'left', label: binder.getLabel('EndTurnLabel'),
                captionKey: 'battle.end_turn', fontSize: 30, bold: true,
            });
        }
        const tacticsNode = binder.getNode('TacticsBtn');
        if (tacticsNode) {
            this._tacticsStyle = BattleButtonStyle.attach(tacticsNode, {
                variant: 'secondary', icon: 'tactics', iconLayout: 'corner', iconSize: 12, label: this._tacticsLabel, fontSize: 19, bold: true,
            });
        }
        const duelNode = binder.getNode('DuelBtn');
        if (duelNode) {
            this._duelStyle = BattleButtonStyle.attach(duelNode, {
                variant: 'gold', icon: 'sortie', iconLayout: 'corner', iconSize: 16, label: binder.getLabel('DuelLabel'), fontSize: 26, bold: true,
            });
        }
    }

    // ── CompositePanel 鉤子 ───────────────────────────────────

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        // SP 環 Sprite（fillRange 由事件驅動）
        const spRingNode = binder.getNode('SpRing');
        this._spRingSprite = spRingNode?.getComponent(Sprite) ?? null;
        // 擊殺 SP 飛入的抵達點（KillSpFlyIn）；只登記節點，不改這裡的任何表現
        this._killSpNode = spRingNode ?? null;
        bindKillSpTarget(this._killSpNode);

        this._ultLabel      = binder.getLabel('UltLabel');
        this._spPctLabel    = binder.getLabel('SpPctLabel');
        this._tacticsLabel  = binder.getLabel('TacticsLabel');
        this._attachOperationButtons(binder);
        if (this._tacticsLabel) this._tacticsLabel.string = this._tacticsButtonCaption || services().i18n.t('battle.tactics');

        // 奧義大圓點擊
        this._ultimateBtnNode = binder.getNode('UltimateBtn');
        this._ultimateBtnNode?.on(Button.EventType.CLICK, this._onUltimateClick, this);

        // 語系字串晚到或切換語系時，動態字（奧義、計謀）要跟著重繪；onDestroy 取消（PROG-2-10124）
        this._unsubLocaleRefresh?.();
        this._unsubLocaleRefresh = services().i18n.onLocaleChanged(() => this._refreshLocaleTexts());

        // 結束回合、計謀、單挑
        binder.getNode('EndTurnBtn')?.on(Button.EventType.CLICK, this._onEndTurnClick, this);
        this._tacticsButton = binder.getNode('TacticsBtn')?.getComponent(Button) ?? null;
        applyTacticsDim(this._tacticsButton, this._tacticEnabled, this._tacticsStyle);
        binder.getNode('TacticsBtn')?.on(Button.EventType.CLICK, this._onTacticsClick, this);
        binder.getNode('DuelBtn')?.on(Button.EventType.CLICK, this._onDuelClick, this);
        this._duelButtonNode = binder.getNode('DuelBtn');
        this._applyDuelLock();
        // 綁定完成後立即用目前 SP 狀態重繪一次，避免首幀殘留版型預設字「奧義準備中」（Issue #2159）
        this._onSpChanged({ faction: Faction.Player, sp: this._currentSp, maxSp: this._maxSp });

        UCUFLogger.info(LogCategory.UI, 
            `[ActionCommandComposite] 綁定完成 — ring:${!!this._spRingSprite}` +
            ` ultLabel:${!!this._ultLabel}`
        );

        // 診斷：_onAfterBuildReady 時記錄詳細位置
        const root = this.node.children[0];
        if (root) {
            logBattleUIPosition('ActionCommandComposite._onAfterBuildReady', root);
        }

        this._flushReadyWaiters(true);
    }

    // ── 事件訂閱 ─────────────────────────────────────────────

    private _subscribeEvents(): void {
        if (this._unsubs.length > 0) return;
        this._unsubs.push(
            services().event.on('hud-ultimate-requested', () => this._onUltimateClick()),
            services().event.on(EVENT_NAMES.GeneralSpChanged, this._onSpChanged.bind(this)),
            services().event.on(EVENT_NAMES.GeneralSkillUsed, this._onSkillUsed.bind(this)),
        );
    }

    /** 玩家奧義生效後記下 skillId，選單灰化（PROG-2-1512） */
    private _onSkillUsed(data: { faction: Faction; skillId?: string; ultimateId?: string; sourceType?: SkillSourceType }): void {
        if (data.faction !== Faction.Player || data.sourceType !== SkillSourceType.Ultimate || !data.skillId) return;
        this._usedUltimateSkillIds.add(ultimateUsageKey({ skillId: data.skillId, ultimateId: data.ultimateId }));
    }

    /** GeneralSpChanged handler — 只更新玩家方 SP 環 */
    private _onSpChanged(data: { faction: Faction; sp: number; maxSp: number }): void {
        if (data.faction !== Faction.Player) return;

        this._currentSp = data.sp;
        this._maxSp     = data.maxSp > 0 ? data.maxSp : 100;

        const ring    = ultimateRingState(this._currentSp, this._maxSp);
        const pct     = ring.pct;
        const isReady = ring.ready;

        // 更新 SP 填充環（Sprite Filled radial）；滿格亮色＋呼吸脈衝，未滿暗色（§2.4）
        if (this._spRingSprite) {
            this._spRingSprite.fillRange = ring.ratio;
            this._spRingSprite.color = new Color(ring.color[0], ring.color[1], ring.color[2], 255);
        }
        this._setReadyPulse(isReady);

        // 更新奧義標籤（SP滿→發動，SP未滿→奧義）
        if (this._ultLabel) {
            this._ultLabel.string = services().i18n.t(isReady ? 'ui.ultimate.ready' : 'ui.ultimate.label');
        }

        // 更新 SP 百分比數字（SP 滿時隱藏）
        if (this._spPctLabel) {
            this._spPctLabel.node.active = !isReady;
            if (!isReady) this._spPctLabel.string = `SP ${pct}%`;
        }
    }

    /** 語系切換後重繪動態字：奧義標籤、計謀鈕、單挑鎖定字 */
    private _refreshLocaleTexts(): void {
        this._onSpChanged({ faction: Faction.Player, sp: this._currentSp, maxSp: this._maxSp });
        const last = this._lastTacticSummary;
        if (last) this.setTacticSummary(last.label, last.points, last.reason, last.shortReason);
        else if (this._tacticsLabel) this._tacticsLabel.string = services().i18n.t('battle.tactics');
        this._applyDuelLock();
    }

    private _setReadyPulse(on: boolean): void {
        const btn = this._ultimateBtnNode;
        if (on) {
            if (this._readyPulse || !btn) return;
            const { scaleMax, halfPeriodSec } = ULTIMATE_READY_PULSE;
            btn.setScale(1, 1, 1);
            this._readyPulse = tween(btn)
                .to(halfPeriodSec, { scale: new Vec3(scaleMax, scaleMax, 1) })
                .to(halfPeriodSec, { scale: new Vec3(1, 1, 1) })
                .union()
                .repeatForever()
                .start();
            return;
        }
        this._readyPulse?.stop();
        this._readyPulse = null;
        if (btn && btn.isValid) btn.setScale(1, 1, 1);
    }

    // ── 按鈕事件 ─────────────────────────────────────────────

    /**
     * 奧義大圓點擊：
     *   SP >= 100% → 開啟 UltimateSelectPopup（起中展開小窗）
     *   SP < 100%  → toast 提示「奧義蓄力中」
     *
     * Unity 對照：UltimateButton.OnClick() → 檢查 sp >= maxSp → ShowSkillSelectPopup()
     */
    private _onUltimateClick(): void {
        const isReady = this._maxSp > 0 && this._currentSp >= this._maxSp;
        if (!isReady) {
            services().event.emit(EVENT_NAMES.ShowToast, { text: services().i18n.t('ui.ultimate.charging_detail', String(this._currentSp), String(this._maxSp), String(this._maxSp)) });
            return;
        }

        this._ensureUltimatePopup();

        const skills = this._ultimateSkills.length > 0
            ? markUsedUltimates(this._ultimateSkills, this._usedUltimateSkillIds)
            : [{ skillId: UNASSIGNED_ULTIMATE_SKILL_ID, label: services().i18n.t('ui.ultimate.unassigned'), costSp: this._maxSp }];

        this.ultimateSelectPopup!.show(skills, { current: this._currentSp, max: this._maxSp });
    }

    /** 懶建立奧義小窗（已綁定或建過就沿用）；小窗建好前不會顯示，見 UltimateSelectPopup.show */
    private _ensureUltimatePopup(): void {
        if (!this.ultimateSelectPopup) {
            this.ultimateSelectPopup = this._createUltimatePopupNode().addComponent(UltimateSelectPopup);
        }
    }

    /**
     * 奧義選單要鋪滿整個畫面：掛在 Canvas 底下並四邊貼齊，遮罩與底板才有尺寸、卡片才能置中。
     * 原本掛在操作列裡一個 220×0 的節點上，遮罩與底板高度都是 0，卡片被擠在右下角、「取消」疊在「結束回合」上（PROG-2-9328）。
     * Unity 對照：把彈窗放到全螢幕的 Overlay Canvas，而不是塞在某個按鈕群組的 RectTransform 底下。
     */
    private _createUltimatePopupNode(): Node {
        const popupNode = new Node('UltimateSelectPopup');
        popupNode.layer = this.node.layer;
        const canvasNode = this.node.scene?.getComponentInChildren(Canvas)?.node ?? this.node;
        canvasNode.addChild(popupNode);
        const canvasSize = canvasNode.getComponent(UITransform)?.contentSize;
        const transform = popupNode.addComponent(UITransform);
        if (canvasSize) transform.setContentSize(canvasSize.width, canvasSize.height);
        const widget = popupNode.addComponent(Widget);
        widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
        widget.top = widget.bottom = widget.left = widget.right = 0;
        return popupNode;
    }

    /** 結束回合：通知父節點（BattleScene 監聽 this.node 的 'endTurn' 事件） */
    private _onEndTurnClick(): void {
        this.node.emit('endTurn');
    }

    /** 計謀：通知父節點 */
    private _onTacticsClick(): void {
        // 不可用時先說明原因（灰掉的按鈕點了不能沒有回饋），再擋下
        if (!this._tacticClickable) this._toastTacticsBlocked();
        if (!this._tacticClickable) return;
        this.node.emit('tactics');
    }

    private _toastTacticsBlocked(): void {
        const i18n = services().i18n;
        const text = this._tacticReason ? i18n.t('battle.tactics.blocked', this._tacticReason) : i18n.t('battle.tactics.blocked_generic');
        services().event.emit(EVENT_NAMES.ShowToast, { text });
    }

    /**
     * 單挑：廣播全域事件
     * Unity 對照：DuelButton.OnClick() → EventManager.TriggerEvent(GameEventType.DuelChallenge)
     */
    private _onDuelClick(): void {
        services().event.emit(EVENT_NAMES.GeneralDuelChallenge, { faction: Faction.Player });
    }

    private _flushReadyWaiters(ready: boolean): void {
        while (this._readyWaiters.length > 0) {
            const resolve = this._readyWaiters.shift();
            resolve?.(ready);
        }
    }
}

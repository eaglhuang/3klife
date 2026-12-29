import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { childRectInParent, END_TURN_HINT_HEIGHT, END_TURN_HINT_MAX_WIDTH, EndTurnConfirmState, EndTurnHintRect, endTurnHintHitHeight, endTurnHintPlacement, readyHaloRadius } from './BattleOperationGate';
import { currentScreenCssScale } from '../core/ReadableText';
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
 *   4. 奧義大圓點擊：SP < 100% 提示「奧義蓄力中」；SP >= 100% 直接放選中的那招（多招在鈕上左右切換）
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
import { _decorator, Button, Canvas, Color, EventTouch, Graphics, Label, Node, Sprite, Tween, tween, UITransform, Vec3, Widget } from 'cc';
import { activeBattlePhoneFrame, moveToPhoneRect } from '../core/BattlePhoneFrame';
import { BattleButtonStyle } from './BattleButtonStyle';
import { ULTIMATE_READY_PULSE, ultimateRingState } from '../../core/systems/UltimateRingView';
import { EVENT_NAMES, Faction } from '../../core/config/Constants';
import { services } from '../../core/managers/ServiceLoader';
import { CompositePanel } from '../core/CompositePanel';
import { TACTIC_REASON_NO_POINTS, TACTIC_REASON_WEATHER, tacticReasonText } from '../core/TacticAvailabilityPresenter';
import { UITemplateBinder } from '../core/UITemplateBinder';
import type { UltimateSkillItem } from './UltimateSelectPopup';
import { canSwitchUltimate, nextUltimateIndex, settleUltimateIndex } from '../core/UltimateSwitch';
import { markUsedUltimates, ultimateUsageKey } from '../core/UltimateUsage';
import { bindLongPressPreview } from '../core/LongPressPreview';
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

/** 換招後這段時間內按奧義鈕不施放（毫秒） */
const ULTIMATE_SWITCH_GUARD_MS = 400;

@ccclass('ActionCommandComposite')
export class ActionCommandComposite extends CompositePanel {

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
    /** 奧義鈕目前選中第幾招 */
    private _ultimateIndex = 0;
    private _ultimateArrows: Node[] = [];
    /** 還有幾招可換的小圓點 */
    private _ultimateDots: Node | null = null;
    /** 這次按壓已左右滑動換招 */
    private _ultimateSwiped = false;
    /** 這次按壓有左右拖動（含沒拖到換招門檻），放開不施放 */
    private _ultimateDragged = false;
    /** 剛換招的時刻；短時間內不接受施放，避免連點箭頭時誤放 */
    private _ultimateSwitchedAt = 0;
    /** 本場玩家已施放的奧義 skillId（PROG-2-1512） */
    private readonly _usedUltimateSkillIds = new Set<string>();
    private _tacticsSummaryLabel = '';

    // ── 目前 SP 狀態 ──────────────────────────────────────────
    private _tacticEnabled = true;
    private _tacticClickable = true;
    /** 計謀不可用的原因（由 setTacticSummary 傳入，用於點擊時的 Toast 說明） */
    private _tacticReason: string | null = null;
    private _tacticsButton: Button | null = null;
    /** 這次按壓已進入長按預覽（CLICK 要略過） */
    private _tacticsPreviewHeld: () => boolean = () => false;
    private _ultimateHelpHeld: () => boolean = () => false;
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
    /** SP 滿時的金色圓形光環：單一節點重用，脈衝 tween 掛在它身上（取代原本的方形框） */
    private _readyHalo: Node | null = null;
    private _spRingNode: Node | null = null;
    private _endTurnNode: Node | null = null;
    private _endTurnLocked = false;
    /** 結束回合二次確認：判斷是否還有未行動單位或可出陣名額（由戰場流程注入） */
    private _endTurnNeedsConfirm: () => boolean = () => false;
    private readonly _endTurnConfirm = new EndTurnConfirmState();
    private _endTurnHint: Node | null = null;
    /** 光環延後重算用：SP 已滿但按鈕尚未排版時為 true，下一幀再試 */
    private _readyWanted = false;
    private _haloRetryScheduled = false;
    /** 進入確認時的回合數；換回合就撤銷確認（PROG-2-11162） */
    private _turn = 0;
    private readonly _hideEndTurnHintLater = (): void => this._hideEndTurnConfirm();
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
            if (!this.isValid) return;
            this._isMounted = true;
            this._flushReadyWaiters(false);
        }
    }

    public setUltimateSkills(skills: UltimateSkillItem[]): void {
        this._ultimateSkills = [...skills];
        this._usedUltimateSkillIds.clear();
        this._ultimateIndex = 0;
        this._refreshUltimateState();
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
        // 有點數時標題寫「計謀點」、下一行只放數字（「計謀點 20」），不再和量表「鼓舞」混淆；沒點數維持「計謀」
        // 新鍵翻譯管理員補齊前缺譯時顯示繁中原文（tr 保底，不會露出鍵名）
        const pointsTitle = i18n.tr('battle.tactics.points_title', '計謀點');
        const pointNumber = points?.current !== undefined ? (points.current > 99 ? '99+' : String(Math.max(0, Math.floor(points.current)))) : null;
        this._tacticsButtonCaption = reason === tacticReasonText(TACTIC_REASON_NO_POINTS) && pointNumber ? `${pointsTitle}\n${pointNumber}`
            : reason ? `${tacticsName}\n${shortReason || i18n.t('battle.tactics.limited')}`
            : pointNumber ? `${pointsTitle}\n${pointNumber}` : tacticsName;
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
        this._endTurnLocked = locked;
        if (locked) this._hideEndTurnConfirm();
        this._endTurnStyle?.setDisabled(locked);
    }

    /** 結束回合前二次確認的判斷：回傳 true 代表還有可做的事，第一次按要先確認（PROG-2-10878） */
    public setEndTurnNeedsConfirm(fn: () => boolean): void {
        this._endTurnNeedsConfirm = fn;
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
                captionKey: 'battle.end_turn', fontSize: 34, bold: true,
            });
        }
        const tacticsNode = binder.getNode('TacticsBtn');
        if (tacticsNode) {
            this._tacticsStyle = BattleButtonStyle.attach(tacticsNode, {
                variant: 'secondary', icon: 'tactics', iconLayout: 'corner', iconSize: 12, label: this._tacticsLabel, fontSize: 23, bold: true,
            });
        }
        const duelNode = binder.getNode('DuelBtn');
        if (duelNode) {
            this._duelStyle = BattleButtonStyle.attach(duelNode, {
                variant: 'gold', icon: 'sortie', iconLayout: 'corner', iconSize: 16, label: binder.getLabel('DuelLabel'), fontSize: 30, bold: true,
            });
        }
    }

    // ── CompositePanel 鉤子 ───────────────────────────────────

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        // SP 環 Sprite（fillRange 由事件驅動）
        const spRingNode = binder.getNode('SpRing');
        this._spRingNode = spRingNode ?? null;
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
        // 長按：手機看奧義說明，桌面預覽命中範圍與傷害；放開不施放
        if (this._ultimateBtnNode) {
            this._ultimateHelpHeld = bindLongPressPreview(this, this._ultimateBtnNode,
                () => {
                    if (activeBattlePhoneFrame()) { services().event.emit('battle-ultimate-help', undefined); return; }
                    const skill = this._selectedUltimate();
                    if (skill && !skill.used && !skill.pending) services().event.emit(EVENT_NAMES.SkillPreviewRequested, { sourceType: 'ultimate', skillId: skill.skillId, ultimateId: skill.ultimateId });
                },
                () => { if (!activeBattlePhoneFrame()) services().event.emit(EVENT_NAMES.SkillPreviewEnded, {}); });
            this._bindUltimateSwipe(this._ultimateBtnNode);
        }

        // 語系字串晚到或切換語系時，動態字（奧義、計謀）要跟著重繪；onDestroy 取消（PROG-2-10124）
        this._unsubLocaleRefresh?.();
        this._unsubLocaleRefresh = services().i18n.onLocaleChanged(() => this._refreshLocaleTexts());

        // 結束回合、計謀、單挑
        this._endTurnNode = binder.getNode('EndTurnBtn');
        this._endTurnNode?.on(Button.EventType.CLICK, this._onEndTurnClick, this);
        this._tacticsButton = binder.getNode('TacticsBtn')?.getComponent(Button) ?? null;
        applyTacticsDim(this._tacticsButton, this._tacticEnabled, this._tacticsStyle);
        const tacticsBtn = binder.getNode('TacticsBtn');
        tacticsBtn?.on(Button.EventType.CLICK, this._onTacticsClick, this);
        // 長按預覽傷害（PROG-2-11160）：放開只收起預覽，不施放
        if (tacticsBtn) {
            this._tacticsPreviewHeld = bindLongPressPreview(this, tacticsBtn,
                () => services().event.emit(EVENT_NAMES.SkillPreviewRequested, { sourceType: 'tactic' }),
                () => services().event.emit(EVENT_NAMES.SkillPreviewEnded, {}));
        }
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
            services().event.on('hud-ultimate-requested', () => this._castSelectedUltimate()),
            services().event.on(EVENT_NAMES.GeneralSpChanged, this._onSpChanged.bind(this)),
            services().event.on(EVENT_NAMES.GeneralSkillUsed, this._onSkillUsed.bind(this)),
            // 局面變了就撤銷結束回合確認，避免殘留到下一回合變成按一下就結束（PROG-2-11162）
            services().event.on(EVENT_NAMES.UnitDeployed, (d: { faction: Faction }) => { if (d.faction === Faction.Player) this._hideEndTurnConfirm(); }),
            services().event.on(EVENT_NAMES.TurnPhaseChanged, (d: { turn: number }) => {
                if (d.turn !== this._turn) this._hideEndTurnConfirm();
                this._turn = d.turn;
            }),
            services().event.on(EVENT_NAMES.BattleEnded, () => this._hideEndTurnConfirm()),
            services().event.on(EVENT_NAMES.GeneralVitalityChanged, (d: { faction: Faction }) => {
                if (d.faction === Faction.Player) this._refreshUltimateState();
            }),
        );
    }

    /** 玩家奧義生效後記下 skillId，選單灰化（PROG-2-1512） */
    private _onSkillUsed(data: { faction: Faction; skillId?: string; ultimateId?: string; sourceType?: SkillSourceType }): void {
        // 玩家施放技能＝做了別的操作，撤銷結束回合確認（裁決：提示留到玩家做別的操作才收）
        if (data.faction === Faction.Player) this._hideEndTurnConfirm();
        if (data.faction !== Faction.Player || data.sourceType !== SkillSourceType.Ultimate || !data.skillId) return;
        this._usedUltimateSkillIds.add(ultimateUsageKey({ skillId: data.skillId, ultimateId: data.ultimateId }));
        this._refreshUltimateState();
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
            // 滿格時改由金色圓形光環表現，藍色環隱藏，避免方框殘影
            this._spRingSprite.node.active = !isReady;
        }
        // 精力不夠時就算 SP 滿也不亮「發動」：灰鈕並寫原因，點開小窗可看詳細（PROG-2-11191）
        const lowVitality = (this._ultimateSkills?.[0]?.vitalityBlockedPct?.() ?? null) !== null;
        const selected = this._selectedUltimate();
        const castable = isReady && !lowVitality && !selected?.used;
        this._refreshUltimateArrows();
        this._setReadyPulse(castable);
        this._applyUltimateDim(castable);

        // 更新奧義標籤（SP滿→發動，SP未滿→奧義）
        if (this._ultLabel) {
            this._ultLabel.string = castable || !selected ? services().i18n.t(castable ? 'ui.ultimate.ready' : 'ui.ultimate.label')
                : selected.used ? services().i18n.t('battle.ultimate.used', selected.label) : selected.label;
        }

        // 第二行：可放時寫招名，不能放時寫 SP 百分比或原因
        if (this._spPctLabel) {
            this._spPctLabel.node.active = !castable || !!selected;
            this._spPctLabel.string = castable ? (selected?.label ?? '') : lowVitality ? services().i18n.t('ui.ultimate.vitality_short') : `SP ${pct}%`;
        }
    }

    /** 以目前 SP 重繪奧義鈕（精力或奧義清單變動時用） */
    private _refreshUltimateState(): void {
        this._onSpChanged({ faction: Faction.Player, sp: this._currentSp, maxSp: this._maxSp });
    }

    /**
     * SP 未滿時奧義鈕灰階（PROG-2-11120）：只灰按鈕本體，不動 SP 環；不改 interactable，
     * 點擊仍由 _onUltimateClick 顯示「蓄力中」提示。
     */
    private _applyUltimateDim(ready: boolean): void {
        const btn = this._ultimateBtnNode;
        if (!btn) return;
        const ringNode = this._spRingSprite?.node ?? null;
        for (const sprite of btn.getComponentsInChildren(Sprite)) {
            if (ringNode && (sprite.node === ringNode || sprite.node.isChildOf(ringNode))) continue;
            sprite.grayscale = !ready;
        }
    }

    /** 語系切換後重繪動態字：奧義標籤、計謀鈕、單挑鎖定字 */
    private _refreshLocaleTexts(): void {
        // ?.：測試以 Object.create 造出沒有欄位初始值的實例
        if (this._endTurnConfirm?.confirming) this._showEndTurnConfirm();
        this._onSpChanged({ faction: Faction.Player, sp: this._currentSp, maxSp: this._maxSp });
        const last = this._lastTacticSummary;
        if (last) this.setTacticSummary(last.label, last.points, last.reason, last.shortReason);
        else if (this._tacticsLabel) this._tacticsLabel.string = services().i18n.t('battle.tactics');
        this._applyDuelLock();
    }

    /** 奧義大圓外圍的金色圓形光環（單一節點、重用）；只畫圓，不畫方框 */
    private _ensureReadyHalo(): Node | null {
        const btn = this._ultimateBtnNode;
        if (!btn) return null;
        if (this._readyHalo?.isValid) return this._readyHalo;
        // 按鈕尚未排版（contentSize 無效）時不建立，避免用錯誤半徑畫死；由 _setReadyPulse 延後重試
        const radius = readyHaloRadius(btn.getComponent(UITransform)?.contentSize);
        if (radius === null) return null;
        const halo = new Node('UltimateReadyHalo');
        halo.layer = btn.layer;
        btn.addChild(halo);
        halo.addComponent(UITransform).setContentSize(radius * 2 + 16, radius * 2 + 16);
        const g = halo.addComponent(Graphics);
        g.lineWidth = 12;
        g.strokeColor = new Color(212, 175, 55, 90);
        g.circle(0, 0, radius + 4);
        g.stroke();
        g.lineWidth = 5;
        g.strokeColor = new Color(244, 214, 120, 255);
        g.circle(0, 0, radius);
        g.stroke();
        halo.active = false;
        this._readyHalo = halo;
        return halo;
    }

    /** 行動演出藏起還原後：依目前 SP／可用狀態重畫奧義鈕、光環與灰階（脈衝是循環動畫，不需停） */
    public settleAfterVeil(): void {
        this._refreshUltimateState();
    }

    private _setReadyPulse(on: boolean): void {
        this._readyWanted = on;
        if (on) {
            const halo = this._ensureReadyHalo();
            if (!halo) {
                // 按鈕還沒排版好：下一幀重試（只排一次，避免重複排程）
                if (!this._haloRetryScheduled) {
                    this._haloRetryScheduled = true;
                    // 重試回呼裡會走到這裡：同一函式要先取消才排得上
                    this.unschedule(this._retryReadyHalo);
                    this.scheduleOnce(this._retryReadyHalo, 0);
                }
                return;
            }
            halo.active = true;
            if (this._readyPulse) return;
            const { scaleMax, halfPeriodSec } = ULTIMATE_READY_PULSE;
            halo.setScale(1, 1, 1);
            this._readyPulse = tween(halo)
                .to(halfPeriodSec, { scale: new Vec3(scaleMax, scaleMax, 1) })
                .to(halfPeriodSec, { scale: new Vec3(1, 1, 1) })
                .union()
                .repeatForever()
                .start();
            return;
        }
        if (this._haloRetryScheduled) {
            this._haloRetryScheduled = false;
            this.unschedule(this._retryReadyHalo);
        }
        this._readyPulse?.stop();
        this._readyPulse = null;
        if (this._readyHalo?.isValid) {
            this._readyHalo.setScale(1, 1, 1);
            this._readyHalo.active = false;
        }
    }

    // ── 按鈕事件 ─────────────────────────────────────────────

    /**
     * 奧義大圓點擊：直接放目前選中的那招，不開選單（使用者 12/25）。
     * SP 未滿、精力不足、已用過、效果未完成、未配置時只提示原因。
     */
    private _onUltimateClick(): void {
        if (this._ultimateHelpHeld() || this._ultimateDragged || Date.now() - (this._ultimateSwitchedAt ?? 0) < ULTIMATE_SWITCH_GUARD_MS) return;
        this._castSelectedUltimate();
    }

    private _castSelectedUltimate(): void {
        const i18n = services().i18n;
        const toast = (text: string): void => { services().event.emit(EVENT_NAMES.ShowToast, { text }); };
        if (this._maxSp <= 0 || this._currentSp < this._maxSp) {
            toast(i18n.t('ui.ultimate.charging_detail', String(this._currentSp), String(this._maxSp), String(this._maxSp)));
            return;
        }
        const skill = this._selectedUltimate();
        if (!skill) { toast(i18n.t('ui.ultimate.unassigned_toast')); return; }
        if (skill.used) { toast(i18n.t('battle.ultimate.used', skill.label)); return; }
        if (skill.pending) { toast(`${skill.label}（${i18n.t('ui.tally.card.pending_effect')}）`); return; }
        const vitality = skill.vitalityBlockedPct?.() ?? null;
        if (vitality !== null) { toast(i18n.t('ui.ultimate.vitality_need', String(vitality))); return; }
        services().event.emit(EVENT_NAMES.UltimateSkillSelected, { skillId: skill.skillId, ultimateId: skill.ultimateId });
    }

    /** 選中的奧義（含本場已用標記）；選中的放過了會自動換到下一招 */
    private _selectedUltimate(): (UltimateSkillItem & { used: boolean }) | null {
        // ?? []：測試以 Object.create 造出沒有欄位初始值的實例
        const items = markUsedUltimates(this._ultimateSkills ?? [], this._usedUltimateSkillIds);
        this._ultimateIndex = settleUltimateIndex(items, this._ultimateIndex ?? 0);
        return items[this._ultimateIndex] ?? null;
    }

    private _switchUltimate(step: 1 | -1): void {
        const items = markUsedUltimates(this._ultimateSkills, this._usedUltimateSkillIds);
        const next = nextUltimateIndex(items, this._ultimateIndex, step);
        if (next === this._ultimateIndex) return;
        this._ultimateIndex = next;
        this._ultimateSwitchedAt = Date.now();
        this._refreshUltimateState();
        // 橫拿時鈕面是主將頭像、看不到招名，所以換招都報一次名字
        services().event.emit(EVENT_NAMES.ShowToast, { text: items[next].label });
    }

    /** 在奧義鈕上左右滑動換招；一次按壓只換一招，放開不施放 */
    private _bindUltimateSwipe(btn: Node): void {
        btn.on(Node.EventType.TOUCH_START, () => { this._ultimateSwiped = this._ultimateDragged = false; });
        btn.on(Node.EventType.TOUCH_MOVE, (ev: EventTouch) => {
            if (this._ultimateSwiped || this._ultimateHelpHeld()) return;
            const dx = ev.getUILocation().x - ev.getUIStartLocation().x;
            const width = (btn.getComponent(UITransform)?.width ?? 0) * Math.abs(btn.worldScale.x);
            if (width > 0 && Math.abs(dx) >= width * 0.1) this._ultimateDragged = true;
            if (width <= 0 || Math.abs(dx) < width * 0.25 || !canSwitchUltimate(markUsedUltimates(this._ultimateSkills, this._usedUltimateSkillIds))) return;
            this._ultimateSwiped = true;
            this._switchUltimate(dx < 0 ? 1 : -1);
        });
    }

    /** 左右箭頭：還能放的奧義超過一招才出現；點擊範圍比圖形大，貼在圓鈕兩側 */
    private _refreshUltimateArrows(): void {
        const btn = this._ultimateBtnNode;
        // 按鈕還沒排版好（寬度 0）就先不建，下次重繪再補
        if (!btn?.isValid || !btn.getComponent(UITransform)?.width) return;
        const items = markUsedUltimates(this._ultimateSkills, this._usedUltimateSkillIds);
        const show = canSwitchUltimate(items);
        this._drawUltimateDots(btn, show ? items : []);
        if (show && this._ultimateArrows.length === 0) this._ultimateArrows = ([-1, 1] as const).map((step) => this._createUltimateArrow(btn, step));
        for (const arrow of this._ultimateArrows) {
            arrow.active = show;
            // 橫拿的主將頭像是後加的子節點，箭頭要維持在它上面
            if (show) arrow.setSiblingIndex(btn.children.length - 1);
        }
    }

    /** 鈕下緣的小圓點：一點代表一招還能放的奧義，亮的是目前這招 */
    private _drawUltimateDots(btn: Node, items: readonly (UltimateSkillItem & { used: boolean })[]): void {
        if (items.length === 0) {
            if (this._ultimateDots?.isValid) this._ultimateDots.active = false;
            return;
        }
        const { width: w, height: h } = btn.getComponent(UITransform)!.contentSize;
        if (!this._ultimateDots?.isValid) {
            this._ultimateDots = new Node('UltDots');
            this._ultimateDots.layer = btn.layer;
            btn.addChild(this._ultimateDots);
            this._ultimateDots.addComponent(UITransform).setContentSize(w * 0.5, h * 0.1);
            this._ultimateDots.addComponent(Graphics);
        }
        const dots = this._ultimateDots;
        dots.active = true;
        dots.setPosition(0, -h * 0.42, 0);
        dots.setSiblingIndex(btn.children.length - 1);
        const g = dots.getComponent(Graphics)!;
        g.clear();
        const shown = items.map((item, index) => ({ item, index })).filter(({ item }) => !item.used && !item.pending);
        const gap = w * 0.11;
        shown.forEach(({ index }, i) => {
            const on = index === this._ultimateIndex;
            g.fillColor = on ? new Color(255, 222, 120, 255) : new Color(200, 206, 220, 150);
            g.circle((i - (shown.length - 1) / 2) * gap, 0, w * (on ? 0.036 : 0.025));
            g.fill();
        });
    }

    private _createUltimateArrow(btn: Node, step: 1 | -1): Node {
        const { width: w, height: h } = btn.getComponent(UITransform)!.contentSize;
        const node = new Node(step < 0 ? 'UltPrev' : 'UltNext');
        node.layer = btn.layer;
        btn.addChild(node);
        node.addComponent(UITransform).setContentSize(w * 0.36, h);
        node.setPosition(step * w * 0.42, 0, 0);
        const g = node.addComponent(Graphics);
        const r = w * 0.13;
        g.fillColor = new Color(20, 24, 34, 225);
        g.circle(0, 0, r);
        g.fill();
        g.lineWidth = 2;
        g.strokeColor = new Color(244, 214, 120, 255);
        g.circle(0, 0, r);
        g.stroke();
        g.lineWidth = 4;
        g.moveTo(-step * r * 0.25, r * 0.5);
        g.lineTo(step * r * 0.35, 0);
        g.lineTo(-step * r * 0.25, -r * 0.5);
        g.stroke();
        const button = node.addComponent(Button);
        button.target = node;
        node.on(Button.EventType.CLICK, () => this._switchUltimate(step));
        return node;
    }

    /**
     * 結束回合：還有未行動單位或可出陣名額時，第一次按只跳小提示請再按一次確認（點提示可取消）；
     * 已無可做的事或鈕已鎖定，直接結束。第二次按才通知父節點（BattleScene 監聽 this.node 的 'endTurn' 事件）。
     */
    private _onEndTurnClick(): void {
        // 只有未在確認中且鈕未鎖時才查詢是否需要確認（維持原本的惰性求值）
        const needsConfirm = !this._endTurnConfirm.confirming && !this._endTurnLocked && this._endTurnNeedsConfirm();
        if (this._endTurnConfirm.onEndTurnPress({ locked: this._endTurnLocked, needsConfirm }) === 'show-hint') {
            this._showEndTurnConfirm();
            return;
        }
        this._hideEndTurnConfirm();
        this.node.emit('endTurn');
    }

    /** 重試光環建立（按鈕尚未排版時）；SP 已不再滿則不做事 */
    private readonly _retryReadyHalo = (): void => {
        this._haloRetryScheduled = false;
        if (this._readyWanted) this._setReadyPulse(true);
    };

    /** 結束回合二次確認提示：懶建立一次、之後重用；逾時由 update 收起。鈕本身同步換成確認外觀 */
    private _showEndTurnConfirm(): void {
        const hint = this._ensureEndTurnHint();
        if (!hint) {
            this._endTurnConfirm.cancel();
            return;
        }
        hint.getChildByName('Text')!.getComponent(Label)!.string = services().i18n.t('ui.battle.end_turn.confirm');
        this._layoutEndTurnHint(hint);
        hint.active = true;
        this._applyEndTurnArmed(true);
    }

    /** 確認中：鈕換啟用中外觀（金框發光）與「再按確認」；只換靜態樣式，不加動畫 */
    private _applyEndTurnArmed(armed: boolean): void {
        const style = this._endTurnStyle;
        if (!style) return;
        style.setActive(armed);
        const label = style.getLabel();
        if (label) label.string = services().i18n.t(armed ? 'battle.end_turn.confirm_btn' : 'battle.end_turn');
    }

    private _hideEndTurnConfirm(): void {
        this._endTurnConfirm.cancel();
        this._applyEndTurnArmed(false);
        if (this._endTurnHint?.isValid) this._endTurnHint.active = false;
    }

    /** 節點在父節點座標系的矩形（中心＋寬高）；position 是錨點位置，換成中心 */
    private _rectInParent(node: Node | null | undefined): EndTurnHintRect | null {
        const tf = node?.getComponent(UITransform);
        if (!node || !tf) return null;
        return {
            cx: node.position.x + (0.5 - tf.anchorPoint.x) * tf.width,
            cy: node.position.y + (0.5 - tf.anchorPoint.y) * tf.height,
            width: tf.width,
            height: tf.height,
        };
    }

    /**
     * 把提示放到結束回合鈕上方（右緣對齊、水平夾在可視範圍內，且不遮計謀／出陣／奧義），並重畫底板寬度。
     * 位置計算走 endTurnHintLayout（純函式）；可視範圍由 Canvas 換算成父節點座標。
     */
    private _layoutEndTurnHint(hint: Node): void {
        const endNode = this._endTurnNode;
        const parent = endNode?.parent;
        const endTf = endNode?.getComponent(UITransform);
        const parentTf = parent?.getComponent(UITransform);
        const canvasNode = this.node.scene?.getComponentInChildren(Canvas)?.node ?? null;
        const canvasTf = canvasNode?.getComponent(UITransform);
        if (!endNode || !parent || !endTf || !parentTf || !canvasNode || !canvasTf) {
            hint.setPosition(0, 0, 0);
            return;
        }
        // 可視範圍：Canvas 左右邊（世界座標）換成父節點座標
        const leftW = canvasNode.worldPosition.x - canvasTf.contentSize.width * canvasTf.anchorPoint.x;
        const rightW = leftW + canvasTf.contentSize.width;
        const aLocal = parentTf.convertToNodeSpaceAR(new Vec3(leftW, 0, 0)).x;
        const bLocal = parentTf.convertToNodeSpaceAR(new Vec3(rightW, 0, 0)).x;
        // 需避開的可點按鈕：計謀、出陣、奧義（同一父節點）
        const avoid: EndTurnHintRect[] = [];
        for (const name of ['TacticsBtn', 'DuelBtn', 'UltimateBtn']) {
            const button = parent.getChildByName(name);
            const rect = this._rectInParent(button);
            if (!button || !rect) continue;
            avoid.push(rect);
            // 小螢幕另掛的觸控判定區（TouchHit）比按鈕高，也要避開（PROG-2-11162）
            const hit = button.getChildByName('TouchHit');
            const hitRect = hit?.active ? this._rectInParent(hit) : null;
            if (hitRect) avoid.push(childRectInParent(button.position, button.scale.x, hitRect));
        }
        const btnRect = this._rectInParent(endNode)!;
        // 熱區高度至少 48 螢幕 px（縮小的戰場畫面下底板會太薄）；底板貼在熱區下緣（靠近結束回合鈕），熱區往上延伸
        const hitH = endTurnHintHitHeight(currentScreenCssScale());
        const layout = endTurnHintPlacement(
            btnRect,
            avoid,
            { minX: Math.min(aLocal, bLocal), maxX: Math.max(aLocal, bLocal) },
            hitH,
        );
        hint.setScale(1, 1, 1);
        hint.setPosition(layout.x, layout.y, 0);
        hint.getComponent(UITransform)!.setContentSize(layout.width, hitH);
        const g = hint.getComponent(Graphics)!;
        g.clear();
        g.fillColor = new Color(24, 16, 10, 235);
        g.strokeColor = new Color(244, 206, 96, 255);
        g.lineWidth = 2;
        g.roundRect(-layout.width / 2, -hitH / 2, layout.width, END_TURN_HINT_HEIGHT, 10);
        g.fill();
        g.stroke();
        const textNode = hint.getChildByName('Text')!;
        textNode.setPosition(0, -hitH / 2 + END_TURN_HINT_HEIGHT / 2, 0);
        textNode.getComponent(UITransform)!.setContentSize(layout.width - 16, END_TURN_HINT_HEIGHT - 8);
        const phone = activeBattlePhoneFrame();
        if (phone) {
            // 手機：放在鼓舞條上方、右緣切齊結束回合鈕，字放大到看得清楚
            const { spBar, endTurn } = { spBar: phone.layout.spBar, endTurn: phone.layout.buttons.endTurn! };
            const k = (phone.unitsPerPx * 14) / 32;
            hint.setScale(k, k, 1);
            const w = (layout.width * k) / phone.unitsPerPx;
            const h = (hitH * k) / phone.unitsPerPx;
            moveToPhoneRect(hint, phone, { x: endTurn.x + endTurn.w - w, y: spBar.y - 8 - h, w, h }, canvasNode);
        }
    }

    private _ensureEndTurnHint(): Node | null {
        if (this._endTurnHint?.isValid) return this._endTurnHint;
        const parent = this._endTurnNode?.parent;
        if (!parent) return null;
        // 單一重用節點：底板畫在提示本身（Graphics），文字放子節點，子節點渲染在底板之上
        const hint = new Node('EndTurnConfirmHint');
        hint.layer = parent.layer;
        parent.addChild(hint);
        hint.addComponent(UITransform).setContentSize(END_TURN_HINT_MAX_WIDTH, END_TURN_HINT_HEIGHT);
        hint.addComponent(Graphics);
        const textNode = new Node('Text');
        textNode.layer = hint.layer;
        hint.addChild(textNode);
        textNode.addComponent(UITransform).setContentSize(END_TURN_HINT_MAX_WIDTH - 16, END_TURN_HINT_HEIGHT - 8);
        const label = textNode.addComponent(Label);
        label.useSystemFont = true;
        const font = services().i18n.getFont('body');
        if (font) label.font = font;
        label.overflow = Label.Overflow.SHRINK;
        label.enableWrapText = false;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.fontSize = 32;
        label.lineHeight = 38;
        label.isBold = true;
        label.color = new Color(244, 206, 96, 255);
        label.enableOutline = true;
        label.outlineColor = new Color(0, 0, 0, 255);
        label.outlineWidth = 2;
        // 點提示本身就是取消（不會觸發結束回合）
        const button = hint.addComponent(Button);
        button.transition = Button.Transition.NONE;
        hint.on(Button.EventType.CLICK, this._hideEndTurnHintLater, this);
        hint.active = false;
        this._endTurnHint = hint;
        return hint;
    }

    /** 計謀：通知父節點 */
    private _onTacticsClick(): void {
        if (this._tacticsPreviewHeld()) return;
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

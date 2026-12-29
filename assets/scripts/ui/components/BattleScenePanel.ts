// @spec-source → 見 docs/cross-reference-index.md
/**
 * BattleScenePanel — 戰鬥場景 UI 總調度器
 *
 * 職責：
 *   1. 串聯 BattleHUD、TigerTallyPanel、BattleLogPanel、ActionCommandPanel、UnitInfoPanel
 *   2. [P3-R1c] 訂閱 UI_EVENTS.CardSelected → 接通 UnitInfoPanel.show()（已從函式指標改為事件總線）
 *   3. 監聽 TurnPhaseChanged：玩家部署階段啟用工具按鈕，非玩家階段禁用
 *   4. 提供遊戲內部 API（appendLog、setCards、setActiveUltimateCount）供 BattleScene 調用
 *
 * 掛載方式：放在戰鬥場景根節點，@property 綁定各子面板節點。
 *
 * Unity 對照：BattleUIManager（掛 Canvas 根的 Coordinator Component）
 */
import { _decorator, Component, Node, UITransform, Widget, Button, Label, Vec3 } from 'cc';
import { setNeedDeployHintGuideBottom } from './NeedDeployHintComposite';
import { phoneTutorialPlan, PHONE_TUTORIAL_FONT, PHONE_TUTORIAL_LINE } from '../../core/systems/BattlePhoneLayout';
import { activeBattlePhoneFrame, canvasNodeOf, fitToPhoneRect, currentBattleHint, isBattlePhoneOverlayOpen, setBattleGuideCardWaiting, watchBattleHintTurn, moveToPhoneRect } from '../core/BattlePhoneFrame';
import { battleCoachPlacement, battleCoachIsObstacle, coachBlockedZoneRects, coachFallbackPlacement, coachIsKeepClear, parseCoachPlacementConfig, DEFAULT_COACH_PLACEMENT, fitCoachPlacementToText, type CoachPlacementConfig, type CoachRect } from '../core/BattleCoachPlacement';
import type { OperationHint } from '../../core/systems/FirstBattleOperationGuide';
import { UIScreenPreviewHost } from './UIScreenPreviewHost';
import { placeTutorialTarget, ringTutorialHighlight } from '../core/OnboardingTargetHighlight';
const ROUND_GUIDE_TARGET = 'UltimateBtn';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { EVENT_NAMES, Faction, TurnPhase } from '../../core/config/Constants';
import { services } from '../../core/managers/ServiceLoader';
import { UI_EVENTS } from '../core/UIEvents';
import { battleTr } from '../../core/managers/BattleTr';
import { ActionCommandComposite } from './ActionCommandComposite';
import { BattleTouchEnlargeApplier, findNodeDeep } from '../core/BattleTouchEnlargeApplier';
import type { BattleHUD } from './BattleHUD';
import { BattleHUDComposite } from './BattleHUDComposite';
import { BattleLogComposite } from './BattleLogComposite';
import { styleBattleDialogButton } from './BattleDialogStyle';
import type { TallyCardData } from './TigerTallyComposite';
import { TigerTallyDetailComposite } from './TigerTallyDetailComposite';
import { TigerTallyComposite } from './TigerTallyComposite';
import { UnitInfoComposite } from './UnitInfoComposite';
import { UltimateSkillItem } from './UltimateSelectPopup';
import { registerBattleUIDiag } from './BattleUIDiag';
import type { DeployShortfall } from '../../core/systems/SortieDeployScripts';

const { ccclass, property } = _decorator;

@ccclass('BattleScenePanel')
export class BattleScenePanel extends Component {

    // ── Inspector 綁定（對應 battle-scene-main.json 的各子面板）─────────

    @property(Node)
    battleHUDHost: Node | null = null;

    @property(Node)
    tigerTallyHost: Node | null = null;

    @property(Node)
    unitInfoHost: Node | null = null;

    @property(Node)
    tigerTallyDetailHost: Node | null = null;

    @property(Node)
    battleLogHost: Node | null = null;

    @property(Node)
    actionCommandHost: Node | null = null;

    battleHUD: BattleHUD | null = null;
    battleHUDComposite: BattleHUDComposite | null = null;
    tigerTallyComposite: TigerTallyComposite | null = null;
    unitInfoComposite: UnitInfoComposite | null = null;
    tigerTallyDetailComposite: TigerTallyDetailComposite | null = null;
    battleLogComposite: BattleLogComposite | null = null;
    actionCommandComposite: ActionCommandComposite | null = null;
    /** 最近一次 TurnPhaseChanged 是否為玩家部署階段；null＝還沒收過階段事件 */
    private _playerDeployPhase: boolean | null = null;

    // ── 私有狀態 ─────────────────────────────────────────────
    private readonly _unsubs: (() => void)[] = [];

    // ── 生命週期 ─────────────────────────────────────────────

    private _guideHost: UIScreenPreviewHost | null = null;
    private _guideMount: Promise<void> | null = null;
    private _guideMinimized = false;
    /** 玩家在「預設收成頁籤」的步驟主動展開過的提示 key；換步驟即失效 */
    private _guideTabOverrideKey: string | null = null;
    private _guideControlsBound = false;
    private readonly _guideLayoutTick = (): void => { this._layoutOperationGuide(); };
    /** 上次實際套用的教學浮窗版面簽章；相同則略過寫入，避免每 0.25 秒重排 */
    private _guideLayoutSig = '';
    /** 操作指南 4 鈕的觸控判定區（小螢幕才生效；資料在 battle-touch-enlarge.json 的 BattleOperationGuide） */
    private readonly _guideTouch = new BattleTouchEnlargeApplier('BattleOperationGuide');
    private _guideHint: OperationHint | null = null;
    private _unwatchHintTurn: (() => void) | null = null;
    /** 目前沿用中的後備展開卡位置（理想位置放不下時） */
    private _guideFallbackRect: CoachRect | null = null;
    /** 教學浮窗是否展開中（縮成頁籤或收起不算）；變動時通知 BattleUIBridge 排隊橫幅 */
    private _tutorialCardOpen = false;
    /** 是否已回報過至少一次開合（第一次即使關著也要發事件） */
    private _tutorialCardReported = false;
    /** 教學浮窗擺放資料（data/battle-coach-placement.json）；載入前／失敗時用內建預設 */
    private _coachConfig: CoachPlacementConfig = DEFAULT_COACH_PLACEMENT;
    private _coachConfigLoad: Promise<void> | null = null;
    private _loadCoachConfig(): Promise<void> {
        this._coachConfigLoad ??= services().resource.loadJson<unknown>('data/battle-coach-placement')
            .then(raw => { this._coachConfig = parseCoachPlacementConfig(raw); })
            .catch(() => { this._coachConfig = DEFAULT_COACH_PLACEMENT; });
        return this._coachConfigLoad;
    }
    /** 教學文字走 i18n；查不到（回傳 key 本身）就用 zh-TW 後備文字 */
    private _guideText(hint: OperationHint): string {
        const i18n = services().i18n;
        const held = activeBattlePhoneFrame()?.layout.orientation;
        if (held === 'portrait' && hint.portraitKey && hint.portraitMessage) return i18n.tr(hint.portraitKey, hint.portraitMessage);
        if (held === 'landscape' && hint.landscapeKey && hint.landscapeMessage) return i18n.tr(hint.landscapeKey, hint.landscapeMessage);
        const base = hint.key ? i18n.t(hint.key) : hint.message;
        if (hint.key && base === hint.key) return hint.message;
        const suffix = hint.suffixKey ? i18n.t(hint.suffixKey, ...(hint.suffixArgs ?? [])) : '';
        return suffix && suffix !== hint.suffixKey ? `${base} ${suffix}` : base;
    }

    private _setTutorialCardOpen(open: boolean): void {
        // 第一次排版一定回報（就算是關著）：守城引導卡「從未開」時，BattleUIBridge 才知道可以放行拖兵條與進場 toast（issue 5462）
        if (this._tutorialCardOpen === open && this._tutorialCardReported) return;
        this._tutorialCardOpen = open;
        this._tutorialCardReported = true;
        services().event.emit('first-battle-guide-open', open);
    }

    private async _showOperationGuide(hint: OperationHint | null): Promise<void> {
        this._guideHint = hint;
        if (!hint) { if (this._guideHost) this._guideHost.node.active = false; this._setTutorialCardOpen(false); setNeedDeployHintGuideBottom(null); setBattleGuideCardWaiting(false); return; }
        if (!this._guideHost) {
            const node = new Node('FirstBattleOperationGuide');
            node.layer = this.node.layer;
            node.parent = this.node;
            node.active = false;
            node.addComponent(UITransform).setContentSize(1920, 1080);
            const widget = node.addComponent(Widget);
            widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
            widget.top = widget.bottom = widget.left = widget.right = 0;
            this._guideHost = node.addComponent(UIScreenPreviewHost);
            this._guideMount = this._guideHost.showScreen('battle-operation-guide-screen');
        }
        try { await Promise.all([this._guideMount, this._loadCoachConfig()]); }
        catch (error) { UCUFLogger.error(LogCategory.UI, '首戰操作提示載入失敗', error); services().event.emit('first-battle-guide-open', false); return; }
        if (!this.isValid || !this._guideHost.node?.isValid) { services().event.emit('first-battle-guide-open', false); return; }
        const current = this._guideHint;
        this._guideHost.node.active = !!current;
        if (!current) return;
        this._guideLayoutSig = '';
        this._guideFallbackRect = null;
        if (!this._guideControlsBound) {
            this._guideControlsBound = true;
            this._guideTouch.load();
            const binder = this._guideHost.binder;
            binder?.getNode('guidePrevious')?.on(Button.EventType.CLICK, () => services().event.emit('first-battle-guide-previous', undefined), this);
            binder?.getNode('guideSkip')?.on(Button.EventType.CLICK, () => services().event.emit('first-battle-guide-skip', undefined), this);
            binder?.getNode('guideNext')?.on(Button.EventType.CLICK, () => services().event.emit('first-battle-guide-next', undefined), this);
            binder?.getNode('guideMinimize')?.on(Button.EventType.CLICK, () => { this._guideMinimized = true; this._layoutOperationGuide(); }, this);
            // 按鈕統一換成戰場主題樣式（只換外觀，點擊接線不動）
            styleBattleDialogButton(binder?.getNode('guidePrevious') ?? null, { variant: 'secondary', material: 'porcelain' });
            styleBattleDialogButton(binder?.getNode('guideNext') ?? null, { variant: 'secondary', material: 'porcelain' });
            styleBattleDialogButton(binder?.getNode('guideMinimize') ?? null, { variant: 'secondary', material: 'porcelain' });
            styleBattleDialogButton(binder?.getNode('guideSkip') ?? null, { variant: 'secondary', material: 'porcelain' });
            binder?.getNode('guideResume')?.on(Button.EventType.CLICK, () => { this._guideMinimized = false; this._guideTabOverrideKey = this._guideHint?.key ?? null; this._layoutOperationGuide(); }, this);
            this.schedule(this._guideLayoutTick, 0.25);
            this._unwatchHintTurn = watchBattleHintTurn(() => { if (this.isValid && activeBattlePhoneFrame()) this._layoutOperationGuide(); });
        }
        this._layoutOperationGuide();
    }

    /** 以真正渲染節點邊界避讓HUD；不把整個透明Canvas當障礙物。 */
    private _layoutOperationGuide(): void {
        const host = this._guideHost;
        const current = this._guideHint;
        if (!host?.node.isValid || !current) return;
        const binder = host.binder;
        const root = host.node.getComponent(UITransform);
        if (!root) return;
        const phoneCanvas = activeBattlePhoneFrame() ? canvasNodeOf(this.node) : null;
        if (phoneCanvas) { this._layoutPhoneGuide(phoneCanvas, current); return; }
        this._guideTouch.refresh(host.node);
        const obstacles: CoachRect[] = [];
        const keepClear: CoachRect[] = [];
        let target: Node | null = null;
        const visit = (n: Node, covered = false): void => {
            if (n === host.node || !n.activeInHierarchy) return;
            if (n.name === current.target) target = n;
            let blocks = false;
            const tf = n.getComponent(UITransform);
            if (tf) {
                const b = tf.getBoundingBoxToWorld();
                const a = root.convertToNodeSpaceAR(new Vec3(b.x,b.y,0));
                const z = root.convertToNodeSpaceAR(new Vec3(b.x+b.width,b.y+b.height,0));
                const r = { x: Math.min(a.x,z.x)+root.width*root.anchorX,
                    y: root.height*(1-root.anchorY)-Math.max(a.y,z.y), width: Math.abs(z.x-a.x), height: Math.abs(z.y-a.y) };
                blocks = battleCoachIsObstacle(n.name, r, root.width, root.height, !!n.getComponent(Label));
                if (!covered && blocks) obstacles.push(r);
                if (coachIsKeepClear(n.name, !!n.getComponent(Button), r, root.width, root.height, this._coachConfig)) keepClear.push(r);
            }
            // 已有實體面板邊界時不重複計入其子節點，尤其scroll裁切外的全文Label。
            // 仍遍歷以找到教學框的目標按鈕。
            for (const child of n.children) visit(child, covered || blocks);
        };
        if (this.node.parent) visit(this.node.parent);
        // 部署帶（棋盤部署格）不得被展開卡蓋住，否則拖放落到覆蓋層會部署失敗
        const text = this._guideText(current);
        // 卡高隨文字長度放大（上限為畫面可用高度）；仍放不下時文字 Label 以 SHRINK 收尾
        const coachCfg = fitCoachPlacementToText(this._coachConfig, text, root.width, root.height);
        const deployZone = coachBlockedZoneRects(this._coachConfig, current.key, root.width, root.height);
        keepClear.push(...deployZone);
        const tabbedStep = !!current.key && this._coachConfig.tabHintKeys.includes(current.key) && this._guideTabOverrideKey !== current.key;
        let expanded: CoachRect | null = null;
        if (!this._guideMinimized && !tabbedStep) {
            // 要展開就一定要看得到：理想位置放不下時改用後備位置（不蓋部署格、兵卡與按鈕）
            expanded = battleCoachPlacement(root.width,root.height,[...obstacles,...deployZone],false,coachCfg);
            this._guideFallbackRect = expanded ? null
                : coachFallbackPlacement(root.width,root.height,keepClear,obstacles,coachCfg,this._guideFallbackRect);
            expanded ??= this._guideFallbackRect;
        }
        const compact = !expanded;
        this._setTutorialCardOpen(!compact);
        const rect = expanded || battleCoachPlacement(root.width,root.height,[...obstacles,...deployZone],true,coachCfg);
        // 版面與文字都未變就略過寫入（setActives／setTexts／setContentSize／updateAlignment／setPosition 都會觸發重排）
        const tb = (target as Node | null)?.getComponent(UITransform)?.getBoundingBoxToWorld();
        const targetSig = tb ? `${tb.x},${tb.y},${tb.width},${tb.height}` : '-';
        const sig = [compact, rect ? `${rect.x},${rect.y},${rect.width},${rect.height}` : '-', text, current.key ?? '', root.width, root.height, targetSig].join('|');
        if (sig === this._guideLayoutSig) return;
        this._guideLayoutSig = sig;
        binder?.setActives({ guideCard: !!rect && !compact, guideResume: !!rect && compact });
        binder?.setTexts({ guideText: text });
        // 文字超出卡面時縮字收在框內（原樣式 RESIZE_HEIGHT 會長出卡外）
        const bodyLabel = binder?.getNode('guideText')?.getComponent(Label);
        if (bodyLabel) bodyLabel.overflow = Label.Overflow.SHRINK;
        const panel = binder?.getNode(compact ? 'guideResume' : 'guideCard');
        if (panel && rect) {
            const widget = panel.getComponent(Widget);
            if (widget) widget.enabled = false;
            panel.getComponent(UITransform)?.setContentSize(rect.width,rect.height);
            // 先排子節點：引擎的 Widget.updateAlignment 會連父節點的（已停用）版面 widget 一起套回，
            // 把位置拉回版面預設的上方置中；所以最後才設定浮窗位置。
            // 文字框固定在按鈕列上方，放不下就縮字；原樣式的 RESIZE_HEIGHT 會讓首行超出卡片頂端（PROG-2-11115）
            const guideLabel = binder?.getNode('guideText')?.getComponent(Label);
            if (guideLabel) guideLabel.overflow = Label.Overflow.SHRINK;
            for (const child of panel.children) child.getComponent(Widget)?.updateAlignment();
            panel.setPosition(rect.x+rect.width/2-root.width*root.anchorX,
                root.height*(1-root.anchorY)-rect.y-rect.height/2,0);
        }
        placeTutorialTarget(binder, compact ? null : target);
        // 只有「發動」是圓鈕；目標不是圓的步驟沿用方框
        if ((target as Node | null)?.name === ROUND_GUIDE_TARGET) ringTutorialHighlight(binder?.getNode('tutorialHighlight') ?? null);
        else for (const child of binder?.getNode('tutorialHighlight')?.children ?? []) child.active = child.name !== 'HighlightRing';
    }

    /** 手機版教學卡：固定位置、只有「下一則」與「收起」；上一則、跳過、重新展開在選單的「說明」裡 */
    private _layoutPhoneGuide(canvas: Node, current: OperationHint): void {
        const frame = activeBattlePhoneFrame()!;
        const binder = this._guideHost?.binder;
        const card = binder?.getNode('guideCard');
        if (!binder || !card) return;
        const wants = !this._guideMinimized && !isBattlePhoneOverlayOpen();
        setBattleGuideCardWaiting(wants);
        // 提示條還在播就先等它收掉，兩則不同框
        const show = wants && currentBattleHint() === 'card';
        const text = this._guideText(current);
        const target = show && current.target ? findNodeDeep(canvas, current.target) : null;
        this._setTutorialCardOpen(wants);
        const sig = ['phone', frame.key, show, text, target?.activeInHierarchy === true].join('|');
        const changed = sig !== this._guideLayoutSig;
        this._guideLayoutSig = sig;
        if (changed) {
            binder.setActives({ guideCard: show, guideResume: false });
            binder.setTexts({ guideText: text });
        }
        if (!show) setNeedDeployHintGuideBottom(null);
        const visibleTarget = target?.activeInHierarchy && target.worldScale.x > 0 ? target : null;
        if (changed) placeTutorialTarget(binder, visibleTarget);
        // 卡片與按鈕每次巡檢都重放：轉向後畫布補縮放會把停用的版面 Widget 套回去（收起蓋住下一則）
        if (!show) return;
        const { layout, unitsPerPx: u } = frame;
        const plan = phoneTutorialPlan(layout, text.length);
        // 直拿的教學卡在戰場下方，上方提示條不用讓位
        setNeedDeployHintGuideBottom(layout.orientation === 'portrait' ? null : plan.card.y + plan.card.h);
        const cardWidget = card.getComponent(Widget);
        if (cardWidget) cardWidget.enabled = false;
        card.getComponent(UITransform)?.setContentSize(plan.card.w * u, plan.card.h * u);
        moveToPhoneRect(card, frame, plan.card, canvas);
        for (const id of ['guidePrevious', 'guideSkip']) { const n = binder.getNode(id); if (n) n.active = false; }
        const next = binder.getNode('guideNext');
        const fold = binder.getNode('guideMinimize');
        if (next) fitToPhoneRect(next, frame, plan.next, canvas);
        if (fold) fitToPhoneRect(fold, frame, plan.fold, canvas);
        const label = binder.getNode('guideText')?.getComponent(Label);
        if (label) {
            const tf = label.node.getComponent(UITransform)!;
            label.overflow = Label.Overflow.SHRINK;
            label.enableWrapText = true;
            label.fontSize = Math.round(PHONE_TUTORIAL_FONT * u);
            label.lineHeight = Math.round(PHONE_TUTORIAL_LINE * u);
            tf.setContentSize(plan.text.w * u, plan.text.h * u);
            moveToPhoneRect(label.node, frame, plan.text, canvas);
        }
        if (!changed) return;
        if (visibleTarget?.name === ROUND_GUIDE_TARGET) ringTutorialHighlight(binder.getNode('tutorialHighlight') ?? null);
        else for (const child of binder.getNode('tutorialHighlight')?.children ?? []) child.active = child.name !== 'HighlightRing';
    }

    /** 手機選單「說明」：目前有沒有教學提示可看 */
    public hasGuideHint(): boolean { return this._guideHint !== null; }
    /** 手機選單「說明」：把收起的教學卡再打開 */
    public expandGuide(): void { this._guideMinimized = false; this._guideLayoutSig = ''; this._layoutOperationGuide(); }

    onLoad(): void {
        services().initialize(this.node);
        this._ensureSubPanels();
        // [P3-R1c] _wireCallbacks() 已廢棄，由 _subscribeEvents() 中的事件總線取代
        this._subscribeEvents();
        // 註冊全域診斷函式 window.__battleUIDiag()
        registerBattleUIDiag();
    }

    // ── 子面板自動尋找（Code-first 模式，Inspector 未綁定時使用）──────────

    /**
     * 在 Canvas 父節點下尋找或建立子面板。
     * Inspector 模式下 @property 已綁定，此方法只處理空缺的欄位。
     *
     * Unity 對照：GetComponentInChildren / FindObjectOfType（編輯器自動綁定 vs 執行期尋找）
     */
    private _ensureSubPanels(): void {
        const canvas = this.node.parent;
        if (!canvas) {
            throw new Error('[BattleScenePanel] parent Canvas is missing; BattleScene.scene must keep BattleScenePanel under Canvas');
        }

        const resolveHost = (explicitHost: Node | null, name: string): Node => {
            const host = explicitHost ?? canvas.getChildByName(name);
            if (host) {
                return host;
            }
            throw new Error(`[BattleScenePanel] missing Canvas/${name} host; BattleScene.scene must provide static battle UI hosts`);
        };

        if (!this.tigerTallyComposite) {
            const n = resolveHost(this.tigerTallyHost, 'TigerTallyPanel');
            this.tigerTallyHost = n;
            this.tigerTallyComposite = n.getComponent(TigerTallyComposite);
            if (!this.tigerTallyComposite) {
                throw new Error('[BattleScenePanel] Canvas/TigerTallyPanel 缺少 TigerTallyComposite；不允許執行期自動補件');
            }
        }

        if (!this.unitInfoComposite) {
            const n = resolveHost(this.unitInfoHost, 'UnitInfoPanel');
            this.unitInfoHost = n;
            this.unitInfoComposite = n.getComponent(UnitInfoComposite);
            if (!this.unitInfoComposite) {
                throw new Error('[BattleScenePanel] Canvas/UnitInfoPanel 缺少 UnitInfoComposite；不允許執行期自動補件');
            }
        }

        if (!this.tigerTallyDetailComposite) {
            const n = resolveHost(this.tigerTallyDetailHost, 'TigerTallyDetailPanel');
            this.tigerTallyDetailHost = n;
            this.tigerTallyDetailComposite = n.getComponent(TigerTallyDetailComposite);
            if (!this.tigerTallyDetailComposite) {
                throw new Error('[BattleScenePanel] Canvas/TigerTallyDetailPanel 缺少 TigerTallyDetailComposite；不允許執行期自動補件');
            }
        }

        if (!this.actionCommandComposite) {
            const n = resolveHost(this.actionCommandHost, 'ActionCommandPanel');
            this.actionCommandHost = n;
            this.actionCommandComposite = n.getComponent(ActionCommandComposite);
            if (!this.actionCommandComposite) {
                throw new Error('[BattleScenePanel] Canvas/ActionCommandPanel 缺少 ActionCommandComposite；不允許執行期自動補件');
            }
        }

        if (!this.battleLogComposite) {
            const n = resolveHost(this.battleLogHost, 'BattleLogPanel');
            this.battleLogHost = n;
            this.battleLogComposite = n.getComponent(BattleLogComposite);
            if (!this.battleLogComposite) {
                throw new Error('[BattleScenePanel] Canvas/BattleLogPanel 缺少 BattleLogComposite；不允許執行期自動補件');
            }
        }

        if (!this.battleHUDComposite && !this.battleHUD) {
            // [Fix-DoubleHUD-v2] 場景節點名為 'HUD'（非 'BattleHUD'），需同時搜尋兩者
            // 若 ensureHUD() 已在 'HUD' 節點掛載 BattleHUDComposite，直接複用；
            // 不可新建 'BattleHUD' 節點否則會產生第二套 BattleHUDComposite 渲染。
            const n = this.battleHUDHost
                ?? canvas.getChildByName('BattleHUD')
                ?? canvas.getChildByName('HUD');
            if (!n) {
                throw new Error('[BattleScenePanel] missing Canvas/HUD host; BattleScene.scene must provide static HUD host');
            }
            this.battleHUDHost = n;
            const existingHUD = n.getComponent('BattleHUD') as BattleHUD | null;
            if (existingHUD) {
                this.battleHUD = existingHUD;
            } else {
                this.battleHUDComposite = n.getComponent(BattleHUDComposite);
                if (!this.battleHUDComposite) {
                    throw new Error('[BattleScenePanel] Canvas/HUD 缺少 BattleHUDComposite；不允許執行期自動補件');
                }
            }
        }
    }

    /**
     * 由外部（BattleScene）注入已初始化的子面板引用，覆蓋 @property 預設 null。
     * Code-first 模式或測試中可直接呼叫，Inspector 模式忽略此方法。
     *
     * Unity 對照：BattleUIManager.InjectPanels(hud, log, ...)
     */
    public wirePanels(options: {
        battleHUD?: BattleHUD | BattleHUDComposite;
        battleLogPanel?: BattleLogComposite;
    }): void {
        // [F-1] 僅在 Inspector 未綁定時才接受外部注入，防止 Code-first 實例覆蓋 Inspector 實例
        if (!this.battleHUDComposite && !this.battleHUD && options.battleHUD) {
            if (options.battleHUD instanceof BattleHUDComposite) {
                this.battleHUDComposite = options.battleHUD;
            } else {
                this.battleHUD = options.battleHUD;
            }
        }
        if (!this.battleLogComposite && options.battleLogPanel instanceof BattleLogComposite) {
            this.battleLogComposite = options.battleLogPanel;
        }
        // [P3-R1c] 已改用事件總線，無需再呼叫 _wireCallbacks()
    }

    onDestroy(): void {
        this._unwatchHintTurn?.();
        this._unwatchHintTurn = null;
        setBattleGuideCardWaiting(false);
        this.unschedule(this._guideLayoutTick);
        // 換場時 guide 節點可能已隨場景先被銷毀，node 變 null；不檢查會每格丟例外卡死換場（#2107-1）
        const guideNode = this._guideHost?.node;
        if (guideNode?.isValid) guideNode.destroy();
        this._guideHost = null;
        this._unsubs.forEach(fn => fn());
        this._unsubs.length = 0;
    }

    // ── 串接各子面板 ─────────────────────────────────────────

    private _subscribeEvents(): void {
        this._unsubs.push(
            services().event.on('first-battle-guide', hint => { void this._showOperationGuide(hint as OperationHint | null); }),
            // [P3-R1c] 訂閱 UI_EVENTS.CardSelected（由 TigerTallyPanel._onCardClick 發送）
            // 取代舊有的 onCardSelect 函式指標注入，消除 _wireCallbacks 的時序依賴
            services().event.on(UI_EVENTS.CardSelected, (payload: { index: number; data: TallyCardData }) => {
                this._onCardSelected(payload.index, payload.data);
            }),
            services().event.on(EVENT_NAMES.TurnPhaseChanged, this._onTurnPhaseChanged.bind(this)),
        );
    }

    // ── 公開 API（供 BattleScene 調用）────────────────────────

    /**
     * 設置虎符卡片資料（部署時或換將時調用）。
     * Unity 對照：battleUIManager.RefreshHandCards(cards)
     */
    public setCards(cards: TallyCardData[]): void {
        if (this.tigerTallyComposite) {
            this.tigerTallyComposite.setCards(cards);
        }
    }

    /** 各兵種出牌狀態（兵／糧費用章、缺額帶、灰化；doc_spec_1341） */
    public setActiveSetMembers(templateIds: Iterable<string>): void {
        this.tigerTallyComposite?.setActiveSetMembers(templateIds);
    }

    public setDeployStatus(status: Readonly<Record<string, DeployShortfall>>): void {
        this.tigerTallyComposite?.setDeployStatus(status);
    }

    public getTallyHandCards(): ReadonlyArray<{ unitType: string }> {
        return this.tigerTallyComposite?.getCards() ?? [];
    }

    /** 實跑檢查用：第 slot 張卡的費用章與缺額帶 */
    public readDeployChips(slot: number): { troops: string; food: string; band: string[]; grayed: boolean } | null {
        return this.tigerTallyComposite?.readDeployChips(slot) ?? null;
    }

    /** 守城保底券持券兵種（null＝沒券）；符合的卡面顯示「保」小標（PROG-2-10041） */
    public setGuardTicket(unitType: string | null): void {
        this.tigerTallyComposite?.setGuardTicket(unitType);
    }

    /**
     * 部署成功（拖放或點格）後收合兵種詳情小面板，不蓋住敵方血條（812x375）。
     * 只隱藏、重用節點；面板沒開時 hide() 會直接略過。
     */
    public collapseUnitInfoAfterDeploy(): void {
        this.unitInfoComposite?.hide();
    }

    /** 部署剋制提示避讓用（PROG-2-11190）：轉給兵種資訊窗 */
    public getUnitInfoSpan(): { left: number; right: number; top: number } | null {
        return this.unitInfoComposite?.getWorldSpan() ?? null;
    }

    public setUnitInfoBottomLimit(worldY: number | null): void {
        this.unitInfoComposite?.setBottomLimit(worldY);
    }

    /**
     * 追加一行戰鬥日誌。
     * Unity 對照：battleLogPanel.AppendLine(text)
     */
    public appendLog(text: string): void {
        if (this.battleLogComposite) {
            this.battleLogComposite.append(text);
        }
    }

    /**
     * 設定玩家武將的奧義技能列表（ActionCommandPanel 已不再有 setActiveUltimateCount，
     * 改由 setUltimateSkills 驅動顯示槽位數量）。
     */
    public setUltimateSkills(skills: UltimateSkillItem[]): void {
        if (this.actionCommandComposite) {
            this.actionCommandComposite.setUltimateSkills(skills);
        }
    }

    public setTacticSummary(label: string, points?: { current?: number; max?: number; enabled: boolean }, reason?: string | null, shortReason?: string): void {
        if (this.actionCommandComposite) {
            this.actionCommandComposite.setTacticSummary(label, points, reason, shortReason);
        }
    }

    /** 單挑鈕鎖定（PROG-2-1873）：轉給操作區 */
    public setDuelLocked(locked: boolean, lockedText?: string): void {
        this.actionCommandComposite?.setDuelLocked(locked, lockedText);
    }

    /** 結束回合鈕灰化（PROG-2-10557）：轉給操作區 */
    public setEndTurnLocked(locked: boolean): void {
        this.actionCommandComposite?.setEndTurnLocked(locked);
    }

    /** 結束回合前是否要二次確認（PROG-2-10878）：轉給操作區 */
    public setEndTurnNeedsConfirm(fn: () => boolean): void {
        this.actionCommandComposite?.setEndTurnNeedsConfirm(fn);
    }

    /** 結束回合被擋時兵種卡列輕閃（PROG-2-10812）：轉給兵種卡 */
    public flashTroopCards(): void {
        this.tigerTallyComposite?.flashAttention();
    }

    // ── 私有事件處理 ─────────────────────────────────────────

    /**
     * 短按虎符卡：開小型兵種資訊面板；再按同一張就關掉（使用者 2026-11-17 裁決，PROG-2-9390）。
     * 滿版的虎符詳情只在沒有小面板時才當後備。
     */
    private _onCardSelected(_index: number, data: TallyCardData): void {
        if (this.unitInfoComposite) {
            if (this.unitInfoComposite.isShowing(data)) {
                this.unitInfoComposite.hide();
                return;
            }
            void this.unitInfoComposite.show(data);
            return;
        }

        if (this.tigerTallyDetailComposite) {
            void this.tigerTallyDetailComposite.show(data);
        }
    }

    /** 行動指令面板的顯示值＝目前是否玩家部署階段；行動演出還原後由 BattleUIBridge 呼叫重設（issue 5456） */
    public syncActionCommandVisibility(): void {
        const actionCmd = this.actionCommandComposite;
        if (actionCmd && this._playerDeployPhase !== null) actionCmd.node.active = this._playerDeployPhase;
    }

    /**
     * TurnPhaseChanged handler：
     *   - PlayerDeploy 階段：ActionCommand 互動啟用
     *   - 非玩家階段：暫時禁用，避免錯誤輸入
     *
     * Unity 對照：BattleUIManager.OnPhaseChanged(TurnPhase phase)
     */
    private _onTurnPhaseChanged(data: { phase: TurnPhase; faction?: Faction }): void {
        // [Fix-ActionCmd] TurnPhaseChanged payload 是 {turn, phase, playerFood}，不含 faction
        // 原先的 data.faction === Faction.Player 永遠是 undefined === 0 = false
        // → ActionCommandPanel 在每次 TurnPhaseChanged 後都被強制隱藏
        const isPlayerTurn = data.phase === TurnPhase.PlayerDeploy;

        this._playerDeployPhase = isPlayerTurn;
        this.syncActionCommandVisibility();

        // 日誌補充：標示回合切換
        const phaseKey = isPlayerTurn ? 'battle.log.phase_player' : 'battle.log.phase_waiting';
        const phaseFallback = isPlayerTurn ? '【玩家回合】' : '【等待中…】';
        const phaseText = services().i18n.t(phaseKey);
        const phaseLabel = phaseText && phaseText !== phaseKey ? phaseText : phaseFallback;
        this.appendLog(phaseLabel);
    }
}

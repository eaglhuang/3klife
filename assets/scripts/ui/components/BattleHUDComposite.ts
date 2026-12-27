// @spec-source → 見 docs/cross-reference-index.md  (UCUF M12)
/**
 * BattleHUDComposite — 戰鬥 HUD（CompositePanel 版）
 *
 * UCUF M12 — 將 BattleHUD（UIPreviewBuilder）遷移至 CompositePanel 架構。
 *
 * 遷移重點：
 *   - buildScreen(layout, skin, i18n) → mount('battle-hud-screen')
 *   - onReady(binder)                 → _onAfterBuildReady(binder)
 *   - onBuildComplete(rootNode)       → onBuildComplete(rootNode)（保留 SolidBackground HP bar 邏輯）
 *   - 公開 API 完全與原 BattleHUD 相同（向後相容）
 *
 * Unity 對照：GameHUDController，監聽事件更新各個 Binding
 */
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { _decorator, Button, Color, Director, director, Graphics, JsonAsset, Label, Node, resources, Sprite, Tween, tween, UITransform, Vec3, Widget } from 'cc';
import { bringNodeToFront } from '../core/NodeBringToFront';
import { stretchWidgetToParent } from '../core/WidgetStretch';
import { BattleArtController } from '../core/BattleArtController';
import { playTacticFlash, TACTIC_FLASH_NODE } from '../core/TacticFlashOverlay';
import type { TacticFlashTiming, TacticFlashView } from '../../shared/interfaces/IBattleUIComponents';
import { EVENT_NAMES, Faction, GAME_CONFIG, SceneName } from '../../core/config/Constants';
import { buildBattleSkillEffectMessage, buildBattleSkillUsedMessage } from '../../shared/BattleSkillPresentation';
import { services } from '../../core/managers/ServiceLoader';
import { CompositePanel } from '../core/CompositePanel';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { BattleSettingsComposite } from './BattleSettingsComposite';
import { SolidBackground } from './SolidBackground';
import { isVitalityBarGrayed, vitalityBarRatio } from '../../core/systems/VitalityBarView';
import { DEFENSE_FORTRESS_WARN_RATIO, FORTRESS_BAR_ROW, FORTRESS_MAX_HP, defenseFortressBarText, fortressBarRatio } from '../../core/systems/FortressBarView';
import { foodLabelText } from '../../core/systems/FoodLabelText';
import { BattleButtonStyle } from './BattleButtonStyle';
import { nudgeExitX, type ExitNudgeState } from './BattleOperationGate';
import { battleTr } from '../../core/managers/BattleTr';
import { BattleEnemyStrategistChip, type EnemyStrategistInfo } from './BattleEnemyStrategistChip';
import { BATTLE_SUPPORT_ROW_PATH, DEFAULT_BATTLE_SUPPORT_ROW, parseBattleSupportRowConfig, type BattleSupportRowConfig } from '../../core/systems/BattleSupportRow';
import { BATTLE_ENV_CHIP_PATH, DEFAULT_BATTLE_ENV_CHIP, envChipText, envChipTint, parseBattleEnvChipConfig, type BattleEnvChipConfig } from '../../core/systems/BattleEnvChip';
const { ccclass } = _decorator;
/** 精力條（FORM-11）在血條正下方的高度與間距 */
const VITALITY_BAR_HEIGHT = 6;
const VITALITY_BAR_GAP = 4;
const VITALITY_FILL_COLOR = new Color(240, 200, 60, 255);
/** 退出鈕離開設定鈕的水平間距（像素，PROG-2-10878） */
const EXIT_NUDGE_GAP_PX = 28;
/** 我軍陣地血條為藍色（doc_ui_0001 §2.1）；敵軍維持紅色 */
const PLAYER_FORTRESS_FILL_COLOR = new Color(70, 150, 255, 255);
/** 頂列陣地兵力條：我軍藍灰（textSteelDark #7A8899）、敵軍暗紅（primary #B22222），低於資源條的飽和度（backlog 11） */
const FORTRESS_ALLY_FILL_COLOR = new Color(122, 136, 153, 255);
const FORTRESS_ENEMY_FILL_COLOR = new Color(178, 34, 34, 255);
/** 陣地條底色（執行期建立的 PlayerFortressBar／EnemyFortressBar 共用） */
const FORTRESS_TRACK_COLOR = new Color(18, 18, 26, 235);
/** 陣地條金邊（與 HUD 面板同一金色） */
const FORTRESS_FRAME_COLOR = new Color(212, 170, 80, 255);
const VITALITY_TRACK_COLOR = new Color(0, 0, 0, 160);
/** 守城戰我方城寨血條（PROG-2-9430）：占用我方陣地條的位置（FORTRESS_BAR_ROW），守城時隱藏我方陣地條 */
const DEFENSE_BAR_NODE = 'DefenseFortressBar';
const DEFENSE_BAR_WIDTH = FORTRESS_BAR_ROW.barWidth;
const DEFENSE_BAR_HEIGHT = 26;
const DEFENSE_BAR_TOP = FORTRESS_BAR_ROW.top;
/** 我方陣地條的水平中心（與 _ensureFortressBars 同算法） */
const DEFENSE_BAR_CENTER_X = -(FORTRESS_BAR_ROW.barWidth + FORTRESS_BAR_ROW.gap) / 2;
const DEFENSE_BAR_TRACK_COLOR = new Color(10, 14, 28, 200);
const DEFENSE_BAR_WARN_COLOR = new Color(225, 70, 55, 255);
/** 頂列「季節・天氣」標籤的節點名（版面與色票在 data/battle-env-chip.json） */
const ENV_CHIP_NODE = 'BattleEnvChip';
/** 體力歸零時底板變灰，表示已無法發動大招 */
const VITALITY_TRACK_GRAYED_COLOR = new Color(90, 90, 90, 200);

export interface BattlePhoneSummary {
    turn: string;
    env: string;
    stage: string;
    /** 「撐過 N 回合也算守住」；沒有這條件時空字串 */
    hold: string;
    player: { hp: number; max: number; general: string };
    enemy: { hp: number; max: number; general: string };
}

@ccclass('BattleHUDComposite')
export class BattleHUDComposite extends CompositePanel {

    // ── 私有狀態 ─────────────────────────────────────────────
    private _isMounted = false;
    private _settings: BattleSettingsComposite | null = null;
    private _chargeLabel: Label | null = null;
    /** 退出鈕位移的基準記錄（節點 + 基準 X），供 nudgeExitX 冪等計算（PROG-2-10878） */
    private _exitNudge: { node: Node; state: ExitNudgeState } | null = null;
    private _spFill: Node | null = null;
    private _spReadyLabel: Label | null = null;
    private _buildCompleted = false;
    private _rootNode: Node | null = null;
    private _defenseBarVisible = false;
    private _defenseBarMaxHp = FORTRESS_MAX_HP;
    private _defenseBarNode: Node | null = null;
    private _defenseBarFill: Node | null = null;
    private _defenseBarLabel: Label | null = null;
    private _envWeather: string | null = null;
    /** 點天氣小標時的回呼（由戰場橋接層設定，顯示該天氣的效果說明）；未設定則不反應 */
    public onEnvChipTap: ((weather: string | null) => void) | null = null;
    private _envSeason = 0;
    private _envChipCfg: BattleEnvChipConfig = DEFAULT_BATTLE_ENV_CHIP;
    private _envChipNode: Node | null = null;
    private _envChipLabel: Label | null = null;
    private _envChipGfx: Graphics | null = null;
    private _envChipConfigRequested = false;
    private _enemyStrategist: EnemyStrategistInfo | null = null;
    private _holdTurns: number | null = null;
    private _holdOnly = false;
    private _holdChip: Node | null = null;
    private _enemyChip: BattleEnemyStrategistChip | null = null;
    private _supportRowCfg: BattleSupportRowConfig = DEFAULT_BATTLE_SUPPORT_ROW;
    private _supportRowCfgRequested = false;
    private _playerGeneralMaxHp = 1;
    private _enemyGeneralMaxHp  = 1;
    private readonly _unsubs: Array<() => void> = [];
    private readonly _readyWaiters: Array<(ready: boolean) => void> = [];
    /** 暫存 refresh() 在 mount 完成前的呼叫參數，mount 後自動重播 */
    private _pendingRefreshArgs: [number, number, number, number, number, number, number] | null = null;
    private _playerTallySetLabel: Label  | null = null;
    private _pendingPlayerName: string | null = null;
    private _pendingEnemyName: string | null = null;
    private _pendingStageTitle: string | null = null;
    private readonly _battleArt = new BattleArtController();
    private _pendingSceneGambitBadgeText: string | null = null;
    private _persistentStatusMsg: string | null = null;

    // ── 節點引用（由 _onAfterBuildReady / onBuildComplete 填入）──
    private _turnLabel:           Label  | null = null;
    private _stageTitleLabel:     Label  | null = null;
    private _stageSubtitleLabel:  Label  | null = null;
    private _foodLabel:           Label  | null = null;
    private _statusLabel:         Label  | null = null;
    private _sceneGambitBadgeDock: Node   | null = null;
    private _sceneGambitBadgeLabel: Label | null = null;
    private _playerNameLabel:     Label  | null = null;
    /** 底部指令列的主將名（battle-hud-screen 的 div_124），與頂部陣列第一格同步 */
    private _playerCommandNameLabel: Label | null = null;
    private _enemyNameLabel:      Label  | null = null;
    private _playerFortressLabel: Label  | null = null;
    private _enemyFortressLabel:  Label  | null = null;
    // HP bar：以 SolidBackground 子節點 + 直接設 contentSize.width 取代 ProgressBar
    private _playerFortressFill:  Node   | null = null;
    private _playerFortressBarLabel: Label | null = null;
    private _enemyFortressBarLabel: Label | null = null;
    private _enemyFortressFill:   Node   | null = null;
    private _enemyPortraitNode:   Node   | null = null;
    private _playerFortressTotalW = 691;
    private _enemyFortressTotalW  = 691;
    // 頂部長條顯示城寨（陣地）血量，頭像旁標籤顯示主將血量（doc_ui_0001 §2.1，PROG-2-1889）
    private _playerFortressHp = FORTRESS_MAX_HP;
    private _enemyFortressHp  = FORTRESS_MAX_HP;
    // 體力條（FORM-11）：玩家血條下方的細條，執行期建立；值先存起來，建好後再套用
    private _playerVitalityTrack: Node | null = null;
    private _playerVitalityFill:  Node | null = null;
    private _playerVitality = 0;
    private _playerMaxVitality = 0;

    // ── 生命週期 ─────────────────────────────────────────────

    private _mounting: Promise<void> | null = null;
    private _sceneLeaving = false;

    private _isActiveBattleScene(): boolean {
        const scene = director.getScene();
        return !this._sceneLeaving && !!scene && scene.name === SceneName.Battle && this.node.scene === scene;
    }

    private _hideForSceneLeave(): void {
        this._sceneLeaving = true;
        if (this._defenseBarNode?.isValid) Tween.stopAllByTarget(this._defenseBarNode);
        this.node.active = false;
    }

    async onLoad(): Promise<void> {
        director.on(Director.EVENT_BEFORE_SCENE_LAUNCH, this._hideForSceneLeave, this);
        if (!this._isActiveBattleScene()) { this.node.active = false; return; }
        // 場景裡的 HUD 宿主是固定 1920x1080 又沒有 Widget：Canvas 在 4:3／手機橫式變高或變寬時，
        // HUD 會原尺寸置中，頂列下移、左右欄縮進、與用畫面頂緣定位的軍勢條錯開。這裡拉滿 Canvas，
        // 版面全交給錨點與相對比例（日後改直式只要換版型資料）。
        stretchWidgetToParent(this.node.getComponent(Widget) ?? this.node.addComponent(Widget));
        services().initialize(this.node);
        // 建構前就接收 SP，避免掛載期間漏掉已知上限（各將可能為 80 或 100）。
        this._subscribeEvents();
        await this.show();
    }

    /**
     * 初次呼叫時掛載畫面，後續呼叫為 no-op。
     * 掛載完成後自動重播暫存的 refresh / setName / setGeneralId。
     */
    public async show(): Promise<void> {
        if (!this._isActiveBattleScene()) { this.node.active = false; return; }
        // 非同步建構期間不可曝光預設標題；多個呼叫共用同一次掛載。
        this.node.active = false;
        if (!this._isMounted) {
            if (!this._mounting) this._mounting = this.mount('battle-hud-screen').then(() => { this._isMounted = true; });
            try { await this._mounting; } finally { this._mounting = null; }
        }
        // 切場景時尚未完成的資源請求不能把舊 HUD 再打開。
        if (!this._isActiveBattleScene()) return;
        this._subscribeEvents();
        this._replayPendingCalls();
        this.node.active = true;
    }

    protected onDestroy(): void {
        this._hideForSceneLeave();
        director.off(Director.EVENT_BEFORE_SCENE_LAUNCH, this._hideForSceneLeave, this);
        this.unmount();
        this._isMounted = false;
        this._unsubs.forEach(fn => fn());
    }

    // ── CompositePanel 鉤子 ───────────────────────────────────

    /**
     * buildScreen 完成後，綁定 Label 節點與頭像互動。
     * Unity 對照：MonoBehaviour.Start()
     */
    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        binder.getButton('btnHudUltimate')?.node.on(Button.EventType.CLICK, () => { services().event.emit('hud-ultimate-requested', undefined); }, this);
        // HTML 匯入的「退」原本只是裝飾，沒有任何 Button 或事件；改掛統一按鈕外觀（danger＝次要鈕＋偏紅邊，與功能鈕分開）。
        for (const id of ['BattleHudScreen_div_12', 'BattleHudScreen_div_142']) {
            const node = binder.getNode(id);
            if (!node) continue;
            if (!node.getComponent(Button)) node.addComponent(Button);
            node.on(Button.EventType.CLICK, () => { void this._showSettings(); }, this);
        }
        this._spLabel = binder.getLabel('BattleHudScreen_div_127'); // 版型已隱藏（B1 刪除 SP 文字面板），仍維持同源數值
        const exitNode = binder.getNode('BattleHudScreen_div_12');
        if (exitNode) {
            const own = exitNode.getComponent(Label);
            if (own) own.string = '';
            // 退出鈕改低飽和的次要色（不再用偏紅邊的 danger），降低與設定鈕誤觸的刺激感（PROG-2-10878）
            BattleButtonStyle.attach(exitNode, {
                variant: 'secondary', icon: 'exit', iconLayout: 'top', captionKey: 'battle.hud.fn.exit', fontSize: 22, bold: true, insetX: 4, insetY: 6,
            });
            // 設定與退出拉開間距：沿同一父節點的水平方向，退出往遠離設定的那一側推開（PROG-2-10878）。
            // 以第一次記錄的基準 X 計算（nudgeExitX 冪等），重入 _onAfterBuildReady 不會累加位移。
            const settingsNode = binder.getNode('BattleHudScreen_div_142');
            if (settingsNode && settingsNode.parent === exitNode.parent) {
                const prev = this._exitNudge?.node === exitNode ? this._exitNudge.state : null;
                const nudged = nudgeExitX(prev, exitNode.position.x, settingsNode.position.x, EXIT_NUDGE_GAP_PX);
                this._exitNudge = { node: exitNode, state: nudged.state };
                exitNode.setPosition(nudged.x, exitNode.position.y, exitNode.position.z);
            }
        }
        this._chargeLabel = binder.getLabel('BattleHudScreen_div_121');
        this._spReadyLabel = binder.getLabel('BattleHudScreen_div_129');
        this._spFill = binder.getNode('BattleHudScreen_div_126')?.getChildByName('skinLayer_BattleHudScreen_div_128_BattleHudScreen_i_9') ?? null;
        for (const label of [this._spLabel, this._spReadyLabel]) {
            label?.node.getComponent(UITransform)?.setContentSize(320, 32);
        }
        // 百分比寬度在builder只求值一次，Canvas變寬窄後也要重算標題區。
        const topBar = binder.getNode('BattleHudScreen_div_1');
        const resizeTitle = (): void => {
            const width = topBar?.getComponent(UITransform)?.width;
            if (!width) return;
            binder.getNode('BattleHudScreen_div_6')?.getComponent(UITransform)?.setContentSize(width * 0.35, 53);
            binder.getNode('BattleHudScreen_div_7')?.getComponent(UITransform)?.setContentSize(width * 0.35, 40);
        };
        topBar?.on(Node.EventType.SIZE_CHANGED, resizeTitle, this);
        resizeTitle();
        this._renderSp(this._spState.sp, this._spState.maxSp);
        this._turnLabel           = binder.getLabel('TurnLabel');
        this._stageTitleLabel     = binder.getLabel('StageTitleLabel');
        this._stageSubtitleLabel  = binder.getLabel('StageSubtitleLabel');
        this._foodLabel           = binder.getLabel('FoodLabel');
        this._statusLabel         = binder.getLabel('StatusLabel');
        this._sceneGambitBadgeDock = binder.getNode('SceneGambitBadgeDock');
        this._sceneGambitBadgeLabel = binder.getLabel('SceneGambitBadgeLabel');
        this._playerNameLabel     = binder.getLabel('PlayerNameLabel');
        this._playerCommandNameLabel = binder.getLabel('PlayerCommandNameLabel');
        this._playerTallySetLabel = binder.getLabel('PlayerTallySetLabel');
        this._enemyNameLabel      = binder.getLabel('EnemyNameLabel');
        this._playerFortressLabel = binder.getLabel('PlayerFortressLabel');
        this._enemyFortressLabel  = binder.getLabel('EnemyFortressLabel');
        this._battleArt.bindPortrait('player', binder.getNode('PlayerPortrait'));
        this._enemyPortraitNode = binder.getNode('EnemyPortrait');
        this._battleArt.bindPortrait('enemy', this._enemyPortraitNode);
    }

    /**
     * 節點樹建構完成後，建立 SolidBackground HP bar 填充子節點。
     * HP bar 使用非標準 Widget，不在 binder 系統內，需在此處處理。
     *
     * Unity 對照：Awake() — 取得物件引用並初始化非標準元件。
     */
    protected override onBuildComplete(rootNode: Node): void {
        this._ensureFortressBars(rootNode);
        this._playerFortressFill = this._ensureBarFill(rootNode, 'PlayerFortressBar', FORTRESS_ALLY_FILL_COLOR);
        this._enemyFortressFill  = this._ensureBarFill(rootNode, 'EnemyFortressBar',  FORTRESS_ENEMY_FILL_COLOR);

        const playerBarTf = rootNode.getChildByPath('PlayerFortressBar')?.getComponent(UITransform);
        const enemyBarTf  = rootNode.getChildByPath('EnemyFortressBar')?.getComponent(UITransform);
        if (playerBarTf) this._playerFortressTotalW = playerBarTf.contentSize.width;
        if (enemyBarTf)  this._enemyFortressTotalW  = enemyBarTf.contentSize.width;
        this._renderFortress(Faction.Player);
        this._renderFortress(Faction.Enemy);

        this._ensureVitalityBar(rootNode);
        this._renderPlayerVitality();

        this._rootNode = rootNode;
        this._renderDefenseFortressBar(false);

        this._buildCompleted = true;
        this._flushReadyWaiters(true);
    }

    // ── 公開 API（與原 BattleHUD 完全相同）──────────────────

    /**
     * 更新玩家精力條（FORM-11）。精力歸零時底板變灰；畫面未建好前只暫存數值。
     * Unity 對照：Slider.value 的 setter，值變時直接更新 fillAmount 與顏色。
     */
    public setPlayerVitality(vitality: number, maxVitality: number): void {
        this._playerVitality = vitality;
        this._playerMaxVitality = maxVitality;
        this._renderPlayerVitality();
    }

    /**
     * 刷新 HUD 所有數據欄位。
     * 若 mount 尚未完成，呼叫會被暫存，待 mount 後自動重播。
     */
    public refresh(
        turn:       number,
        food:       number,
        maxFood:    number,
        playerHp:   number,
        playerMaxHp: number,
        enemyHp:    number,
        enemyMaxHp: number,
    ): void {
        if (!this._buildCompleted) {
            this._pendingRefreshArgs = [turn, food, maxFood, playerHp, playerMaxHp, enemyHp, enemyMaxHp];
            return;
        }
        this._playerGeneralMaxHp = playerMaxHp;
        this._enemyGeneralMaxHp  = enemyMaxHp;
        // refresh 只在開場與重新開始時呼叫，此時城寨血量一律回滿（與 BattleState 重設同步）
        this.setFortressHp(Faction.Player, this._playerFortressMax());
        this.setFortressHp(Faction.Enemy,  FORTRESS_MAX_HP);
        this._setTurn(turn);
        this._setFood(food, maxFood);
        this._setGeneralHealth(Faction.Player, playerHp);
        this._setGeneralHealth(Faction.Enemy,  enemyHp);
    }

    public setFood(food: number, maxFood: number): void {
        this._setFood(food, maxFood);
    }

    /** 更新頂部城寨血條；畫面未建好前只暫存數值（PROG-2-1889） */
    public setFortressHp(faction: Faction, hp: number): void {
        const dropped = faction === Faction.Player && hp < this._playerFortressHp;
        if (faction === Faction.Player) this._playerFortressHp = hp;
        else                            this._enemyFortressHp  = hp;
        this._renderFortress(faction);
        if (faction === Faction.Player) this._renderDefenseFortressBar(dropped);
    }

    /**
     * 守城戰顯示我方城寨血條（PROG-2-9430）。新版 HUD 版面沒有城寨血條節點，執行期在頂欄正下方建立；
     * 一般關卡不顯示。畫面未建好前只記旗標，建好後補畫。
     * Unity 對照：依關卡模式 SetActive 一條 Slider。
     */
    public setDefenseFortressBarVisible(visible: boolean, maxHp?: number): void {
        this._defenseBarVisible = visible;
        // 守城城寨上限讀 data/defense-battle（PROG-2-9431）；沒給用預設 500
        this._defenseBarMaxHp = maxHp !== undefined && Number.isFinite(maxHp) && maxHp > 0 ? maxHp : FORTRESS_MAX_HP;
        this._renderDefenseFortressBar(false);
    }

    public setPlayerName(name: string): void {
        if (!this._buildCompleted) { this._pendingPlayerName = name; return; }
        if (this._playerNameLabel) this._playerNameLabel.string = name;
        if (this._playerCommandNameLabel) this._playerCommandNameLabel.string = name;
    }

    /** 玩家在場的 Set 顯示文字（PROG-2-0580）；沒有 Set 時清空，只是提示、不是持續狀態列 */
    public setPlayerTallySetLabels(labels: string[]): void {
        if (this._playerTallySetLabel) this._playerTallySetLabel.string = labels.join('  ');
    }

    /** 關卡標題（PROG-2-2133）；關卡資料沒有英文名，副標清空，不留示意稿假字 */
    public setStageTitle(title: string): void {
        if (!this._buildCompleted) { this._pendingStageTitle = title; return; }
        if (this._stageTitleLabel) this._stageTitleLabel.string = title;
        if (this._stageSubtitleLabel) this._stageSubtitleLabel.string = '';
    }

    public setEnemyName(name: string): void {
        if (!this._buildCompleted) { this._pendingEnemyName = name; return; }
        if (this._enemyNameLabel) this._enemyNameLabel.string = name;
    }

    /** SSR／UR 戰法的半身英靈閃現（PROG-2-1861）：用施放方主將立繪；掛在 HUD 的父節點最上層，避免被卡欄蓋住；連續施放時新的取代舊的 */
    public async playTacticFlash(view: TacticFlashView, timing: TacticFlashTiming): Promise<void> {
        const generalId = this._battleArt.getGeneralId(view.side);
        const portrait = generalId ? await this._battleArt.loadTacticFlash(generalId) : null;
        if (!this.node?.isValid) return;
        const host = this.node.parent?.isValid ? this.node.parent : this.node;
        host.getChildByName(TACTIC_FLASH_NODE)?.destroy();
        await playTacticFlash(host, portrait, view, timing);
    }

    public setPlayerGeneralId(generalId: string): void {
        this._battleArt.setGeneralId('player', generalId);
        if (this._buildCompleted) this._battleArt.refresh('player');
    }

    public setEnemyGeneralId(generalId: string): void {
        this._battleArt.setGeneralId('enemy', generalId);
        if (this._buildCompleted) this._battleArt.refresh('enemy');
    }

    public showPersistentStatus(msg: string): void {
        const nextMsg = msg.trim();
        this._persistentStatusMsg = nextMsg.length > 0 ? nextMsg : null;

        if (this._persistentStatusMsg) {
            this._showStatus(this._persistentStatusMsg);
            return;
        }

        this._clearStatus();
    }

    public clearPersistentStatus(): void {
        this._persistentStatusMsg = null;
        this._clearStatus();
    }

    /** SP bar 目前未使用，保留介面相容性 */
    public get playerSpBarNode(): Node | null { return null; }
    public get enemySpBarNode():  Node | null { return null; }
    public get enemyPortraitNode(): Node | null { return this._enemyPortraitNode; }

    /**
     * 等待 HUD 建構完成的 Promise。
     * @param timeoutMs  超時毫秒（預設 5000ms）
     */
    public waitUntilReady(timeoutMs = 5000): Promise<boolean> {
        if (this._buildCompleted) return Promise.resolve(true);
        return new Promise<boolean>((finish) => {
            this._readyWaiters.push(finish);
            this.scheduleOnce(() => finish(this._buildCompleted), Math.max(0, timeoutMs) / 1000);
        });
    }

    private async _showSettings(): Promise<void> {
        services().event.emit(EVENT_NAMES.ShowSettingsRequested);
        const host = this.node.parent ?? this.node;
        const node = host.getChildByName('BattleSettings') ?? new Node('BattleSettings');
        node.layer = this.node.layer;
        if (!node.parent) host.addChild(node);
        const hostSize = host.getComponent(UITransform)?.contentSize;
        (node.getComponent(UITransform) ?? node.addComponent(UITransform)).setContentSize(
            hostSize ? hostSize.width : 1920,
            hostSize ? hostSize.height : 1080,
        );
        stretchWidgetToParent(node.getComponent(Widget) ?? node.addComponent(Widget));
        bringNodeToFront(node);
        this._settings = node.getComponent(BattleSettingsComposite) ?? node.addComponent(BattleSettingsComposite);
        try {
            await this._settings.show();
            bringNodeToFront(node);
        } catch {
            services().event.emit(EVENT_NAMES.ShowToast, { text: services().i18n.t('battle.hud.settings_load_failed') });
        }
    }

    private _spState = { sp: 0, maxSp: 0 };
    private _spLabel: Label | null = null;

    private _renderSp(sp: number, maxSp: number): void {
        this._spState = { sp, maxSp };
        // 真實主將尚未就緒時不假造上限，也不曝光無意義的 0/0。
        const i18n = services().i18n;
        if (maxSp <= 0) {
            if (this._spLabel) this._spLabel.string = i18n.t('battle.hud.sp_preparing');
            if (this._chargeLabel) this._chargeLabel.string = i18n.t('battle.hud.ult_value_preparing');
            if (this._spReadyLabel) this._spReadyLabel.string = i18n.t('battle.hud.ult_preparing');
            this._spFill?.setScale(0, 1, 1);
            return;
        }
        if (this._spLabel) this._spLabel.string = `SP ${sp}/${maxSp}`;
        if (this._chargeLabel) this._chargeLabel.string = i18n.t('battle.hud.ult_cost', String(maxSp), String(sp), String(maxSp));
        if (this._spReadyLabel) this._spReadyLabel.string = i18n.t(maxSp > 0 && sp >= maxSp ? 'battle.hud.ult_castable' : 'battle.hud.ult_charging');
        this._spFill?.setScale(maxSp > 0 ? Math.min(1, sp / maxSp) : 0, 1, 1);
    }

    // ── 私有工具 ─────────────────────────────────────────────

    private _flushReadyWaiters(ready: boolean): void {
        for (const fn of this._readyWaiters) fn(ready);
        this._readyWaiters.length = 0;
    }

    /**
     * 確保 HP bar 容器下存在 SolidBackground 填充子節點。
     * 若已存在則直接回傳；若不存在則建立。
     */
    /**
     * 在玩家血條正下方建立精力條（底板 + 填充），沿用血條的 SolidBackground 做法。
     * 布局 JSON 沒有這個節點，所以執行期建立；位置以血條中心為錨點推算。
     */
    private _ensureFortressBars(root: Node): void {
        const L = FORTRESS_BAR_ROW;
        const offset = L.gap / 2 + L.barWidth / 2;
        const place = (node: Node, side: 'left' | 'right', grow: number): void => {
            const widget = node.addComponent(Widget);
            widget.isAlignTop = true;
            widget.top = L.top - grow;
            widget.isAlignHorizontalCenter = true;
            widget.horizontalCenter = side === 'left' ? -offset : offset;
            widget.updateAlignment();
        };
        const stripe = (parent: Node, name: string, edge: 'top' | 'bottom', h: number, color: Color): void => {
            const n = new Node(name);
            n.layer = root.layer;
            parent.addChild(n);
            n.addComponent(UITransform).setContentSize(L.barWidth, h);
            n.addComponent(SolidBackground).color = color;
            const w = n.addComponent(Widget);
            w.isAlignLeft = true; w.left = 0; w.isAlignRight = true; w.right = 0;
            if (edge === 'top') { w.isAlignTop = true; w.top = 0; } else { w.isAlignBottom = true; w.bottom = 0; }
            w.updateAlignment();
        };
        const build = (name: string, side: 'left' | 'right', fillColor: Color): Label | null => {
            if (root.getChildByPath(name)) return null;
            // 金邊：先加的兄弟節點畫在下面，比條每邊大 2px
            const frame = new Node(`${name}Frame`);
            frame.layer = root.layer;
            root.addChild(frame);
            frame.addComponent(UITransform).setContentSize(L.barWidth + 4, L.barHeight + 4);
            frame.addComponent(SolidBackground).color = FORTRESS_FRAME_COLOR;
            place(frame, side, 2);

            const node = new Node(name);
            node.layer = root.layer;
            root.addChild(node);
            node.addComponent(UITransform).setContentSize(L.barWidth, L.barHeight);
            node.addComponent(SolidBackground).color = FORTRESS_TRACK_COLOR;
            place(node, side, 0);

            // 填充：直接在此建好（_ensureBarFill 會沿用）；頂部亮帶＋底部暗帶做出漸層感
            const fill = new Node('Fill');
            fill.layer = root.layer;
            node.addChild(fill);
            const ftf = fill.addComponent(UITransform);
            ftf.setContentSize(L.barWidth, L.barHeight);
            ftf.setAnchorPoint(0, 0.5);
            fill.addComponent(SolidBackground).color = fillColor;
            fill.setPosition(-L.barWidth / 2, 0, 0);
            stripe(fill, 'Gloss', 'top', Math.round(L.barHeight * 0.3), new Color(255, 255, 255, 90));
            stripe(fill, 'Shade', 'bottom', Math.round(L.barHeight * 0.2), new Color(0, 0, 0, 90));

            const text = new Node('Label');
            text.layer = root.layer;
            node.addChild(text);
            text.addComponent(UITransform).setContentSize(L.barWidth - 16, L.barHeight);
            const label = text.addComponent(Label);
            label.fontSize = 14;
            label.lineHeight = L.barHeight;
            label.isBold = true;
            // 固定寬度資源條：文字（ui.battle.fortress.* + 數值）超寬時縮字，不溢出條外
            label.overflow = Label.Overflow.SHRINK;
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            label.verticalAlign = Label.VerticalAlign.CENTER;
            label.enableOutline = true;
            label.outlineColor = new Color(10, 10, 20, 255);
            label.outlineWidth = 2;
            return label;
        };
        this._playerFortressBarLabel = build('PlayerFortressBar', 'left', FORTRESS_ALLY_FILL_COLOR);
        this._enemyFortressBarLabel = build('EnemyFortressBar', 'right', FORTRESS_ENEMY_FILL_COLOR);
    }

    private _ensureVitalityBar(root: Node): void {
        const hpBar = root.getChildByPath('PlayerFortressBar');
        if (!hpBar) return;

        if (!root.getChildByPath('PlayerVitalityBar')) {
            const hpTf = hpBar.getComponent(UITransform);
            const hpHeight = hpTf?.contentSize.height ?? 20;
            const trackNode = new Node('PlayerVitalityBar');
            trackNode.layer = hpBar.layer;
            root.addChild(trackNode);
            const trackTf = trackNode.addComponent(UITransform);
            trackTf.setContentSize(hpTf?.contentSize.width ?? 691, VITALITY_BAR_HEIGHT);
            const trackY = hpBar.position.y - hpHeight / 2 - VITALITY_BAR_GAP - VITALITY_BAR_HEIGHT / 2;
            trackNode.setPosition(hpBar.position.x, trackY, hpBar.position.z);
            trackNode.addComponent(SolidBackground).color = VITALITY_TRACK_COLOR;
        }

        this._playerVitalityTrack = root.getChildByPath('PlayerVitalityBar');
        this._playerVitalityFill = this._ensureBarFill(root, 'PlayerVitalityBar', VITALITY_FILL_COLOR);
    }

    private _renderPlayerVitality(): void {
        if (!this._playerVitalityFill) return;
        const ratio = vitalityBarRatio(this._playerVitality, this._playerMaxVitality);
        this._setBarFillRatio(this._playerVitalityFill, this._playerFortressTotalW, ratio);

        const grayed = isVitalityBarGrayed(this._playerVitality);
        const trackBg = this._playerVitalityTrack?.getComponent(SolidBackground);
        if (trackBg) trackBg.color = grayed ? VITALITY_TRACK_GRAYED_COLOR : VITALITY_TRACK_COLOR;
    }

    private _ensureBarFill(root: Node, barPath: string, color: Color): Node | null {
        const barNode = root.getChildByPath(barPath);
        if (!barNode) return null;

        const tf = barNode.getComponent(UITransform);
        const totalW = tf?.contentSize.width ?? 691;
        const totalH = tf?.contentSize.height ?? 20;

        let fillNode = barNode.getChildByPath('Fill');
        if (!fillNode) {
            fillNode = new Node('Fill');
            // 未設 layer 會落在 DEFAULT 層，UI 相機不畫，填色整條消失（PROG-2-10436）
            fillNode.layer = barNode.layer;
            barNode.addChild(fillNode);
            // UITransform 必須先加：先加 SolidBackground 時 Fill 會沒有尺寸元件，條整條不畫（PROG-2-10436）
            const fillTf = fillNode.addComponent(UITransform);
            fillTf.setContentSize(totalW, totalH);
            fillTf.setAnchorPoint(0, 0.5);
            const bg = fillNode.addComponent(SolidBackground);
            bg.color = color;

            const _anchorPoint = fillNode.getComponent(UITransform) ?? fillTf;
            const pos = fillNode.position.clone();
            fillNode.setPosition(-(totalW / 2), pos.y, pos.z);
        }
        return fillNode;
    }

    /**
     * 訂閱戰鬥相關事件。
     * 呼叫前確保 services().event 已初始化。
     */
    private _subscribeEvents(): void {
        if (this._unsubs.length > 0) return; // 防止重複訂閱
        const ev = services().event;
        this._unsubs.push(
            ev.on(EVENT_NAMES.GeneralSpChanged, (d: { faction: Faction; sp: number; maxSp: number }) => {
                if (d.faction === Faction.Player) this._renderSp(d.sp, d.maxSp);
            }),
            ev.on(EVENT_NAMES.TurnPhaseChanged,  (d) => this._onTurnPhaseChanged(d as { turn: number; food: number; maxFood: number })),
            ev.on(EVENT_NAMES.GeneralDamagedVisualCommitted, (d) => this._onGeneralDamaged(d as { faction: Faction; hp: number; maxHp: number })),
            ev.on(EVENT_NAMES.GeneralSkillUsed,  (d) => this._onGeneralSkillUsed(d as { faction: Faction; skillId?: string; skillName?: string; sourceType?: any })),
            ev.on(EVENT_NAMES.GeneralSkillEffect,(d) => this._onSkillEffect(d as { faction: Faction; skillId: string })),
            ev.on(EVENT_NAMES.FortressDamaged,   (d) => this._onFortressDamaged(d as { faction: Faction; hp: number })),
            ev.on(EVENT_NAMES.WeatherChanged, (d) => this.setBattleEnvironment((d as { current: string }).current, this._envSeason)),
            // 語系字串晚到或切換語系時重繪 SP 文字；隨 _unsubs 在 onDestroy 取消（PROG-2-10124）
            services().i18n.onLocaleChanged(() => { this._renderSp(this._spState.sp, this._spState.maxSp); this._renderEnvChip(); this._renderHoldChip(); }),
        );
    }

    private _replayPendingCalls(): void {
        if (this._pendingRefreshArgs) {
            this.refresh(...this._pendingRefreshArgs);
            this._pendingRefreshArgs = null;
        }
        if (this._pendingPlayerName !== null) {
            this.setPlayerName(this._pendingPlayerName);
            this._pendingPlayerName = null;
        }
        if (this._pendingStageTitle !== null) {
            this.setStageTitle(this._pendingStageTitle);
            this._pendingStageTitle = null;
        }
        if (this._pendingEnemyName !== null) {
            this.setEnemyName(this._pendingEnemyName);
            this._pendingEnemyName = null;
        }
        if (this._battleArt.getGeneralId('player') !== null) {
            this._battleArt.refresh('player');
        }
        if (this._battleArt.getGeneralId('enemy') !== null) {
            this._battleArt.refresh('enemy');
        }
        if (this._pendingSceneGambitBadgeText !== null) {
            this.showSceneGambitBadge(this._pendingSceneGambitBadgeText);
            this._pendingSceneGambitBadgeText = null;
        }
        this._renderSp(this._spState.sp, this._spState.maxSp);
        this._renderEnvChip();
        this._renderEnemyStrategist();
        this._renderHoldChip();
    }

    public showSceneGambitBadge(text: string): void {
        const nextText = text.trim();
        this._pendingSceneGambitBadgeText = nextText.length > 0 ? nextText : null;

        if (!this._buildCompleted) {
            return;
        }

        const visible = this._pendingSceneGambitBadgeText !== null;
        if (this._sceneGambitBadgeDock) {
            this._sceneGambitBadgeDock.active = visible;
        }
        if (this._sceneGambitBadgeLabel && this._pendingSceneGambitBadgeText !== null) {
            this._sceneGambitBadgeLabel.string = this._pendingSceneGambitBadgeText;
        }
    }

    public clearSceneGambitBadge(): void {
        this._pendingSceneGambitBadgeText = null;
        if (this._sceneGambitBadgeDock) {
            this._sceneGambitBadgeDock.active = false;
        }
        if (this._sceneGambitBadgeLabel) {
            this._sceneGambitBadgeLabel.string = '';
        }
    }

    /**
     * 頂列「季節・天氣」標籤（主戰場UI規格書 §6.3）：開戰時由戰場場景帶入，戰中天氣改變（道具、排程）由事件更新。
     * 版面走錨點（距頂、距右）並讓開右側功能鈕列，不遮棋盤；mount 前呼叫會先存著，建好後補畫。
     */
    public setBattleEnvironment(weather: string | null, season: number): void {
        this._envWeather = weather;
        this._envSeason = season;
        this._renderEnvChip();
    }

    /**
     * 頂部右側敵方軍師小 chip（規格 §2.1 3a）：只放敵方軍師，沒有軍師（傳 null）整個 chip 不顯示。
     * mount 前呼叫會先存著，建好後補畫。
     */
    public setEnemyStrategist(info: EnemyStrategistInfo | null): void {
        this._enemyStrategist = info;
        this._renderEnemyStrategist();
    }

    /**
     * 「撐過 N 回合也算守住」小牌（第一年黃巾關）：放在頂列中央牌與敵方牌之間的空隙，不壓棋盤。
     * mount 前呼叫會先存著，建好後補畫；null＝不顯示。手機版頂欄不顯示，字由 phoneSummary().hold 帶給回合牌。
     */
    public setHoldTurns(turns: number | null, holdOnly = false): void {
        this._holdTurns = turns;
        this._holdOnly = holdOnly;
        this._renderHoldChip();
    }

    private _holdText(): string {
        if (!this._holdTurns) return '';
        return this._holdOnly ? battleTr('battle.hud.hold_until', '守到第 {0} 回合', this._holdTurns)
            : battleTr('battle.hud.hold_win', '撐過 {0} 回合也算守住', this._holdTurns);
    }

    private _renderHoldChip(): void {
        const root = this._rootNode;
        if (!root?.isValid) return;
        const text = this._holdText();
        if (!text) { if (this._holdChip?.isValid) this._holdChip.active = false; return; }
        if (!this._holdChip?.isValid) {
            const w = 240; const h = 36;
            const node = new Node('BattleHoldChip');
            node.layer = root.layer;
            root.addChild(node);
            node.addComponent(UITransform).setContentSize(w, h);
            const widget = node.addComponent(Widget);
            widget.isAlignTop = true;
            widget.top = 70;
            widget.isAlignRight = true;
            widget.right = 540;
            widget.updateAlignment();
            const textNode = new Node('Label');
            textNode.layer = root.layer;
            node.addChild(textNode);
            textNode.addComponent(UITransform).setContentSize(w - 16, h);
            const label = textNode.addComponent(Label);
            label.fontSize = 20;
            label.lineHeight = h;
            label.isBold = true;
            label.overflow = Label.Overflow.SHRINK;
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            label.verticalAlign = Label.VerticalAlign.CENTER;
            label.color = new Color(150, 230, 150, 255);
            // 只用字＋深色描邊，不自畫底板
            label.enableOutline = true;
            label.outlineColor = new Color(20, 12, 6, 255);
            label.outlineWidth = 3;
            this._holdChip = node;
        }
        this._holdChip.active = true;
        const label = this._holdChip.children[0]?.getComponent(Label);
        if (label) label.string = text;
    }

    private _renderEnemyStrategist(): void {
        const root = this._rootNode;
        if (!root?.isValid) return;
        if (!this._supportRowCfgRequested) {
            this._supportRowCfgRequested = true;
            resources.load(BATTLE_SUPPORT_ROW_PATH, JsonAsset, (err, asset) => {
                if (err || !asset || !this.isValid) return;
                this._supportRowCfg = parseBattleSupportRowConfig(asset.json);
                this._renderEnemyStrategist();
            });
        }
        if (!this._enemyChip?.isValid) {
            if (!this._enemyStrategist) return;
            const node = new Node('BattleEnemyStrategistChip');
            node.layer = root.layer;
            root.addChild(node);
            this._enemyChip = node.addComponent(BattleEnemyStrategistChip);
        }
        this._enemyChip.setInfo(this._enemyStrategist, this._supportRowCfg);
    }

    private _loadEnvChipConfig(): void {
        if (this._envChipConfigRequested) return;
        this._envChipConfigRequested = true;
        resources.load(BATTLE_ENV_CHIP_PATH, JsonAsset, (err, asset) => {
            if (err || !asset || !this.isValid) return;
            this._envChipCfg = parseBattleEnvChipConfig(asset.json);
            if (this._envChipNode?.isValid) { this._envChipNode.destroy(); this._envChipNode = null; }
            this._renderEnvChip();
        });
    }

    private _ensureEnvChip(): boolean {
        if (this._envChipNode?.isValid) return true;
        const root = this._rootNode;
        if (!root?.isValid) return false;
        const cfg = this._envChipCfg;
        const node = new Node(ENV_CHIP_NODE);
        node.layer = root.layer;
        root.addChild(node);
        node.addComponent(UITransform).setContentSize(cfg.width, cfg.height);
        this._envChipGfx = node.addComponent(Graphics);
        const widget = node.addComponent(Widget);
        widget.isAlignTop = true;
        widget.top = cfg.top;
        widget.isAlignRight = true;
        widget.right = cfg.right;
        widget.updateAlignment();

        const text = new Node('Label');
        text.layer = root.layer;
        node.addChild(text);
        text.addComponent(UITransform).setContentSize(cfg.width - 24, cfg.height);
        const label = text.addComponent(Label);
        label.fontSize = cfg.fontSize;
        label.lineHeight = cfg.height;
        label.isBold = true;
        label.overflow = Label.Overflow.SHRINK;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.enableOutline = true;
        label.outlineColor = new Color(20, 12, 6, 255);
        label.outlineWidth = 2;
        this._envChipNode = node;
        node.on(Node.EventType.TOUCH_END, () => this.onEnvChipTap?.(this._envWeather));
        this._envChipLabel = label;
        return true;
    }

    private _renderEnvChip(): void {
        this._loadEnvChipConfig();
        if (!this._rootNode?.isValid) return;
        const text = envChipText((key, ...args) => services().i18n.t(key, ...args), this._envWeather, this._envSeason);
        if (!text) { if (this._envChipNode?.isValid) this._envChipNode.active = false; return; }
        if (!this._ensureEnvChip()) return;
        const cfg = this._envChipCfg;
        const node = this._envChipNode!;
        node.active = true;
        const gfx = this._envChipGfx;
        if (gfx) {
            const fill = new Color().fromHEX(cfg.fill);
            fill.a = cfg.fillAlpha;
            gfx.clear();
            gfx.fillColor = fill;
            gfx.roundRect(-cfg.width / 2, -cfg.height / 2, cfg.width, cfg.height, 10);
            gfx.fill();
            gfx.lineWidth = 2;
            gfx.strokeColor = new Color().fromHEX(cfg.ring);
            gfx.roundRect(-cfg.width / 2, -cfg.height / 2, cfg.width, cfg.height, 10);
            gfx.stroke();
        }
        if (this._envChipLabel) {
            this._envChipLabel.string = text;
            this._envChipLabel.color = new Color().fromHEX(envChipTint(cfg, this._envWeather));
        }
    }

    // ── 事件處理 ─────────────────────────────────────────────

    private _onTurnPhaseChanged(d: { turn: number; food: number; maxFood: number }): void {
        this._setTurn(d.turn);
        this._setFood(d.food, d.maxFood);
    }

    private _onGeneralDamaged(d: { faction: Faction; hp: number; maxHp: number }): void {
        if (d.faction === Faction.Player) this._playerGeneralMaxHp = d.maxHp;
        else                              this._enemyGeneralMaxHp  = d.maxHp;
        this._setGeneralHealth(d.faction, d.hp);
    }

    private _onFortressDamaged(d: { faction: Faction; hp: number }): void {
        if (!d) return;
        this.setFortressHp(d.faction, d.hp);
    }

    private _onGeneralSkillUsed(d: { faction: Faction; skillId?: string; skillName?: string; sourceType?: any }): void {
        const skillId = d.skillId ?? d.skillName ?? null;
        const fallback = d.faction === Faction.Player ? '我方使用技能' : '敵方使用技能';
        this._flashStatus(skillId ? buildBattleSkillUsedMessage(skillId, d.faction, d.sourceType) : fallback);
    }

    private _onSkillEffect(d: { faction: Faction; skillId: string }): void {
        this._flashStatus(buildBattleSkillEffectMessage(d.skillId));
    }

    // ── 內部更新 ─────────────────────────────────────────────

    /** 手機版「戰況」與血條格要用的目前值（頂欄本身在手機上不顯示） */
    public phoneSummary(): BattlePhoneSummary {
        const i18n = services().i18n;
        return {
            turn: this._turnLabel?.string ?? '',
            env: envChipText((key, ...args) => i18n.t(key, ...args), this._envWeather, this._envSeason),
            stage: this._stageTitleLabel?.string ?? '',
            hold: this._holdText(),
            player: { hp: this._playerFortressHp, max: this._playerFortressMax(), general: this._playerFortressLabel?.string ?? '' },
            enemy: { hp: this._enemyFortressHp, max: FORTRESS_MAX_HP, general: this._enemyFortressLabel?.string ?? '' },
        };
    }

    /** 手機選單的「退出」：與頂欄退出鈕同一個動作（開設定面板，撤退在裡面） */
    public requestExit(): void { void this._showSettings(); }

    private _setTurn(turn: number): void {
        // 關卡自訂時限時顯示分母「第 3/15 回合」（PROG-2-9423）
        const limit = services().battle?.getDisplayTurnLimit?.() ?? null;
        const i18n = services().i18n;
        if (this._turnLabel) this._turnLabel.string = limit && limit > 0
            ? i18n.t('battle.hud.turn_limit', String(Math.min(turn, limit)), String(limit))
            : i18n.t('battle.hud.turn', String(turn));
    }

    private _setFood(food: number, maxFood: number): void {
        if (this._foodLabel) this._foodLabel.string = foodLabelText(food, maxFood);
    }

    /** 頭像旁標籤顯示主將血量；頂部長條改由城寨血量驅動（_renderFortress） */
    private _setGeneralHealth(faction: Faction, hp: number): void {
        const max   = faction === Faction.Player ? this._playerGeneralMaxHp : this._enemyGeneralMaxHp;
        const label = faction === Faction.Player ? this._playerFortressLabel : this._enemyFortressLabel;
        if (label) label.string = `${hp} / ${max}`;
    }

    private _ensureDefenseFortressBar(): boolean {
        if (this._defenseBarNode?.isValid) return true;
        const root = this._rootNode;
        if (!root?.isValid) return false;
        const node = new Node(DEFENSE_BAR_NODE);
        node.layer = root.layer;
        root.addChild(node);
        node.addComponent(UITransform).setContentSize(DEFENSE_BAR_WIDTH, DEFENSE_BAR_HEIGHT);
        node.addComponent(SolidBackground).color = DEFENSE_BAR_TRACK_COLOR;
        const widget = node.addComponent(Widget);
        widget.isAlignTop = true;
        widget.top = DEFENSE_BAR_TOP;
        widget.isAlignHorizontalCenter = true;
        widget.horizontalCenter = DEFENSE_BAR_CENTER_X;
        widget.updateAlignment();

        const fill = new Node('Fill');
        fill.layer = root.layer;
        node.addChild(fill);
        fill.addComponent(UITransform).setAnchorPoint(0, 0.5);
        fill.getComponent(UITransform)!.setContentSize(DEFENSE_BAR_WIDTH, DEFENSE_BAR_HEIGHT);
        fill.addComponent(SolidBackground).color = PLAYER_FORTRESS_FILL_COLOR;
        fill.setPosition(-DEFENSE_BAR_WIDTH / 2, 0, 0);

        const text = new Node('Label');
        text.layer = root.layer;
        node.addChild(text);
        text.addComponent(UITransform).setContentSize(DEFENSE_BAR_WIDTH, DEFENSE_BAR_HEIGHT);
        const label = text.addComponent(Label);
        // 條寬 320，字級 20 放得下「我方城寨 500／500」
        label.fontSize = 20;
        label.lineHeight = DEFENSE_BAR_HEIGHT;
        label.isBold = true;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.enableOutline = true;
        label.outlineColor = new Color(10, 10, 20, 255);
        label.outlineWidth = 2;

        this._defenseBarNode = node;
        this._defenseBarFill = fill;
        this._defenseBarLabel = label;
        return true;
    }

    /** 守城血條顯示時隱藏我方陣地條（含金邊），不顯示時恢復；無根節點時不動 */
    private _setPlayerFortressBarShown(shown: boolean): void {
        const root = this._rootNode;
        if (!root?.isValid) return;
        const bar = root.getChildByPath('PlayerFortressBar');
        const frame = root.getChildByPath('PlayerFortressBarFrame');
        if (bar) bar.active = shown;
        if (frame) frame.active = shown;
    }

    private _playerFortressMax(): number {
        return this._defenseBarVisible ? this._defenseBarMaxHp : FORTRESS_MAX_HP;
    }

    /** 畫守城血條；掉血時血條輕震一下提醒玩家城寨被打 */
    private _renderDefenseFortressBar(dropped: boolean): void {
        if (!this._buildCompleted && !this._rootNode) return;
        if (!this._defenseBarVisible) {
            if (this._defenseBarNode?.isValid) this._defenseBarNode.active = false;
            this._setPlayerFortressBarShown(true);
            return;
        }
        if (!this._ensureDefenseFortressBar()) return;
        const node = this._defenseBarNode!;
        node.active = true;
        this._setPlayerFortressBarShown(false);
        bringNodeToFront(node);
        const ratio = fortressBarRatio(this._playerFortressHp, this._defenseBarMaxHp);
        this._setBarFillRatio(this._defenseBarFill, DEFENSE_BAR_WIDTH, ratio);
        const fillBg = this._defenseBarFill?.getComponent(SolidBackground);
        if (fillBg) fillBg.color = ratio <= DEFENSE_FORTRESS_WARN_RATIO ? DEFENSE_BAR_WARN_COLOR : PLAYER_FORTRESS_FILL_COLOR;
        if (this._defenseBarLabel) this._defenseBarLabel.string = defenseFortressBarText(this._playerFortressHp, this._defenseBarMaxHp);
        if (dropped) {
            Tween.stopAllByTarget(node);
            node.setScale(1.08, 1.08, 1);
            tween(node).to(0.25, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        }
    }

    private _renderFortress(faction: Faction): void {
        const isPlayer = faction === Faction.Player;
        const hp = isPlayer ? this._playerFortressHp : this._enemyFortressHp;
        this._setBarFillRatio(isPlayer ? this._playerFortressFill : this._enemyFortressFill, isPlayer ? this._playerFortressTotalW : this._enemyFortressTotalW, fortressBarRatio(hp, isPlayer ? this._playerFortressMax() : FORTRESS_MAX_HP));
        const label = isPlayer ? this._playerFortressBarLabel : this._enemyFortressBarLabel;
        if (label) {
            label.string = `${services().i18n.t(isPlayer ? 'ui.battle.fortress.ours' : 'ui.battle.fortress.enemy')}  ${hp} / ${isPlayer ? this._playerFortressMax() : FORTRESS_MAX_HP}`;
        }
    }

    private _setBarFillRatio(fillNode: Node | null, totalW: number, ratio: number): void {
        if (!fillNode) return;
        const tf = fillNode.getComponent(UITransform);
        if (!tf) return;
        const w = Math.max(0, Math.min(totalW, totalW * ratio));
        tf.setContentSize(w, tf.contentSize.height);
    }

    private _showStatus(msg: string): void {
        if (this._statusLabel) this._statusLabel.string = msg;
    }

    private _flashStatus(msg: string): void {
        this._showStatus(msg);
        this.scheduleOnce(() => {
            if (this._persistentStatusMsg) {
                this._showStatus(this._persistentStatusMsg);
                return;
            }

            this._clearStatus();
        }, GAME_CONFIG.SKILL_STATUS_DISPLAY_MS / 1000);
    }

    private _clearStatus(): void {
        if (this._statusLabel) this._statusLabel.string = '';
    }
}

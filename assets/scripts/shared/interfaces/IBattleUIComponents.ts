// @spec-source → 主戰場UI規格書.md (doc_ui_0001)；PROG-2-1429 依建檔紀錄補標出處
import type { ResultReliefView } from '../ResultDetailSections';
import type { StrategistHudView } from '../../battle/shared/StrategistHudView';
import type { SupportRole, SupportSlotInput } from './BattleSupportTypes';
import { Color, Node } from 'cc';

/**
 * 戰場相關 UI 元件的抽象介面集合，用於解除 Battle 模組對 UI 具體實作的依賴。
 */

export interface IBattleHUDLike {
    node: Node;
    /** 點天氣小標的回呼（PROG-2-11300）；戰場橋接層設定 */
    onEnvChipTap?: ((weather: string | null) => void) | null;
    setFood(current: number, max: number): void;
    setPlayerGeneralId(generalId: string): void;
    setEnemyGeneralId(generalId: string): void;
    setPlayerName(name: string): void;
    /** 玩家在場 Set 的提示文字（PROG-2-0580）；舊 HUD 不實作 */
    setPlayerTallySetLabels?(labels: string[]): void;
    /** 玩家精力條（FORM-11）；舊 HUD 不實作 */
    setPlayerVitality?(vitality: number, maxVitality: number): void;
    /** 守城戰我方城寨血條（PROG-2-9430）；只有玩家是守方時開啟；舊 HUD 不實作 */
    setDefenseFortressBarVisible?(visible: boolean, maxHp?: number): void;
    setEnemyName(name: string): void;
    /** 頂列「季節・天氣」標籤（主戰場UI規格書 §6.3）；舊 HUD 不實作 */
    setBattleEnvironment?(weather: string | null, season: number): void;
    /** 頂部右側敵方軍師小 chip（規格 §2.1 3a）；null＝沒有軍師、不顯示 */
    setEnemyStrategist?(info: { id: string; name: string } | null): void;
    /** 「撐過 N 回合也算守住」提示（第一年黃巾關）；holdOnly＝守住就贏的夜襲，改寫「守到第 N 回合」；null＝不顯示；舊 HUD 不實作 */
    setHoldTurns?(turns: number | null, holdOnly?: boolean): void;
    refresh(turn: number, food: number, maxFood: number, playerHp: number, playerMaxHp: number, enemyHp: number, enemyMaxHp: number): void;
    waitUntilReady(timeoutMs?: number): Promise<boolean>;
    playerSpBarNode: Node | null;
    enemySpBarNode: Node | null;
    /** 敵將頭像節點（敵方奧義預告圈對準用）；舊 HUD 不實作 */
    readonly enemyPortraitNode?: Node | null;
    showPersistentStatus(msg: string): void;
    clearPersistentStatus(): void;
    clearSceneGambitBadge(): void;
    showSceneGambitBadge(text: string): void;
    /** SSR／UR 戰法的半身英靈閃現（戰法系統 §H-2，PROG-2-1861）；舊 HUD 不實作 */
    playTacticFlash?(view: TacticFlashView, timing: TacticFlashTiming): Promise<void>;
}

export interface IStrategistHudLike {
    node: Node;
    ensureMounted(): Promise<void>;
    setView(view: StrategistHudView): void;
    playSurge(): void;
}

/** 底部輔助將領排（主戰場UI規格書 §2.6，PROG-2-10391） */
export interface ISupportRowLike {
    node: Node;
    /** 設定部分或全部槽位內容；沒傳的角色維持原值 */
    setSlots(inputs: Partial<Record<SupportRole, SupportSlotInput>>): void;
    closeCard(): void;
    /** 彈卡「發動」鈕回呼（規格 §8.2）：由戰場橋接層綁到戰場控制器的主動技入口 */
    onActivate?: ((role: SupportRole) => void) | null;
    /** 資料檔的全域預設冷卻回合（battle-support-row.json）；測試替身可不實作 */
    readonly defaultActiveCooldownTurns?: number;
}

export interface IBattleLogLike {
    node: Node;
    clear(): void;
    append(text: string): void;
    /** 鍵＋參數的戰報（語系切換會重譯）；測試替身可不實作 */
    appendTr?(key: string, fallback: string, ...args: (string | number)[]): void;
    waitUntilReady(timeoutMs?: number): Promise<boolean>;
    /** 自動代打鈕亮暗（PROG-2-9707）；由戰場橋接層呼叫，測試替身可不實作 */
    setAutoActive?(active: boolean): void;
    /** 同步速度鈕外觀與內部倍率（首戰教學預設 x2，PROG-2-10072）；測試替身可不實作 */
    setSpeed?(speed: 1 | 2): void;
}

export interface IDuelChallengeLike {
    node: Node;
    /** initiator：'enemy' 敵將叫陣／'player' 我方要不要挑；declineCost：避戰扣的士氣（兩鈕：duelAccepted＝單挑、duelRejected＝避戰） */
    show(enemyName: string, playerName: string, playerWinRate: number, initiator?: 'player' | 'enemy', declineCost?: number, ids?: { player: string | null; enemy: string | null }): void;
    waitUntilReady(timeoutMs?: number): Promise<boolean>;
}

export interface IResultPopupLike {
    node: Node;
    /** details：戰後結算摘要（出征軍勢 / 戰損 / 本場戰績），接在描述下方 */
    showResult(result: string, details?: string, generalId?: string, retreated?: boolean, cause?: string): Promise<void>;
    show(result: any): Promise<void>;
    /** 結算窗開著時在描述下方追加行（戰後覺醒，PROG-2-1133） */
    appendDetails?(lines: readonly string[]): void;
    /** 下一次結算窗要不要顯示「再戰一次」（年終守城不可重打，PROG-2-9426） */
    setReplayAllowed?(allowed: boolean): void;
    /** 下一次結算窗的阿米敗戰小教學卡（文字已翻好）；null＝不顯示（PROG-2-10322） */
    setAmiCard?(card: { tag: string; line: string; name: string; retry: string } | null): void;
    /** 下一次結算窗的戰報重點三列（首功、最強技能、勝敗原因）；空陣列＝直接顯示完整明細（PROG-2-10137） */
    setHighlights?(rows: readonly { key: string; value: string }[] | null): void;
    /** 下一次結算窗改用援兵救場呈現（解圍標題、敗因直接展開，PROG-2-10601）；null＝一般結算 */
    setRelief?(relief: ResultReliefView | null): void;
    /** 下一次結算窗若是勝利，改用勝利結算版面；null＝舊版結算（PROG-2-11494） */
    setVictoryView?(view: import('../../ui/components/VictoryResultPresenter').VictoryResultPresentation | null): void;
    /** 入帳完成後把勝利版面換成實際入帳值；窗已開就原地更新，已關就忽略 */
    updateVictoryView?(view: import('../../ui/components/VictoryResultPresenter').VictoryResultPresentation): void;
    /** 下一次結算窗的「下一步建議」一句話（已翻譯；勝利與戰敗共用規則，PROG-2-11603）；null＝不顯示 */
    setNextStep?(text: string | null): void;
    /** 勝敗停頓期間先載主將頭像，結算窗開出來不先閃剪影（PROG-2-9427） */
    preloadAvatar?(generalId?: string): void;
    /** 戰場覺醒定格演出（PROG-2-1702） */
    playAwakeningFreeze?(titles: readonly string[], timing: AwakeningFreezeTiming): Promise<void>;
    hide(): void;
}

export interface IDeployController {
    tryDeployTroop(
        type: string,
        lane: number,
        unitName?: string,
        options?: { militia?: boolean; tally?: { cardUid: string; templateId: string; quality?: string } },
    ): { ok: boolean; reason?: string; suggestion?: string | null };
    /** 本回合玩家部署數與上限；reached 為 true 時拖卡要直接擋下並提示（可選，測試替身可不實作） */
    getPlayerDeployProgress?(): { used: number; limit: number; reached: boolean };
    /** 目前流程是否允許玩家施放技能（戰鬥流程鎖定時為 false） */
    canUsePlayerSkills(): boolean;
    /** 施放主將技能；成功回傳 true */
    triggerGeneralSkill(): boolean;
    /** 委任開關（PROG-2-0913）：開啟後玩家部署階段由委任 AI 自動部署 */
    setDelegateEnabled(on: boolean): void;
    isDelegateEnabled(): boolean;
    /** 目前出征帳本（已同步場上）；沒有出征帳本時 null。常駐資源列與不足說明面板讀它（doc_spec_1341，可選，測試替身可不實作） */
    getSortieState?(): import('../../core/systems/SortieDeploy').SortieState | null;
    /** 說明面板「怎麼補」需要的當下條件（可選） */
    getDeployHelpContext?(): { canRetreat: boolean; canPromote: boolean };
}

/**
 * 部署面板對外曝露的 API（由 BattleScene 呼叫）
 */
export interface IDeployRuntimeLike {
    readonly node: any;
    setController(ctrl: IDeployController): void;
    updateFood(food: number): void;
    /** @deprecated v3-4 改用 updateFood（PROG-2-1896）；BattleScene.ts 由 BAT-1-0001 持鎖，待解鎖後改呼叫端再移除 */
    updateDp(food: number): void;
    selectLane(lane: number): void;
    deploySelected(): void;
    showToast(message: string, duration?: number, options?: { color?: Color; key?: string; level?: 'normal' | 'important'; layer?: string; placement?: 'top' | 'center'; transient?: boolean; surviveOverlay?: boolean }): void;
    /** 回合開始橫幅；舊版 DeployPanel 沒有時呼叫端退回 showToast（PROG-2-1888） */
    showTurnBanner?(text: string, color: Color, durationSec: number, layer?: 'turnBanner' | 'result'): void;
    /** 敵方回合「敵軍行動中…」細帶提示（doc_ui_0001 §4.5，PROG-2-1891） */
    setEnemyThinkingVisible?(visible: boolean): void;
    /** 我方全滅的規劃階段：常駐「請先部署」提示（靠近兵種卡），部署後收起（PROG-2-10812） */
    setNeedDeployHintVisible?(visible: boolean): void;
    setTroopSlotButtonsVisible(visible: boolean): void;
    registerDragDropCallback(callback: (x: number, y: number) => void): void;
    /** 拖曳中回報手指螢幕座標；結束拖曳時回報 null（PROG-2-1880） */
    registerDragHoverCallback?(callback: (point: { x: number; y: number } | null) => void): void;
    /** 正在拖兵卡 */
    readonly dragging?: boolean;
    /** 取消手上的兵卡（畫面轉向時） */
    cancelDrag?(): void;
    updateSkillStatus(available: boolean): void;
    /** 軍勢／糧草有變動時重畫常駐資源列（doc_spec_1341）；舊版部署面板沒有 */
    refreshResources?(): void;
    /** 出陣放置模式常駐提示（PROG-2-10777）；退出模式傳 false */
    setDeployModeHint?(active: boolean): void;
}

export interface IBattleScenePanelLike {
    node: Node;
    wirePanels(panels: { battleHUD?: any, battleLogPanel?: any }): void;
    setCards(cards: any[]): void;
    /** 守城保底券持券兵種；null 清除（PROG-2-10041） */
    setGuardTicket?(unitType: string | null): void;
    /** 部署成功後收合兵種詳情小面板（PROG-2-10807） */
    collapseUnitInfoAfterDeploy?(): void;
    /** 兵種資訊窗的畫面範圍（世界座標）；沒開時回 null */
    getUnitInfoSpan?(): { left: number; right: number; top: number } | null;
    /** 兵種資訊窗底緣下限（世界座標 y），部署剋制提示用；null＝還原 */
    setUnitInfoBottomLimit?(worldY: number | null): void;
    /** 各兵種出牌狀態：兵／糧費用章、缺額帶、灰化（doc_spec_1341）；空物件代表沒有出征帳本 */
    setDeployStatus?(status: Readonly<Record<string, import('../../core/systems/SortieDeployScripts').DeployShortfall>>): void;
    /** 目前手牌虎符（只讀副本）；QA 缺兵覆寫用（PROG-2-10881） */
    getTallyHandCards?(): ReadonlyArray<{ unitType: string }>;
    setUltimateSkills(skills: any[]): void;
    /** reason：戰法不能施放時的短原因（PROG-2-0408），有值時取代計點行 */
    setTacticSummary(summary: string, points?: { current?: number; max?: number; enabled: boolean }, reason?: string | null, shortReason?: string): void;
    /** 單挑鈕條件不足時灰度 + 🔒（PROG-2-1873） */
    setActiveSetMembers?(templateIds: Iterable<string>): void;
    setDuelLocked?(locked: boolean, lockedText?: string): void;
    /** 結束回合鈕灰化：部署額度用完自動結束回合期間鎖定（PROG-2-10557） */
    setEndTurnLocked?(locked: boolean): void;
    /** 結束回合前二次確認的判斷（還有未行動單位或可出陣名額時為 true）（PROG-2-10878） */
    setEndTurnNeedsConfirm?(fn: () => boolean): void;
    /** 結束回合被擋時兵種卡列輕閃一下，提醒先部署（PROG-2-10812）；重用既有節點 */
    flashTroopCards?(): void;
    appendLog(text: string): void;
    actionCommandComposite?: any;
    actionCommandPanel?: any;
}

/** 戰法閃現要顯示的內容：哪一方施放、品質、虎符名 */
export interface TacticFlashView {
    readonly side: 'player' | 'enemy';
    readonly quality: string;
    readonly caption: string;
}

/** 戰法閃現時序（秒）：滑入、停留、淡出 */
export interface TacticFlashTiming {
    readonly slideIn: number;
    readonly hold: number;
    readonly fadeOut: number;
}

/** 戰場覺醒定格演出時序（秒） */
export interface AwakeningFreezeTiming {
    readonly fadeIn: number;
    readonly popScaleFrom: number;
    readonly pop: number;
    readonly hold: number;
    readonly fadeOut: number;
}

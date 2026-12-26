// @spec-source → 見 docs/cross-reference-index.md
import { EVENT_NAMES, GAME_CONFIG, TurnPhase } from "../config/Constants";
import { EventSystem } from "./EventSystem";
import { DEFAULT_TIME_UP_JUDGEMENT, type TimeUpJudgementConfig } from "./TimeUpJudgement";

/** [P2-N2] TurnSnapshot 介面：playerDp 已更名為 playerFood，與 UI 層語意統一 */
export interface TurnSnapshot {
  turn: number;
  phase: TurnPhase;
  playerFood: number;
}

/** 回合用盡時的勝方；'by-damage' 依雙方戰果判定（PROG-2-9423，瓦口隘） */
export type TurnLimitOutcome = 'enemy-win' | 'player-win' | 'by-damage';

export interface BattleFoodConfig {
  initial: number;
  max: number;
  perTurn: number;
}

const DEFAULT_FOOD_CONFIG: BattleFoodConfig = {
  initial: GAME_CONFIG.INITIAL_FOOD,
  max: GAME_CONFIG.MAX_FOOD,
  perTurn: GAME_CONFIG.FOOD_PER_TURN,
};

export class BattleSystem {
  private turn = 1;
  private phase = TurnPhase.PlayerDeploy;
  /** [P2-N2] 玩家糧草（原 playerDp） */
  private playerFood = GAME_CONFIG.INITIAL_FOOD;
  private eventSystem: EventSystem | null = null;
  /** 本場糧草設定；出征帳本（PROG-2-0070）會改成「玩家糧草儲備、不每回合補」 */
  private foodConfig: BattleFoodConfig = { ...DEFAULT_FOOD_CONFIG };
  /** 本場回合上限；預設取全域設定，教學戰會改短 */
  private turnLimit: number = GAME_CONFIG.TURN_LIMIT;
  /** 回合用盡時誰贏：一般戰鬥是攻方（玩家）撤退落敗；教學戰改成敵軍退兵、玩家獲勝 */
  private turnLimitOutcome: TurnLimitOutcome = 'enemy-win';
  /** 'by-damage' 判定用的權重與平手歸屬 */
  private timeUpJudgement: TimeUpJudgementConfig = { ...DEFAULT_TIME_UP_JUDGEMENT };
  /** 本場是否套用了關卡自訂時限（HUD 才顯示「第 N/上限 回合」） */
  private customTurnLimit = false;

  /** 由 ServiceLoader 或外部注入 EventSystem */
  public setEventSystem(eventSystem: EventSystem): void {
    this.eventSystem = eventSystem;
  }

  public beginBattle(): void {
    this.turn = 1;
    this.phase = TurnPhase.PlayerDeploy;
    this.foodConfig = { ...DEFAULT_FOOD_CONFIG };
    this.playerFood = this.foodConfig.initial;
    this.turnLimit = GAME_CONFIG.TURN_LIMIT;
    this.turnLimitOutcome = 'enemy-win';
    this.timeUpJudgement = { ...DEFAULT_TIME_UP_JUDGEMENT };
    this.customTurnLimit = false;
    this.emitPhaseChange();
  }

  /** 改用指定的回合上限與用盡時的勝方；上限不是正整數就整個忽略。beginBattle() 會恢復預設 */
  public configureTurnLimit(limit: number, outcome: TurnLimitOutcome = 'enemy-win', options: { judgement?: TimeUpJudgementConfig; showLimit?: boolean } = {}): void {
    if (!Number.isInteger(limit) || limit <= 0) return;
    this.turnLimit = limit;
    this.turnLimitOutcome = outcome;
    if (options.judgement) this.timeUpJudgement = { ...options.judgement };
    this.customTurnLimit = options.showLimit === true;
  }

  public getTimeUpJudgement(): TimeUpJudgementConfig {
    return this.timeUpJudgement;
  }

  /** HUD 要顯示的回合分母：時間到會輸的關卡一律顯示（UIUX 12/26 定案）；教學戰這類沒自訂的回傳 null */
  public getDisplayTurnLimit(): number | null {
    return this.customTurnLimit || this.turnLimitOutcome === 'enemy-win' ? this.turnLimit : null;
  }

  public getTurnLimitOutcome(): TurnLimitOutcome {
    return this.turnLimitOutcome;
  }

  public getTurnLimit(): number {
    return this.turnLimit;
  }

  /** 改用指定的糧草設定並重設目前糧草；beginBattle() 會恢復預設 */
  public configureFood(config: BattleFoodConfig): void {
    this.foodConfig = { ...config };
    this.playerFood = config.initial;
    this.emitPhaseChange();
  }

  public getMaxFood(): number {
    return this.foodConfig.max;
  }

  public getSnapshot(): TurnSnapshot {
    return {
      turn: this.turn,
      phase: this.phase,
      playerFood: this.playerFood,
    };
  }

  public getCurrentPhase(): TurnPhase {
    return this.phase;
  }

  /** [P2-N2] 原 canSpendDp()：判斷糧草是否足夠 */
  public canSpendFood(cost: number): boolean {
    return this.playerFood >= cost;
  }

  /** [P2-N2] 原 spendDp()：消耗糧草 */
  public spendFood(cost: number): boolean {
    if (!this.canSpendFood(cost)) {
      return false;
    }
    this.playerFood -= cost;
    return true;
  }

  public advancePhase(): TurnSnapshot {
    const orderedPhases = [
      TurnPhase.PlayerDeploy,
      TurnPhase.AutoMove,
      TurnPhase.BattleResolve,
      TurnPhase.SpecialResolve,
      TurnPhase.TurnEnd,
    ];

    const currentIndex = orderedPhases.indexOf(this.phase);
    const nextIndex = (currentIndex + 1) % orderedPhases.length;
    this.phase = orderedPhases[nextIndex];

    if (this.phase === TurnPhase.PlayerDeploy) {
      this.turn += 1;
      this.playerFood = Math.min(this.playerFood + this.foodConfig.perTurn, this.foodConfig.max);
    }

    this.emitPhaseChange();
    return this.getSnapshot();
  }

  public isTurnLimitReached(): boolean {
    return this.turn > this.turnLimit;
  }

  /**
   * BattleController 在跑完所有自動階段後呼叫此方法。
   * 推進回合計數、補充玩家糧草，並重置階段回 PlayerDeploy。
   */
  public nextTurn(): TurnSnapshot {
    this.turn += 1;
    this.playerFood = Math.min(this.playerFood + this.foodConfig.perTurn, this.foodConfig.max);
    this.phase = TurnPhase.PlayerDeploy;
    this.emitPhaseChange();
    return this.getSnapshot();
  }

  private emitPhaseChange(): void {
    if (this.eventSystem) {
      this.eventSystem.emit(EVENT_NAMES.TurnPhaseChanged, this.getSnapshot());
    }
  }
}
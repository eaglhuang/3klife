// @spec-source → 使用者 2026-12-03 裁決（PROG-2-10674）：敵軍出兵先在第一排落下，演完才一格一格走過去；不改移動規則
/**
 * DeployMoveGate — 出兵演出閘門（純邏輯，不依賴 cc）
 *
 * 同回合出兵後移動（PROG-2-9397）保留：邏輯上兵照樣當回合前進。但畫面上，單位在出兵演出
 * （模型載入＋落下）完成前，節點必須釘在出兵格，移動演出排隊；演出完才依序播放。
 * 有逾時保底：模型載入太久也不能讓移動永遠不播，逾時就直接開始走。
 */
export interface DeployGateCell {
  readonly lane: number;
  readonly depth: number;
}

interface GateEntry {
  readonly cell: DeployGateCell;
  readonly queue: Array<() => void>;
  readonly timer: unknown;
}

export class DeployMoveGate {
  private readonly gates = new Map<string, GateEntry>();

  constructor(
    private readonly schedule: (fn: () => void, ms: number) => unknown,
    private readonly cancel: (timer: unknown) => void,
    private readonly maxWaitMs: number,
  ) {}

  /** 出兵演出開始：記下出兵格並開閘（同一單位重開會先結掉舊閘、把排隊的移動播完） */
  public open(unitId: string, cell: DeployGateCell): void {
    this.close(unitId);
    const timer = this.schedule(() => this.close(unitId), this.maxWaitMs);
    this.gates.set(unitId, { cell: { lane: cell.lane, depth: cell.depth }, queue: [], timer });
  }

  public isOpen(unitId: string): boolean {
    return this.gates.has(unitId);
  }

  /** 閘門開著時回傳出兵格（節點應釘在這裡）；沒開閘回傳 null */
  public cellOf(unitId: string): DeployGateCell | null {
    return this.gates.get(unitId)?.cell ?? null;
  }

  /** 閘門開著時把一段移動排隊並回傳 true；沒開閘回傳 false（呼叫端直接播） */
  public enqueue(unitId: string, step: () => void): boolean {
    const gate = this.gates.get(unitId);
    if (!gate) return false;
    gate.queue.push(step);
    return true;
  }

  /** 演出完成（或逾時）：關閘並依序播放排隊的移動 */
  public close(unitId: string): void {
    const gate = this.gates.get(unitId);
    if (!gate) return;
    this.gates.delete(unitId);
    this.cancel(gate.timer);
    for (const step of gate.queue) step();
  }

  /** 元件銷毀（換場／再戰）：取消所有逾時計時器並丟棄排隊的移動，不再播放（目標節點已失效）。 */
  public cancelAll(): void {
    for (const gate of this.gates.values()) this.cancel(gate.timer);
    this.gates.clear();
  }
}

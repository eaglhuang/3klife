/**
 * DuelToastHold — 單挑演出期間暫停戰場提示與招式名（PROG-2-10709，純邏輯，不依賴 cc）。
 *
 * 單挑演出在棋盤正中央播放，提示條與招式名橫幅若同時出現會蓋住雙方立繪、看不出在打什麼。
 * 演出開始：排隊中的一般／重要提示收起、存著；演出中新來的也存著；演出結束：依先後交還補播。
 * 短暫狀態提示（transient）講的是當下，單挑後補播會過時，直接丟掉。
 */
import { mergeHeldToasts } from './ToastQueue';

export class DuelToastHold<T extends { message: string; transient?: boolean }> {
  private active = false;
  private held: T[] = [];

  get isActive(): boolean { return this.active; }

  /** 單挑開始：排隊中的交給這裡存著（短暫提示丟掉）。 */
  begin(pending: readonly T[]): void {
    this.active = true;
    this.held = mergeHeldToasts(this.held, pending.filter((t) => !t.transient));
  }

  /** 單挑期間新來的提示；回傳 true 表示已被存下，呼叫端不要再播。 */
  offer(toast: T): boolean {
    if (!this.active) return false;
    if (!toast.transient) this.held = mergeHeldToasts(this.held, [toast]);
    return true;
  }

  /** 單挑結束：回傳期間存著的提示（依先後），狀態歸零。 */
  end(): T[] {
    this.active = false;
    const out = this.held;
    this.held = [];
    return out;
  }
}

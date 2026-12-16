// @spec-source → 主戰場UI規格書.md (doc_ui_0001)；PROG-2-11029 戰場延後事件改走暫停感知排程器
/**
 * BattleScheduler — 戰場延後事件排程器（純計算，不依賴 cc 引擎，可直接單元測試）。
 *
 * 取代表現層零散的 setTimeout（受擊閃白還原、傷害跳字延後、腳步／落地聲後續拍）：
 * setTimeout 吃真實時鐘，戰場暫停（奧義 cut-in）或 x2 加速時行為與 tween／Spine 不一致。
 * 這裡的時鐘由擁有者每幀 update(dtSec) 推進，dt 來自引擎（已含暫停與倍率縮放），
 * 另可注入 isPaused：回傳 true 的幀完全不推進，確保暫停時凍結。
 * 離開戰場時呼叫 clear()，尚未觸發的事件全部丟棄（不會在已銷毀的元件上執行）。
 *
 * Unity 對照：以 Time.deltaTime 累加的協程計時器（暫停時 timeScale=0 自然凍結）。
 */

interface ScheduledItem {
  id: number;
  seq: number;
  dueMs: number;
  fn: () => void;
}

export class BattleScheduler {
  private items: ScheduledItem[] = [];
  private nowMs = 0;
  private nextId = 1;
  private seq = 0;
  private readonly isPaused: () => boolean;

  /** @param isPaused 注入的暫停判斷（預設永不暫停）；回傳 true 時 update 不推進時鐘也不觸發事件。 */
  constructor(isPaused: () => boolean = () => false) {
    this.isPaused = isPaused;
  }

  /** 排程：delayMs 毫秒（排程器時鐘）後執行 fn；回傳 id 供 cancel。delay 不合法視為 0（下一次 update 執行）。 */
  schedule(delayMs: number, fn: () => void): number {
    const delay = Number.isFinite(delayMs) && delayMs > 0 ? delayMs : 0;
    const id = this.nextId++;
    this.items.push({ id, seq: this.seq++, dueMs: this.nowMs + delay, fn });
    return id;
  }

  /** 取消單一事件；回傳是否真的取消到（已觸發或不存在回 false）。 */
  cancel(id: number): boolean {
    const index = this.items.findIndex((item) => item.id === id);
    if (index < 0) return false;
    this.items.splice(index, 1);
    return true;
  }

  /** 推進時鐘 dtSec 秒並依「到期時間、排程先後」順序執行到期事件；暫停時不動作。 */
  update(dtSec: number): void {
    if (this.isPaused()) return;
    if (Number.isFinite(dtSec) && dtSec > 0) this.nowMs += dtSec * 1000;
    // 執行中新排程的事件若已到期也在本次處理；每輪重新挑最早者，順序穩定
    for (;;) {
      let best = -1;
      for (let i = 0; i < this.items.length; i++) {
        const item = this.items[i];
        if (item.dueMs > this.nowMs) continue;
        if (best < 0 || item.dueMs < this.items[best].dueMs || (item.dueMs === this.items[best].dueMs && item.seq < this.items[best].seq)) best = i;
      }
      if (best < 0) return;
      const [item] = this.items.splice(best, 1);
      try { item.fn(); } catch (err) { console.warn('[BattleScheduler] 排程事件執行失敗', err); }
    }
  }

  /** 離開戰場／重置：丟棄全部尚未觸發的事件並把時鐘歸零。 */
  clear(): void {
    this.items.length = 0;
    this.nowMs = 0;
  }

  /** 尚未觸發的事件數。 */
  get pendingCount(): number {
    return this.items.length;
  }

  /** 目前排程器時鐘（毫秒）。 */
  get clockMs(): number {
    return this.nowMs;
  }
}

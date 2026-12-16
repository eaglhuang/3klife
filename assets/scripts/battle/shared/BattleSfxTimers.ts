/**
 * 戰場音效延後播放的計時器追蹤（離場洩漏修正，PROG-2-12081 後續）。
 *
 * 音效的延後播放（腳步拍、戰法疊層、單挑出手延遲、奧義 offset、暴擊／倒地錯開）若直接用 setTimeout，
 * 離開戰場後計時器仍會觸發，把已離場的音效播出來。這裡統一排程，離場時 cancelBattleSfxTimers() 一次清光。
 */

type SfxTimerHandle = ReturnType<typeof setTimeout>;

const pendingSfxTimers = new Set<SfxTimerHandle>();

/** 排程一次延後音效；觸發後自動從追蹤表移除。 */
export function scheduleBattleSfx(fn: () => void, ms: number): void {
  const handle: SfxTimerHandle = setTimeout(() => {
    pendingSfxTimers.delete(handle);
    fn();
  }, ms);
  pendingSfxTimers.add(handle);
}

/** 離場時清掉所有尚未觸發的延後音效。 */
export function cancelBattleSfxTimers(): void {
  pendingSfxTimers.forEach(handle => clearTimeout(handle));
  pendingSfxTimers.clear();
}

/** 目前尚未觸發的延後音效數（測試與除錯用）。 */
export function pendingBattleSfxTimerCount(): number {
  return pendingSfxTimers.size;
}

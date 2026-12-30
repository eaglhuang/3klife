// @spec-source → 戰場部署系統.md (doc_spec_0040)；PROG-2-1429 依建檔紀錄補標出處
/**
 * DeployDragDebug — 拖曳 debug 薄 shim
 *
 * 已遷移至 UCUFLogger 系統（UCUF M5）。
 * 使用方式與 UCUFLogger 一致：
 *   browser console: __ucuf_debug()   → 開啟所有 DEBUG 輸出（含拖曳）
 *                    __ucuf_quiet()   → 靜音
 *                    __ucuf_level(0)  → 手動設 DEBUG
 *
 * Unity 對照：Conditional("BATTLE_DRAG_DEBUG") + Debug.Log。
 */
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { CARD_PRESS_MOVE_THRESHOLD } from '../../core/systems/TallyCardPress';

/**
 * 輸出拖曳 debug 訊息（DEBUG 級別 / DRAG 分類）。
 * 已委派給 UCUFLogger；開關由 __ucuf_debug() / __ucuf_level() 控制。
 */
export function emitDeployDragDebug(source: string, event: string, payload?: unknown): void {
    if (payload !== undefined) {
        UCUFLogger.debug(LogCategory.DRAG, `[${source}] ${event}`, payload);
    } else {
        UCUFLogger.debug(LogCategory.DRAG, `[${source}] ${event}`);
    }
}

/**
 * touch-move throttle 工具：距離上次輸出是否已超過 throttleMs。
 * 與 UCUFLogger 無關，純粹避免 move 事件造成 log 爆炸。
 */
export function shouldLogDeployDragMove(
    nowMs: number,
    lastLoggedMs: number,
    throttleMs: number,
): boolean {
    if (lastLoggedMs <= 0) return true;
    return nowMs - lastLoggedMs >= Math.max(0, throttleMs);
}

/** 手指從按下到放開移動不超過這個距離（畫面座標）就算「短按」，超過算拖曳（PROG-2-9390） */
export const CARD_TAP_MAX_MOVE = CARD_PRESS_MOVE_THRESHOLD;

/** 虎符卡：放開時是否算短按（開兵種資訊面板）而不是拖曳出陣 */
export function isCardTap(startX: number, startY: number, endX: number, endY: number): boolean {
    const dx = endX - startX;
    const dy = endY - startY;
    return dx * dx + dy * dy <= CARD_TAP_MAX_MOVE * CARD_TAP_MAX_MOVE;
}

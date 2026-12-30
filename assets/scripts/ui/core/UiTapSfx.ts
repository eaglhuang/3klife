// @spec-source → UI 點擊音效（PROG-2-11168）：node 的 TOUCH_END 不經 cc.Button，UiClickSfx 攔不到，由這裡補一聲
/**
 * UiTapSfx — 直接聽 node TOUCH_END 的點擊補上 ui.click 音效。
 *
 * - 先播音效、再執行原 handler；事件參數原樣傳下去（牆面任務列要用 propagationStopped 擋冒泡）。
 * - 音效失敗只吞掉，不影響點擊本身。
 * - 不檢查鎖定狀態：鎖住的鈕也照響（點了就有回饋），handler 自己決定要不要動作。
 */
import { services } from '../../core/managers/ServiceLoader';

export type TapHandler = (event?: { propagationStopped?: boolean }) => void;

export function withTapSfx(
    handler: TapHandler,
    playSfx: () => void = () => services().audio.playUiSfx('ui.click'),
): TapHandler {
    return (event) => {
        try {
            playSfx();
        } catch {
            // 音效失敗不影響點擊
        }
        handler(event);
    };
}

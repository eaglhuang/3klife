// @spec-source → 戰法系統.md (doc_spec_0038)；PROG-2-11160 長按預覽傷害
/**
 * 長按預覽：按住超過門檻呼叫 onStart，放開或滑出呼叫 onEnd。
 * 回傳 held()：這次按壓是否已經進入預覽。Button 的 CLICK 先於這裡的 TOUCH_END 送出，
 * 所以點擊處理端在 held() 為 true 時直接略過，長按放開就不會施放。
 *
 * Unity 對照：IPointerDown／IPointerUp 加上 Invoke 延遲。
 */
import { Component, Node } from 'cc';

export const LONG_PRESS_PREVIEW_SEC = 0.35;

export function bindLongPressPreview(host: Component, node: Node, onStart: () => void, onEnd: () => void): () => boolean {
    let held = false;
    const start = (): void => {
        held = true;
        onStart();
    };
    const release = (): void => {
        host.unschedule(start);
        if (held) onEnd();
    };
    node.on(Node.EventType.TOUCH_START, () => {
        held = false;
        host.unschedule(start);
        host.scheduleOnce(start, LONG_PRESS_PREVIEW_SEC);
    });
    node.on(Node.EventType.TOUCH_END, release);
    node.on(Node.EventType.TOUCH_CANCEL, release);
    return () => held;
}

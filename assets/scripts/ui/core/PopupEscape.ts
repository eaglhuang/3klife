// 全螢幕彈窗共用 Esc 綁定（PROG-2-12495）。各彈窗在 onAfterBuildReady 呼叫，回傳的解除函式於 onDestroy 呼叫。
import { EventKeyboard, Input, KeyCode, input } from 'cc';
import { makePopupDismiss } from './PopupDismiss';

/** 綁 Esc 關閉；開著才會關，回傳解除綁定函式 */
export function bindPopupEscape(isOpen: () => boolean, close: () => void): () => void {
    const dismiss = makePopupDismiss(isOpen, close);
    const onKeyDown = (event: EventKeyboard): void => {
        if (event.keyCode === KeyCode.ESCAPE) dismiss();
    };
    input.on(Input.EventType.KEY_DOWN, onKeyDown);
    return () => { input.off(Input.EventType.KEY_DOWN, onKeyDown); };
}

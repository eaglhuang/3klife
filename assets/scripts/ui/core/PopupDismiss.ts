// 全螢幕彈窗共用逃生閘門（PROG-2-12495）。純函式：不 import 'cc'，可直接單元測試。
// 點 backdrop／遮罩或按 Esc 都走這個閘門：只有目前開著時才真正關閉，重複觸發不會多關一次。

/** 回傳 true 代表這次觸發真的關閉了彈窗；未開啟時回傳 false 且不呼叫 close */
export function makePopupDismiss(isOpen: () => boolean, close: () => void): () => boolean {
    return () => {
        if (!isOpen()) return false;
        close();
        return true;
    };
}

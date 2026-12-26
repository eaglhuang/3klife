/**
 * NextFrameOnce — 把「尺寸改變就拆掉重建」合併到下一幀只做一次。
 * 轉向時寬、高分兩次設定，同一幀會收到兩次通知；同一幀內建好又銷毀節點，引擎幀末排序會碰到已銷毀節點、畫面停住。
 */
import { director, Director } from 'cc';

export interface NextFrameOnce {
    request(): void;
    cancel(): void;
}

export function nextFrameOnce(run: () => void): NextFrameOnce {
    let queued = false;
    const fire = (): void => { queued = false; run(); };
    return {
        request(): void {
            if (queued) return;
            queued = true;
            director.once(Director.EVENT_BEFORE_UPDATE, fire);
        },
        cancel(): void {
            if (!queued) return;
            queued = false;
            director.off(Director.EVENT_BEFORE_UPDATE, fire);
        },
    };
}

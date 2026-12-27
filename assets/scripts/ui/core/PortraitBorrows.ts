// @spec-source → 開場六立繪約 36MB：亮相頁離開就還（1228-b 第一年貼圖報告）
/**
 * PortraitBorrows — 一個畫面借的立繪記在一起，離開時一次還掉。
 * 只還自己借的那一份；別處（主將頭像框等）另外借著的同一張圖不受影響。
 */
import type { SpriteFrame } from 'cc';
import type { BorrowedPortrait } from './GeneralAvatarLoader';

export class PortraitBorrows {
    private readonly _pending = new Map<string, Promise<SpriteFrame | null>>();
    private _releases: Array<() => void> = [];
    private _epoch = 0;

    constructor(private readonly _borrow: (id: string) => Promise<BorrowedPortrait | null>) {}

    /** 同一位只借一次；還掉之後才載到的，當場還並回 null */
    load(id: string): Promise<SpriteFrame | null> {
        let pending = this._pending.get(id);
        if (!pending) {
            const epoch = this._epoch;
            pending = this._borrow(id).then((art) => {
                if (!art) return null;
                if (epoch !== this._epoch) { art.release(); return null; }
                this._releases.push(art.release);
                return art.frame;
            });
            this._pending.set(id, pending);
        }
        return pending;
    }

    /** 呼叫前先把畫面上的 spriteFrame 拿掉 */
    releaseAll(): void {
        this._epoch++;
        this._pending.clear();
        const releases = this._releases;
        this._releases = [];
        releases.forEach((release) => release());
    }
}

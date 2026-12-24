// @spec-source → docs/遊戲規格文件/系統規格書/直屏橫屏切換與區域版面規格書.md (§4 旋轉重算機制)
// 純邏輯：不 import 'cc'；引擎與平台相依一律由 OrientationEnv 注入，方便單元測試。
import type { SafeInsets } from '../../shared/cutin/cutinSupport';
import type { Orientation } from './OrientationRegions';

export type OrientationMode = 'auto' | 'landscape' | 'portrait';

export const LANDSCAPE_DESIGN = { width: 1920, height: 1080 } as const;
export const PORTRAIT_DESIGN = { width: 1080, height: 1920 } as const;
export const ORIENTATION_PREF_KEY = 'orientation.pref';

export function designSizeFor(o: Orientation): { width: number; height: number } {
    return o === 'portrait' ? PORTRAIT_DESIGN : LANDSCAPE_DESIGN;
}

export function parseMode(raw: unknown): OrientationMode {
    return raw === 'landscape' || raw === 'portrait' ? raw : 'auto';
}

/** 鎖堆疊最上層優先；其次偏好 mode；auto 依視窗比（寬 >= 高＝橫，尺寸未就緒＝橫） */
export function resolveOrientation(mode: OrientationMode, frameW: number, frameH: number, locks: readonly Orientation[] = [], device: Orientation | null = null): Orientation {
    if (locks.length > 0) return locks[locks.length - 1];
    if (mode === 'landscape' || mode === 'portrait') return mode;
    // 裝置自己回報的方向優先（手機跳鍵盤會讓視窗變矮，不能拿寬高比誤判成轉橫）；拿不到才看寬高
    // 例外：桌機瀏覽器的 screen.orientation 永遠回橫；視窗明顯是直的（高>寬）就跟著視窗（#5093）。手機鍵盤只會讓視窗變矮，不會變成高>寬的橫屏
    if (device === 'landscape' && frameW > 0 && frameH > frameW) return 'portrait';
    if (device) return device;
    return frameW > 0 && frameH > frameW ? 'portrait' : 'landscape';
}

export interface OrientationInfo {
    orientation: Orientation;
    designWidth: number;
    designHeight: number;
    safeInsets: SafeInsets;
}

export interface OrientationEnv {
    getFrame(): { width: number; height: number };
    getSafeInsets(): SafeInsets;
    /** 套用設計解析度與縮放策略（引擎端） */
    applyDesign(width: number, height: number, frameW: number, frameH: number): void;
    loadPref(): string | null;
    savePref(value: string): void;
    /** 通知平台驅動鎖定方向（網頁＝no-op／盡力而為；原生＝系統方向鎖） */
    driverLock(orientation: Orientation): void;
    /** 裝置回報的實體方向（screen.orientation）；拿不到回 null，改看視窗寬高 */
    getDeviceOrientation?(): Orientation | null;
    /** 輸入框有焦點時不切換（軟鍵盤會改變視窗大小） */
    isTextInputFocused?(): boolean;
    /** False = keep the current design size for now (the scene built for it cannot be rebuilt yet). */
    canApply?(to: Orientation): boolean;
    /** The change is being held: show the current design size whole (letterboxed) in the rotated frame. */
    holdDesign?(width: number, height: number): void;
}

export interface OrientationEvents {
    changing: { from: Orientation; to: Orientation };
    changed: OrientationInfo;
}

type Listener<K extends keyof OrientationEvents> = (payload: OrientationEvents[K]) => void;

export class OrientationController {
    private _mode: OrientationMode;
    private _resolved: Orientation;
    private readonly _locks: Array<{ owner: string; orientation: Orientation }> = [];
    private readonly _listeners: { [K in keyof OrientationEvents]: Set<Listener<K>> } = { changing: new Set(), changed: new Set() };
    private _info: OrientationInfo;
    private _deferred = false;

    constructor(private readonly env: OrientationEnv) {
        this._mode = parseMode(env.loadPref());
        const frame = env.getFrame();
        this._resolved = resolveOrientation(this._mode, frame.width, frame.height, [], env.getDeviceOrientation?.() ?? null);
        this._info = this._buildInfo(this._resolved);
        this._apply(this._resolved);
    }

    get mode(): OrientationMode { return this._mode; }
    get orientation(): Orientation { return this._resolved; }
    get info(): OrientationInfo { return this._info; }
    /** A change was held back by env.canApply; call refresh() again later. */
    get hasDeferred(): boolean { return this._deferred; }

    on<K extends keyof OrientationEvents>(event: K, cb: Listener<K>): () => void {
        this._listeners[event].add(cb as never);
        return () => { this._listeners[event].delete(cb as never); };
    }

    setMode(mode: OrientationMode): void {
        const next = parseMode(mode);
        if (next === this._mode) return;
        this._mode = next;
        this.env.savePref(next);
        this.refresh();
    }

    /** 畫面暫時覆寫方向（例如戰場強制橫屏）；同一 owner 重複 push 會覆蓋舊的 */
    pushLock(owner: string, orientation: Orientation): void {
        this.popLock(owner, false);
        this._locks.push({ owner, orientation });
        this.refresh();
    }

    popLock(owner: string, refresh = true): void {
        const i = this._locks.findIndex((l) => l.owner === owner);
        if (i < 0) return;
        this._locks.splice(i, 1);
        if (refresh) this.refresh();
    }

    /** 視窗尺寸或安全區改變時呼叫；解析方向沒變就什麼都不廣播（避免 resize 迴圈） */
    refresh(): void {
        if (this.env.isTextInputFocused?.()) return;
        const frame = this.env.getFrame();
        const next = resolveOrientation(this._mode, frame.width, frame.height, this._locks.map((l) => l.orientation), this.env.getDeviceOrientation?.() ?? null);
        const wasDeferred = this._deferred;
        this._deferred = next !== this._resolved && this.env.canApply?.(next) === false;
        if (this._deferred) {
            const held = designSizeFor(this._resolved);
            if (!wasDeferred) this.env.holdDesign?.(held.width, held.height);
            return;
        }
        if (next === this._resolved) {
            // Turned back while held: restore the normal resolution policy.
            if (wasDeferred) this._apply(next);
            return;
        }
        const from = this._resolved;
        this._emit('changing', { from, to: next });
        this._resolved = next;
        this._apply(next);
        this._info = this._buildInfo(next);
        this._emit('changed', this._info);
    }

    private _apply(o: Orientation): void {
        const frame = this.env.getFrame();
        const d = designSizeFor(o);
        this.env.driverLock(o);
        this.env.applyDesign(d.width, d.height, frame.width, frame.height);
        // 設計解析度改變後安全區單位跟著變，重取一次
        this._info = this._buildInfo(o);
    }

    private _buildInfo(o: Orientation): OrientationInfo {
        const d = designSizeFor(o);
        return { orientation: o, designWidth: d.width, designHeight: d.height, safeInsets: this.env.getSafeInsets() };
    }

    private _emit<K extends keyof OrientationEvents>(event: K, payload: OrientationEvents[K]): void {
        for (const cb of Array.from(this._listeners[event])) {
            try { (cb as Listener<K>)(payload); } catch (e) { console.error('[Orientation] listener error', e); }
        }
    }
}

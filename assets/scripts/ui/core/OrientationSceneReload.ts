// @spec-source → docs/遊戲規格文件/系統規格書/直屏橫屏切換與區域版面規格書.md（做法 C：方向改變時重載大廳場景）
/**
 * 方向切換服務（做法 C）：方向改變時不就地重建大廳各 binder，改走「換場景」重載大廳，
 * 讓所有 binder（殿內任務牆、沙盤、人群、泡泡、子選單…）走平常的進場流程重建一次。
 * 純邏輯、不依賴 cc；cc 端的接線在 OrientationManager.ts。
 */
import type { Orientation } from './OrientationRegions';

export interface SceneReloadEnv {
    /** 目前場景名稱（取不到回空字串） */
    currentScene(): string;
    /** 走平常的換場流程重載該場景（LoadingScene 橋接、釋放記憶體） */
    reload(sceneName: string): void;
    /** 切換被擋時給玩家的提示 */
    notify(message: string): void;
    /** 防抖用的計時器（測試可注入） */
    setTimer(fn: () => void, ms: number): unknown;
    clearTimer(handle: unknown): void;
    /** 此刻重載會不會丟掉玩家看著的東西（開著子畫面／彈窗、大廳還在掛載）；回 false 就先記「待重載」，等 flushPending 再做。沒給＝永遠可重載 */
    canReloadNow?(): boolean;
    /** 重載前先把存檔寫完（重載會從存檔重讀）；回 false＝寫失敗，不重載、記待重載 */
    /** 重試用完仍存不了：讓玩家看到提示 */
    onSaveGiveUp?: () => void;
    beforeReload?(): Promise<boolean>;
}

/** 畫面主機遇到方向改變要不要就地重建：場景不靠重載、或畫面正開著且要求就地重建 */
export function hostRebuildsInPlace(reloadHandlesScene: boolean, rebuildWhileVisible: boolean, visible: boolean): boolean {
    return !reloadHandlesScene || (rebuildWhileVisible && visible);
}

export interface RotatableHost {
    rebuildWhileVisible: boolean;
    onOrientationRebuilt: ((screenId: string, orientation: Orientation) => void) | null;
}

/**
 * 大廳子畫面開著時轉向：就地換成該方向版面，重建後用 refresh 把目前內容畫回去。
 * 串在既有的 onOrientationRebuilt（按鈕重綁）後面；refresh 必須可重複呼叫、不改遊戲狀態。
 */
export function rebuildOnRotate(host: RotatableHost | null | undefined, refresh: () => void): void {
    if (!host) return;
    host.rebuildWhileVisible = true;
    const previous = host.onOrientationRebuilt;
    host.onOrientationRebuilt = (screenId, orientation) => {
        previous?.(screenId, orientation);
        refresh();
    };
}

/**
 * For panels that are not preview hosts: rebuild after a rotation. Calls never overlap, and it repeats
 * until up to date, so turning back while a rebuild is still loading is not lost.
 */
export function createRotateRemount(isStale: () => boolean, remount: () => Promise<void>): () => Promise<void> {
    let running = false;
    return async () => {
        if (running) return;
        running = true;
        try {
            while (isStale()) await remount();
        } finally {
            running = false;
        }
    };
}

/** 擋切換的守衛：回傳字串＝不可切換的原因（會遺失玩家輸入或進行中的操作）；回 null＝可切換 */
export type SwitchGuard = () => string | null;

/** 同一方向連續穩定這麼久才動作；期間來回轉只算最後一次 */
export const SCENE_RELOAD_DEBOUNCE_MS = 300;

/** 轉向前存檔失敗：隔這些時間各再試一次，都失敗就不為這次轉向重載（總次數＝長度＋1） */
export const SAVE_RETRY_DELAYS_MS: readonly number[] = [1000, 3000];

/** 哪些場景用重載處理方向改變（目前只有大廳；戰場／地圖強制橫屏不會觸發） */
const RELOAD_SCENES: readonly string[] = ['LobbyScene'];

export function sceneReloadsOnOrientation(sceneName: string): boolean {
    return RELOAD_SCENES.includes(sceneName);
}

/** 這次進大廳是不是轉向重載造成的（跨場景保留一次）：轉向重載不得重播日報、開場商品等進場彈窗 */
let reloadedByOrientation = false;
export function consumeOrientationReload(): boolean {
    const v = reloadedByOrientation;
    reloadedByOrientation = false;
    return v;
}

export class OrientationSceneReloader {
    private readonly _guards = new Set<SwitchGuard>();
    private _timer: unknown = null;
    private _attached = false;
    /** 已有重載被延後：方向在子畫面開著時變了，回到大廳殿時補做 */
    private _pendingOrientation: Orientation | null = null;
    /** 目前這份大廳是用哪個方向建的（重載時更新；延後期間方向轉回來就不用重載） */
    private _built: Orientation | null = null;
    /** 最新一次收到的方向（存檔期間方向又變了，存完不照舊方向重載） */
    private _latest: Orientation | null = null;
    private _reloading = false;
    /** 這次轉向已經存檔失敗幾次；等下一次重試的計時器（非 null＝還在等，不補重載） */
    private _saveFails = 0;
    private _retryTimer: unknown = null;
    private _gaveUp = false;

    constructor(private readonly _env: SceneReloadEnv) {}

    /** 目前場景是否由重載負責（畫面主機據此跳過就地重建，避免重複重建） */
    get handlesCurrentScene(): boolean {
        return this._attached && sceneReloadsOnOrientation(this._env.currentScene());
    }

    registerGuard(guard: SwitchGuard): () => void {
        this._guards.add(guard);
        return () => { this._guards.delete(guard); };
    }

    /**
     * 玩家主動切換前呼叫（設定頁、測試鈕）：回 null＝可切換；回字串＝原因，已提示玩家，呼叫端不得套用方向。
     * 裝置自行旋轉無法拒絕，不走這裡。
     */
    checkSwitchAllowed(): string | null {
        for (const guard of Array.from(this._guards)) {
            let reason: string | null = null;
            try { reason = guard(); } catch { reason = null; }
            if (reason) {
                this._env.notify(reason);
                return reason;
            }
        }
        return null;
    }

    /** 掛上方向管理器的 changed 事件；回傳取消訂閱 */
    attach(mgr: { on(event: 'changed', cb: (info: { orientation: Orientation }) => void): () => void; orientation?: Orientation }): () => void {
        this._attached = true;
        this._built = mgr.orientation ?? null;
        const off = mgr.on('changed', (info) => this._onChanged(info.orientation));
        return () => {
            off();
            this._attached = false;
            if (this._timer !== null) { this._env.clearTimer(this._timer); this._timer = null; }
            this._resetSaveRetry();
        };
    }

    /** The hall was just built for this orientation (it can differ from the last reload after visiting other scenes). */
    markBuilt(orientation: Orientation): void {
        this._built = orientation;
        this._latest = orientation;
        this._pendingOrientation = null;
        this._resetSaveRetry();
    }

    /** 這次轉向因為一直存不了檔而放棄重載（大廳據此掀開遮罩） */
    get gaveUp(): boolean { return this._gaveUp; }

    private _resetSaveRetry(): void {
        if (this._retryTimer !== null) { this._env.clearTimer(this._retryTimer); this._retryTimer = null; }
        this._saveFails = 0;
        this._gaveUp = false;
    }

    /** 有延後的重載且現在可重載了就補做；大廳殿回到最上層、背景掛載完成時呼叫 */
    flushPending(): boolean {
        if (this._pendingOrientation === null || this._retryTimer !== null) return false;
        if (this._pendingOrientation === this._built) { this._pendingOrientation = null; return false; }
        if (this._env.canReloadNow && !this._env.canReloadNow()) return false;
        const scene = this._env.currentScene();
        if (!sceneReloadsOnOrientation(scene)) return false;
        const target = this._pendingOrientation;
        this._pendingOrientation = null;
        this._startReload(scene, target);
        return true;
    }

    get hasPending(): boolean { return this._pendingOrientation !== null && this._pendingOrientation !== this._built; }

    /** 先寫存檔再重載；存檔失敗或期間方向又變了就改記待重載，不丟玩家進度 */
    private _reload(scene: string): void {
        reloadedByOrientation = true;
        this._env.reload(scene);
    }

    private _startReload(scene: string, target: Orientation): void {
        if (this._reloading) { this._pendingOrientation = target; return; }
        const prep = this._env.beforeReload;
        if (!prep) { this._built = target; this._reload(scene); return; }
        this._reloading = true;
        void prep.call(this._env).catch(() => false).then((ok) => {
            this._reloading = false;
            if (!ok) {
                this._onSaveFailed(target);
                return;
            }
            if (this._latest !== null && this._latest !== target) {
                this._pendingOrientation = this._latest ?? target;
                return;
            }
            // 存檔期間玩家可能開了大街等畫面或離開大廳：再確認一次，不把剛打開的畫面關掉，等回到大廳殿再補做
            if (this._env.currentScene() !== scene || (this._env.canReloadNow && !this._env.canReloadNow())) {
                this._pendingOrientation = target;
                return;
            }
            this._built = target;
            this._reload(scene);
        });
    }

    private _onSaveFailed(target: Orientation): void {
        // 存檔期間又轉了向：這次失敗算在舊的那次轉向，不扣新的次數
        if (this._latest !== null && this._latest !== target) { this._pendingOrientation = this._latest; return; }
        const delay = SAVE_RETRY_DELAYS_MS[this._saveFails++];
        if (delay === undefined) {
            this._pendingOrientation = null;
            this._gaveUp = true;
            this._env.onSaveGiveUp?.();
            return;
        }
        this._pendingOrientation = target;
        if (this._retryTimer !== null) this._env.clearTimer(this._retryTimer);
        this._retryTimer = this._env.setTimer(() => { this._retryTimer = null; }, delay);
    }

    private _onChanged(orientation: Orientation): void {
        this._latest = orientation;
        this._resetSaveRetry();
        if (!sceneReloadsOnOrientation(this._env.currentScene())) return;
        // 防抖：短時間多次 changed（視窗縮放抖動）只重載一次
        if (this._timer !== null) this._env.clearTimer(this._timer);
        this._timer = this._env.setTimer(() => {
            this._timer = null;
            const scene = this._env.currentScene();
            if (!sceneReloadsOnOrientation(scene)) return;
            if (orientation === this._built) { this._pendingOrientation = null; return; }
            if (this._env.canReloadNow && !this._env.canReloadNow()) { this._pendingOrientation = orientation; return; }
            this._pendingOrientation = null;
            this._startReload(scene, orientation);
        }, SCENE_RELOAD_DEBOUNCE_MS);
    }
}

let active: OrientationSceneReloader | null = null;

export function setActiveSceneReloader(reloader: OrientationSceneReloader | null): void { active = reloader; }

/** 目前場景的方向改變是否由「換場景重載」處理（沒啟用管理器時一律 false，既有流程不變） */
export function orientationReloadHandlesCurrentScene(): boolean { return active?.handlesCurrentScene ?? false; }

/** 玩家主動切換方向前先問：回字串＝被擋的原因 */
export function checkOrientationSwitchAllowed(): string | null { return active?.checkSwitchAllowed() ?? null; }

/** 目前這次轉向是否已因存不了檔而放棄重載 */
export function orientationReloadGaveUp(): boolean { return active?.gaveUp ?? false; }

/** Called when the hall starts building its layout. */
export function markOrientationBuilt(orientation: Orientation): void { active?.markBuilt(orientation); }

/** 大廳殿回到最上層時呼叫：補做被延後的重載 */
export function flushPendingOrientationReload(): boolean { return active?.flushPending() ?? false; }

export function registerOrientationSwitchGuard(guard: SwitchGuard): () => void {
    return active ? active.registerGuard(guard) : () => { /* 管理器未啟用：沒有東西要擋 */ };
}

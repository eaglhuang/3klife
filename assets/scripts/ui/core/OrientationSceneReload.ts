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
}

/** 擋切換的守衛：回傳字串＝不可切換的原因（會遺失玩家輸入或進行中的操作）；回 null＝可切換 */
export type SwitchGuard = () => string | null;

export const SCENE_RELOAD_DEBOUNCE_MS = 250;

/** 哪些場景用重載處理方向改變（目前只有大廳；戰場／地圖強制橫屏不會觸發） */
const RELOAD_SCENES: readonly string[] = ['LobbyScene'];

export function sceneReloadsOnOrientation(sceneName: string): boolean {
    return RELOAD_SCENES.includes(sceneName);
}

export class OrientationSceneReloader {
    private readonly _guards = new Set<SwitchGuard>();
    private _timer: unknown = null;
    private _attached = false;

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
    attach(mgr: { on(event: 'changed', cb: (info: { orientation: Orientation }) => void): () => void }): () => void {
        this._attached = true;
        const off = mgr.on('changed', () => this._onChanged());
        return () => {
            off();
            this._attached = false;
            if (this._timer !== null) { this._env.clearTimer(this._timer); this._timer = null; }
        };
    }

    private _onChanged(): void {
        if (!sceneReloadsOnOrientation(this._env.currentScene())) return;
        // 防抖：短時間多次 changed（視窗縮放抖動）只重載一次
        if (this._timer !== null) this._env.clearTimer(this._timer);
        this._timer = this._env.setTimer(() => {
            this._timer = null;
            const scene = this._env.currentScene();
            if (sceneReloadsOnOrientation(scene)) this._env.reload(scene);
        }, SCENE_RELOAD_DEBOUNCE_MS);
    }
}

let active: OrientationSceneReloader | null = null;

export function setActiveSceneReloader(reloader: OrientationSceneReloader | null): void { active = reloader; }

/** 目前場景的方向改變是否由「換場景重載」處理（沒啟用管理器時一律 false，既有流程不變） */
export function orientationReloadHandlesCurrentScene(): boolean { return active?.handlesCurrentScene ?? false; }

/** 玩家主動切換方向前先問：回字串＝被擋的原因 */
export function checkOrientationSwitchAllowed(): string | null { return active?.checkSwitchAllowed() ?? null; }

export function registerOrientationSwitchGuard(guard: SwitchGuard): () => void {
    return active ? active.registerGuard(guard) : () => { /* 管理器未啟用：沒有東西要擋 */ };
}

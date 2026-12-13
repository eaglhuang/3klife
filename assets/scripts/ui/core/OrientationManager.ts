// @spec-source → docs/遊戲規格文件/系統規格書/直屏橫屏切換與區域版面規格書.md (§4.1 方向管理器)
import { sys, view } from 'cc';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';
import { pickResolutionPolicy } from './AdaptiveResolution';
import { OrientationController, type OrientationEnv } from './OrientationCore';
import type { Orientation } from './OrientationRegions';

const RESIZE_DEBOUNCE_MS = 150;

/** 平台驅動：網頁盡力嘗試瀏覽器方向鎖（桌面與多數手機瀏覽器會拒絕，忽略）；原生驅動之後在此接 Android／iOS */
function driverLock(orientation: Orientation): void {
    const so = (globalThis as { screen?: { orientation?: { lock?: (o: string) => Promise<void> } } }).screen?.orientation;
    if (!so?.lock) return;
    so.lock(orientation === 'portrait' ? 'portrait' : 'landscape').catch(() => { /* 不支援或需全螢幕：忽略 */ });
}

/**
 * 偏好存取埠。預設只存記憶體（不直接碰 localStorage：防繞過棘輪規定本機偏好需總 PM 核准豁免）。
 * 豁免核准後，由接線處 setOrientationPrefStore() 注入實際存取（clientOwned 偏好，key 見 ORIENTATION_PREF_KEY）。
 */
export interface OrientationPrefStore {
    load(): string | null;
    save(value: string): void;
}

let memoryPref: string | null = null;
let prefStore: OrientationPrefStore = { load: () => memoryPref, save: (v) => { memoryPref = v; } };

export function setOrientationPrefStore(store: OrientationPrefStore): void {
    prefStore = store;
}

function createCocosEnv(): OrientationEnv {
    return {
        getFrame: () => {
            const f = view.getFrameSize();
            return { width: f.width, height: f.height };
        },
        getSafeInsets: () => computeSafeInsets(view.getVisibleSize(), sys.getSafeAreaRect?.() ?? null),
        applyDesign: (w, h, frameW, frameH) => {
            view.setDesignResolutionSize(w, h, pickResolutionPolicy(frameW, frameH, w, h));
        },
        loadPref: () => prefStore.load(),
        savePref: (value) => prefStore.save(value),
        driverLock,
    };
}

let controller: OrientationController | null = null;
let resizeTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * 全域方向管理器（單例）。第一次取用時才安裝：讀玩家偏好、套用設計解析度、掛 canvas-resize（150ms 防抖）。
 * 畫面只用 on('changed') 重排，不得自行呼叫 setDesignResolutionSize。
 */
export function getOrientationManager(): OrientationController {
    if (controller) return controller;
    controller = new OrientationController(createCocosEnv());
    view.on('canvas-resize', () => {
        if (resizeTimer !== null) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => { resizeTimer = null; controller?.refresh(); }, RESIZE_DEBOUNCE_MS);
    });
    return controller;
}

// @spec-source → docs/遊戲規格文件/系統規格書/直屏橫屏切換與區域版面規格書.md (§4.1 方向管理器)
import { Canvas, Director, director, sys, view } from 'cc';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';
import { pickResolutionPolicy } from './AdaptiveResolution';
import { ORIENTATION_PREF_KEY, OrientationController, type OrientationEnv } from './OrientationCore';
import type { Orientation } from './OrientationRegions';
import { OrientationSceneReloader, setActiveSceneReloader } from './OrientationSceneReload';
import { RotateToLandscapeOverlay } from './RotateToLandscapeOverlay';
import { isBattlePaused, setBattlePaused } from '../../core/systems/BattleTimeScale';
import { services } from '../../core/managers/ServiceLoader';

const RESIZE_DEBOUNCE_MS = 150;

/** 平台驅動：網頁盡力嘗試瀏覽器方向鎖（桌面與多數手機瀏覽器會拒絕，忽略）；原生驅動之後在此接 Android／iOS */
function driverLock(orientation: Orientation): void {
    // 自動偵測模式不鎖瀏覽器方向，否則玩家轉手機會被鎖住
    if (autoDetect) return;
    const so = (globalThis as { screen?: { orientation?: { lock?: (o: string) => Promise<void> } } }).screen?.orientation;
    if (!so?.lock) return;
    so.lock(orientation === 'portrait' ? 'portrait' : 'landscape').catch(() => { /* 不支援或需全螢幕：忽略 */ });
}

/**
 * 方向偏好存取（clientOwned，僅此單一 key；總 PM 12/15 核准棘輪豁免，其他存檔一律走 API）。
 * 隱私模式等讀寫失敗時退回記憶體。
 */
let memoryPref: string | null = null;

function loadPref(): string | null {
    try { return sys.localStorage.getItem(ORIENTATION_PREF_KEY) ?? memoryPref; } catch { return memoryPref; }
}

function savePref(value: string): void {
    memoryPref = value;
    try { sys.localStorage.setItem(ORIENTATION_PREF_KEY, value); } catch { /* 忽略 */ }
}

/** 裝置回報的實體方向：優先 screen.orientation（不受軟鍵盤影響）；沒有才用 matchMedia；都沒有回 null（改看視窗寬高）。桌機螢幕回橫＝桌機維持橫式 */
function getDeviceOrientation(): Orientation | null {
    const g = globalThis as { screen?: { orientation?: { type?: string } }; matchMedia?: (q: string) => { matches: boolean } };
    const type = g.screen?.orientation?.type;
    if (typeof type === 'string') return type.startsWith('portrait') ? 'portrait' : 'landscape';
    try { if (g.matchMedia) return g.matchMedia('(orientation: portrait)').matches ? 'portrait' : 'landscape'; } catch { /* 忽略 */ }
    return null;
}

function isTextInputFocused(): boolean {
    const el = (globalThis as { document?: { activeElement?: { tagName?: string; isContentEditable?: boolean } | null } }).document?.activeElement;
    const tag = el?.tagName?.toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || !!el?.isContentEditable;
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
        loadPref,
        savePref,
        driverLock,
        getDeviceOrientation,
        isTextInputFocused,
    };
}

let autoDetect = false;
let reloadGate: (() => boolean) | null = null;
let controller: OrientationController | null = null;

/** 大廳登記：此刻重載會不會丟東西（開著子畫面／彈窗、背景還在掛載就回 false）；離開大廳傳 null */
export function setOrientationReloadGate(gate: (() => boolean) | null): void { reloadGate = gate; }
let resizeTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * 全域方向管理器（單例）。第一次取用時才安裝：讀玩家偏好、套用設計解析度、掛 canvas-resize（150ms 防抖）。
 * 畫面只用 on('changed') 重排，不得自行呼叫 setDesignResolutionSize。
 */
/** 只查目前方向、不安裝管理器；沒人啟用方向管理器時一律回橫屏（既有流程完全不受影響） */
export function peekOrientation(): Orientation {
    return controller ? controller.orientation : 'landscape';
}

/** 管理器已啟用才回傳，否則 null（給「有變體才訂閱」的畫面主機用，避免順手把管理器裝起來） */
export function peekOrientationManager(): OrientationController | null {
    return controller;
}

export function getOrientationManager(): OrientationController {
    if (controller) return controller;
    controller = new OrientationController(createCocosEnv());
    // 做法 C：方向改變時走平常換場流程重載大廳，所有 binder 重建一次（不在大廳就地重建）
    const reloader = new OrientationSceneReloader({
        currentScene: () => director.getScene()?.name ?? '',
        reload: (sceneName) => { services().scene.switchScene(sceneName); },
        notify: (message) => { console.warn('[Orientation]', message); },
        canReloadNow: () => !reloadGate || reloadGate(),
        beforeReload: async () => {
            const session = services().session;
            try { await session.save(); return true; } catch { return false; }
        },
        setTimer: (fn, ms) => setTimeout(fn, ms),
        clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    });
    reloader.attach(controller);
    setActiveSceneReloader(reloader);
    installNonLobbyLandscapeLock(controller);
    const kick = (): void => {
        if (resizeTimer !== null) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => { resizeTimer = null; controller?.refresh(); }, RESIZE_DEBOUNCE_MS);
    };
    const g = globalThis as { screen?: { orientation?: { addEventListener?: (e: string, cb: () => void) => void } }; addEventListener?: (e: string, cb: () => void, capture?: boolean) => void };
    g.screen?.orientation?.addEventListener?.('change', kick);
    g.addEventListener?.('focusout', kick, true); // 輸入框失焦（鍵盤收起）後補判一次
    view.on('canvas-resize', () => {
        if (resizeTimer !== null) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => { resizeTimer = null; controller?.refresh(); }, RESIZE_DEBOUNCE_MS);
    });
    return controller;
}

/** 這些場景直式也能跑；其餘（戰場、地圖…）一律鎖橫，轉手機不換設計解析度，直拿時給「請轉橫／仍要繼續」 */
const PORTRAIT_CAPABLE_SCENES: readonly string[] = ['LobbyScene', 'LoginScene', 'LoadingScene'];
const SCENE_LOCK_OWNER = 'scene-landscape';

/** 玩家按過「仍要繼續」：整場（到重開網頁為止）不再問，轉橫再轉回直也不再跳 */
let continueAnywayForSession = false;
/** 玩家是否已選過「仍要繼續」（戰場內的轉橫整頁也讀這個，整場只問一次） */
export function hasContinuedAnyway(): boolean { return continueAnywayForSession; }

function installNonLobbyLandscapeLock(mgr: OrientationController): void {
    let timer: ReturnType<typeof setInterval> | null = null;
    let overlay: RotateToLandscapeOverlay | null = null;
    let iPaused = false;
    // 戰鬥暫停只用戰場現成的 setBattlePaused；只收回自己暫停的，不動別人（例如大招演出）的暫停
    const pause = (): void => { if (!isBattlePaused()) { setBattlePaused(true); iPaused = true; } };
    const resume = (): void => { if (iPaused) { iPaused = false; if (isBattlePaused()) setBattlePaused(false); } };
    const stop = (): void => {
        if (timer !== null) { clearInterval(timer); timer = null; }
        resume();
        overlay?.hide();
        overlay = null;
    };
    director.on(Director.EVENT_AFTER_SCENE_LAUNCH, () => {
        stop();
        const scene = director.getScene();
        if (!scene || PORTRAIT_CAPABLE_SCENES.includes(scene.name)) {
            mgr.popLock(SCENE_LOCK_OWNER);
            mgr.syncDesign(); // 換場後依當下方向重送設計解析度（戰場等橫屏畫面不留直式尺寸）
            return;
        }
        mgr.pushLock(SCENE_LOCK_OWNER, 'landscape');
        mgr.syncDesign();
        const canvas = scene.getComponentInChildren(Canvas)?.node;
        if (!canvas) return;
        overlay = new RotateToLandscapeOverlay({
            canvas,
            t: (key) => services().i18n.t(key),
            onContinue: () => { continueAnywayForSession = true; resume(); overlay?.hide(); },
        });
        timer = setInterval(() => {
            const f = view.getFrameSize();
            const portraitFrame = (getDeviceOrientation() ?? (f.height > f.width ? 'portrait' : 'landscape')) === 'portrait';
            if (portraitFrame && !continueAnywayForSession) { overlay?.show(); pause(); }
            else { resume(); overlay?.hide(); }
        }, 400);
    });
}

const DEBUG_LOCK_OWNER = 'url-debug';

/**
 * 只供測試：網址帶 ?orient=portrait|landscape 才啟用方向管理器並以暫時覆寫鎖定方向（不寫偏好、不影響玩家存檔）；
 * 並提供 globalThis.__setOrient('portrait'|'landscape'|'off') 讓驗收腳本來回切換。沒帶參數時什麼都不做（預設關閉）。
 */
export function installOrientationDebugHook(): void {
    const g = globalThis as { location?: { search?: string }; __setOrient?: (o: string) => void };
    const initial = new URLSearchParams(g.location?.search ?? '').get('orient');
    if (initial !== 'portrait' && initial !== 'landscape') return;
    const mgr = getOrientationManager();
    const apply = (o: string): void => {
        if (o === 'portrait' || o === 'landscape') mgr.pushLock(DEBUG_LOCK_OWNER, o);
        else mgr.popLock(DEBUG_LOCK_OWNER);
    };
    g.__setOrient = apply;
    apply(initial);
}

/**
 * 自動偵測（PR D）：預設啟用（?orient=off 可關）——手機直拿自動直式、轉橫自動橫式，桌機（寬>高）維持橫式。
 * 這是直屏的總開關。與 ?orient=portrait|landscape 的測試鎖互不影響。
 */
/**
 * 自動偵測預設開（12/17 總 PM）：手機直拿＝直屏、轉橫＝橫屏；電腦螢幕回報橫向，維持橫屏。
 * ?orient=off 關閉；?orient=portrait|landscape 是測試鎖（由除錯掛鉤處理，這裡不重複啟用）；玩家在設定選過的偏好仍優先（由 OrientationCore 讀取）。
 */
export function shouldAutoDetect(search: string): boolean {
    const v = new URLSearchParams(search).get('orient');
    return v === null || v === 'auto' || v === '';
}

export function installOrientationAuto(): void {
    const g = globalThis as { location?: { search?: string } };
    if (!shouldAutoDetect(g.location?.search ?? '')) return;
    autoDetect = true;
    getOrientationManager();
}

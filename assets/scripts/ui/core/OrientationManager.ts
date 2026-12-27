// @spec-source → docs/遊戲規格文件/系統規格書/直屏橫屏切換與區域版面規格書.md (§4.1 方向管理器)
import { Canvas, Director, director, ResolutionPolicy, sys, view } from 'cc';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';
import { noteAppliedResolutionPolicy, pickResolutionPolicy, setDesignHeld } from './AdaptiveResolution';
import { ORIENTATION_PREF_KEY, OrientationController, type OrientationEnv } from './OrientationCore';
import type { Orientation } from './OrientationRegions';
import { OrientationSceneReloader, sceneReloadsOnOrientation, setActiveSceneReloader } from './OrientationSceneReload';
import { RotateToLandscapeOverlay } from './RotateToLandscapeOverlay';
import { shouldShowRotateOverlay } from './RotateOverlaySuppress';
import { phoneBattlePlayable } from '../../core/systems/BattlePhoneLayout';
import { isBattlePaused, setBattlePaused } from '../../core/systems/BattleTimeScale';
import { services } from '../../core/managers/ServiceLoader';

const RESIZE_DEBOUNCE_MS = 150;
/** How often a held-back orientation change is retried. */
const DEFERRED_RETRY_MS = 300;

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

/**
 * 裝置回報的實體方向判定（純函式，可測）。
 * 手機（有觸控）：採信 screen.orientation／matchMedia；沒有就回 null（改看視窗寬高）。
 * 桌機（無觸控）：只採信「橫」（桌機螢幕回橫＝維持橫式，把視窗拉窄也不跳）；桌機回直（例如 headless／旋轉過的螢幕）不採信，改看視窗寬高，
 * 否則 1024×768 的橫向視窗會被判成直拿，跳出「請把手機轉橫」遮罩並擋住所有觸控（PROG-2-12502）。
 */
export function resolveDeviceOrientation(input: { screenType?: string | null; matchesPortrait?: boolean | null; maxTouchPoints?: number }): Orientation | null {
    let o: Orientation | null = null;
    if (typeof input.screenType === 'string') o = input.screenType.startsWith('portrait') ? 'portrait' : 'landscape';
    else if (typeof input.matchesPortrait === 'boolean') o = input.matchesPortrait ? 'portrait' : 'landscape';
    const touch = (input.maxTouchPoints ?? 0) > 0;
    if (touch) return o;
    return o === 'landscape' ? 'landscape' : null;
}

/** 裝置回報的實體方向：讀 screen.orientation／matchMedia 後交給 resolveDeviceOrientation；都沒有回 null（改看視窗寬高） */
function getDeviceOrientation(): Orientation | null {
    const g = globalThis as {
        screen?: { orientation?: { type?: string } };
        matchMedia?: (q: string) => { matches: boolean };
        navigator?: { maxTouchPoints?: number };
    };
    let matchesPortrait: boolean | null = null;
    try { if (g.matchMedia) matchesPortrait = g.matchMedia('(orientation: portrait)').matches; } catch { /* 忽略 */ }
    return resolveDeviceOrientation({
        screenType: g.screen?.orientation?.type ?? null,
        matchesPortrait,
        maxTouchPoints: g.navigator?.maxTouchPoints ?? 0,
    });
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
            setDesignHeld(false);
            const policy = pickResolutionPolicy(frameW, frameH, w, h);
            noteAppliedResolutionPolicy(policy); // 先記再套：套用時會觸發 canvas-resize，快取要已經是新值
            view.setDesignResolutionSize(w, h, policy);
        },
        holdDesign: (w, h) => {
            setDesignHeld(true);
            noteAppliedResolutionPolicy(ResolutionPolicy.SHOW_ALL);
            view.setDesignResolutionSize(w, h, ResolutionPolicy.SHOW_ALL);
        },
        loadPref,
        savePref,
        driverLock,
        getDeviceOrientation,
        isTextInputFocused,
        canApply: (to) => !reloadGate || !sceneReloadsOnOrientation(director.getScene()?.name ?? '') || reloadGate(to),
    };
}

let autoDetect = false;
let reloadGate: ((to?: Orientation) => boolean) | null = null;
let controller: OrientationController | null = null;

/** 大廳登記：此刻重載會不會丟東西（開著子畫面／彈窗、背景還在掛載就回 false）；離開大廳傳 null */
export function setOrientationReloadGate(gate: ((to?: Orientation) => boolean) | null): void { reloadGate = gate; }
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
        onSaveGiveUp: () => {
            services().event.emit('SHOW_TOAST', { message: services().i18n.tr('ui.save.retry_failed', '存檔沒有成功，之後自動存檔時會再試一次'), duration: 3 });
        },
        setTimer: (fn, ms) => setTimeout(fn, ms),
        clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    });
    reloader.attach(controller);
    setActiveSceneReloader(reloader);
    installNonLobbyLandscapeLock(controller);
    setInterval(() => { if (controller?.hasDeferred) controller.refresh(); }, DEFERRED_RETRY_MS);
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
/** 「仍要繼續」被按過的次數；戰場的轉橫整頁記下進場時的值，之後變大＝本場按過（一場只問一次，下一場重算） */
let continueAnywayCount = 0;
export function getContinueAnywayCount(): number { return continueAnywayCount; }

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
        if (!scene || PORTRAIT_CAPABLE_SCENES.includes(scene.name)) { mgr.popLock(SCENE_LOCK_OWNER); return; }
        mgr.pushLock(SCENE_LOCK_OWNER, 'landscape');
        const canvas = scene.getComponentInChildren(Canvas)?.node;
        if (!canvas) return;
        overlay = new RotateToLandscapeOverlay({
            canvas,
            t: (key) => services().i18n.t(key),
            onContinue: () => { continueAnywayForSession = true; continueAnywayCount++; resume(); overlay?.hide(); },
        });
        timer = setInterval(() => {
            const f = view.getFrameSize();
            const portraitFrame = (getDeviceOrientation() ?? (f.height > f.width ? 'portrait' : 'landscape')) === 'portrait';
            // 手機戰場直拿橫拿都有版面，不再要求轉橫。裝置回報的方向可能比視窗尺寸晚更新，所以只看視窗
            const playable = scene.name === 'BattleScene' && phoneBattlePlayable(f.width, f.height);
            if (!playable && shouldShowRotateOverlay(portraitFrame, continueAnywayForSession)) { overlay?.show(); pause(); }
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

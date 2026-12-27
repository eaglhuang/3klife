/**
 * ResourceFinalBackend — 正式版接 Cocos 的部分與啟用入口。
 *
 * 過渡版的 json、font 與貼圖型 sprite 沿用 ResourceManager 的常駐快取，歸零不會降記憶體；
 * 這裡改成自己持有引用（指名 resources 分包，走 ResourceLegacyBackend 的 addRef／decRef 路徑），歸零真的放。
 * 舊呼叫端若也載同一份，各有各的引用。例外是 ResourceManager.forceRelease：它不看引用數直接銷毀。
 *
 * 限制：單一 prefab 仍走 ResourceManager 的常駐快取，歸零不放，也不再計入 cacheStats()。
 */
import { assetManager, director, Director, game, Game, isValid, SpriteFrame, Rect, sys, Texture2D } from 'cc';
import { registerResourceHub, useResourceHub } from './ResourceHubCore';
import { createFinalHub, FinalResourceHub, formatLeakReport, formatUsage, LeakBaseline } from './ResourceHubFinal';
import { measureAsset, MeasureAsset, MEMORY_BUDGETS, MemoryTier, setPixelFormats } from './ResourceIdleCache';
import { getBigImageCache } from '../bigimage/BigImageLoaderCc';
import type { AssetRequest, DirItem, LoadedAsset, ResourceBackend, ResourceHubStats } from './ResourceScope';

const isResidentPrefab = (req: AssetRequest): boolean => req.kind === 'prefab' && !req.dir;

/** 已歸還但還有別人 addRef 著的自包 frame；等對方放手再收 */
const lingering = new Set<() => boolean>();
const reapLingering = (): void => { Array.from(lingering).forEach((tryFree) => { if (tryFree()) lingering.delete(tryFree); }); };

/** png 是 texture 型：自己包一張 SpriteFrame。歸還時銷毀自己包的那張、還當初載入的貼圖，不看 frame.texture */
function wrapTexture(loaded: LoadedAsset, path: string): LoadedAsset {
    try {
        const texture = loaded.asset as Texture2D & { width: number; height: number };
        const frame = new SpriteFrame();
        frame.packable = false;
        frame.rect = new Rect(0, 0, Math.max(1, texture.width ?? 0), Math.max(1, texture.height ?? 0));
        frame.texture = texture;
        frame.name = path.split('/').pop() ?? path;
        frame.addRef();
        const tryFree = (): boolean => {
            if (isValid(frame, true) && frame.refCount > 0) return false;
            try { if (isValid(frame, true)) frame.destroy(); } finally { loaded.dispose(); }
            return true;
        };
        return {
            asset: frame,
            dispose: () => {
                frame.decRef(false);
                lingering.add(tryFree);
                reapLingering();
            },
        };
    } catch (e) {
        loaded.dispose();
        throw e;
    }
}

export function createFinalBackend(legacy: ResourceBackend): ResourceBackend {
    const loadSprite = async (req: AssetRequest): Promise<LoadedAsset> => {
        if (!req.preferTexture) {
            try {
                return await legacy.load(req);
            } catch (e) {
                // 打包裡有 spriteFrame 卻載不到，是載入出錯；只有真的沒有這個子資源才改用貼圖
                if (legacy.has(req)) throw e;
            }
        }
        return wrapTexture(await legacy.load({ ...req, kind: 'texture' }), req.path);
    };
    return {
        load(req) {
            reapLingering();
            if (req.dir || isResidentPrefab(req)) return legacy.load(req);
            const owned = { ...req, bundle: req.bundle ?? 'resources' };
            return req.kind === 'sprite' ? loadSprite(owned) : legacy.load(owned);
        },
        has: (req) => legacy.has(req) || (req.kind === 'sprite' && legacy.has({ ...req, kind: 'texture' })),
        instantiate: (source) => legacy.instantiate(source),
    };
}

/** 貼圖藏在相依資源裡的種類（prefab、材質），從引擎的相依表補上 */
export const measureWithDeps: MeasureAsset = (req, asset) => {
    const units = measureAsset(req, asset);
    if (req.kind !== 'prefab' && req.kind !== 'material') return units;
    const owners: any[] = req.dir ? (asset as DirItem[]).map((item) => item.asset) : [asset];
    for (const owner of owners) {
        const deps: string[] = owner?._uuid ? assetManager.dependUtil?.getDepsRecursively?.(owner._uuid) ?? [] : [];
        for (const uuid of deps) {
            const dep: any = assetManager.assets?.get(uuid);
            if (dep instanceof Texture2D && (dep as any).width > 0) units.set(dep, (dep as any).width * (dep as any).height * 4);
        }
    }
    return units;
};

let current: FinalResourceHub | null = null;

/** 正式版專屬功能（預算、清閒置、外洩報告）的入口；還沒啟用或還沒用到時為 null */
export function finalResourceHub(): FinalResourceHub | null { return current; }

/** 啟用正式版。要在第一次用 services().resource.scope／pin 之前呼叫，之後才呼叫不會換掉已建立的那份 */
export function installFinalResourceHub(tier: MemoryTier = sys.isMobile ? 'mobile' : 'desktop'): boolean {
    registerResourceHub('final', (backend) => {
        current = createFinalHub(createFinalBackend(backend), {
            budget: MEMORY_BUDGETS[tier], measure: measureWithDeps, skipIdle: isResidentPrefab,
            isAlive: (x) => isValid(x, true),
        });
        // BigImage 有自己的帳，算進貼圖總量；切畫面時把沒人用的放掉
        current.external({
            name: 'bigimage', category: 'texture',
            bytes: () => getBigImageCache().stats().bytes,
            trim: () => getBigImageCache().purgeUnreferenced(),
        });
        return current;
    });
    setPixelFormats((Texture2D as unknown as { PixelFormat?: Record<string, unknown> }).PixelFormat ?? null);
    return useResourceHub('final');
}

// ─── 遊戲接線（ServiceLoader 呼叫；預設關）────────────────────────────────────

/** 設定旗標：改 true 就不必帶網址參數（原生包用）；預設關 */
export const resourceSwitch = { v2: false };

const urlSearch = (): string => {
    try { return typeof location !== 'undefined' ? location.search ?? '' : ''; } catch { return ''; }
};

const urlFlag = (search: string, name: string): boolean => new URLSearchParams(search).get(name) === '1';

/** ?resourceLegacy=1 一律退回過渡版；否則要 ?resourceV2=1 或設定旗標才用正式版 */
export function wantsFinalResourceHub(search: string = urlSearch()): boolean {
    if (urlFlag(search, 'resourceLegacy')) return false;
    return resourceSwitch.v2 || urlFlag(search, 'resourceV2');
}

/** QA 要看的那一份 ResourceManager */
export interface ResourceQaSource {
    scopeStats(): ResourceHubStats;
}

export interface ResourceQa {
    /** 印 cacheStats／leakReport；過渡版沒有這兩項，印帳目供對照。onlyIfChanged：數字沒變就不印 */
    print(onlyIfChanged?: boolean): void;
    /** 拍外洩基準（進頁前），之後的 leakReport 跟它比 */
    baseline(): void;
    /** 清掉閒置區後再印 */
    trim(): void;
}

export function createResourceQa(source: ResourceQaSource, log: (line: string) => void = (line) => console.log(line)): ResourceQa {
    let base: LeakBaseline | undefined;
    let last = '';
    const print = (onlyIfChanged = false): void => {
        const hub = finalResourceHub();
        const stats = source.scopeStats();
        const cache = hub?.cacheStats();
        const key = JSON.stringify([stats, cache]);
        if (onlyIfChanged && key === last) return;
        last = key;
        if (!hub) { log(`[資源QA] 過渡版 stats=${JSON.stringify(stats)}`); return; }
        log(`[資源QA] 正式版 cacheStats=${JSON.stringify(cache)}`);
        log(formatLeakReport(hub.leakReport({ baseline: base })));
        log(formatUsage(hub.usage(), hub.totals()));
    };
    return {
        print,
        baseline: () => { base = finalResourceHub()?.leakBaseline(); print(); },
        trim: () => { finalResourceHub()?.trimIdle(); print(); },
    };
}

/** 引擎事件與網址；測試換成假的 */
export interface ResourceHubEnv {
    search: string;
    onSceneLaunch(fn: () => void): void;
    onLowMemory(fn: () => void): void;
    /** 定時檢查（只有 ?resourceStats=1 會用） */
    every(ms: number, fn: () => void): void;
}

const engineEnv = (): ResourceHubEnv => ({
    search: urlSearch(),
    onSceneLaunch: (fn) => { (director as any)?.on?.((Director as any)?.EVENT_AFTER_SCENE_LAUNCH, fn); },
    onLowMemory: (fn) => { (game as any)?.on?.((Game as any)?.EVENT_LOW_MEMORY, fn); },
    every: (ms, fn) => { if (typeof window !== 'undefined') setInterval(fn, ms); },
});

let wired = false;

/**
 * 依開關裝正式版，並掛上清閒置的時機（只掛一次）：切場景 sweep、記憶體警告 trimIdle（引擎只在 iOS／Android 發）。
 * 沒啟用時 finalResourceHub() 是 null，兩個事件都不做事。
 * ?resourceStats=1：切場景與數字有變時印 QA，主控台可用 __resourceQA.baseline()／print()／trim()。
 */
export function wireResourceHub(source: ResourceQaSource, env: ResourceHubEnv = engineEnv()): ResourceQa | null {
    if (wired) return null;
    wired = true;
    if (wantsFinalResourceHub(env.search)) installFinalResourceHub();
    const qa = urlFlag(env.search, 'resourceStats') ? createResourceQa(source) : null;
    env.onSceneLaunch(() => { finalResourceHub()?.screenChanged(); qa?.print(); });
    env.onLowMemory(() => { finalResourceHub()?.screenChanged(); finalResourceHub()?.trimIdle(); qa?.print(); });
    if (qa) {
        (globalThis as any).__resourceQA = qa;
        env.every(2000, () => qa.print(true));
    }
    return qa;
}

/** 測試用：讓下一次 wireResourceHub 重新接線 */
export function resetResourceHubWiringForTest(): void { wired = false; }

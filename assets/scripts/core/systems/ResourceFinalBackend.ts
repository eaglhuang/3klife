/**
 * ResourceFinalBackend — 正式版接 Cocos 的部分與啟用入口。
 *
 * 過渡版的 json、font 與貼圖型 sprite 沿用 ResourceManager 的常駐快取，歸零不會降記憶體；
 * 這裡改成自己持有引用（指名 resources 分包，走 ResourceLegacyBackend 的 addRef／decRef 路徑），歸零真的放。
 * 舊呼叫端若也載同一份，各有各的引用。例外是 ResourceManager.forceRelease：它不看引用數直接銷毀。
 *
 * 限制：單一 prefab 仍走 ResourceManager 的常駐快取，歸零不放，也不再計入 cacheStats()。
 */
import { assetManager, isValid, SpriteFrame, Rect, sys, Texture2D } from 'cc';
import { registerResourceHub, useResourceHub } from './ResourceHubCore';
import { createFinalHub, FinalResourceHub } from './ResourceHubFinal';
import { measureAsset, MeasureAsset, MEMORY_BUDGETS, MemoryTier } from './ResourceIdleCache';
import type { AssetRequest, DirItem, LoadedAsset, ResourceBackend } from './ResourceScope';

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
        return current;
    });
    return useResourceHub('final');
}

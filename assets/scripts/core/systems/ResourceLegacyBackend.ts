/**
 * ResourceLegacyBackend — 過渡版底層：能走現有 ResourceManager 的就直接轉呼叫，行為與現在相同。
 * 屬於資源管理器本體，所以這裡可以直接用 resources／assetManager／addRef。
 *
 *  - resources 的單張 sprite：loadSpriteFrame / releaseSpriteFrame（沿用持有人計數；快取已換成別張就不動它）
 *  - resources 的 json、prefab、font、分包 prefab：load*（現在就是常駐、舊呼叫端共用同一份快取，所以歸零也不放）
 *  - 其他種類、整目錄、分包資源：載入後 addRef，歸零時 decRef
 */
import {
    Asset, assetManager, AssetManager, AudioClip, EffectAsset, Font, ImageAsset, instantiate, JsonAsset, Material,
    Node, Prefab, resources, sp, SpriteAtlas, SpriteFrame, Texture2D,
} from 'cc';
import type { AssetRequest, LoadedAsset, ResKind, ResourceBackend } from './ResourceScope';

export interface LegacyResourceApi {
    loadSpriteFrame(path: string, options?: { preferTextureFallback?: boolean }): Promise<unknown>;
    releaseSpriteFrame(path: string, frame: unknown): void;
    loadJson(path: string): Promise<unknown>;
    loadPrefab(path: string): Promise<unknown>;
    loadBundlePrefab(bundleName: string, path: string): Promise<unknown>;
    loadFont(path: string): Promise<unknown>;
}

function typeOf(kind: ResKind): any {
    switch (kind) {
        case 'sprite': return SpriteFrame;
        case 'texture': return Texture2D;
        case 'image': return ImageAsset;
        case 'atlas': return SpriteAtlas;
        case 'json': return JsonAsset;
        case 'prefab': return Prefab;
        case 'font': return Font;
        case 'spine': return sp.SkeletonData;
        case 'audio': return AudioClip;
        case 'material': return Material;
        case 'effect': return EffectAsset;
    }
}

/** 子資源路徑要先試 */
function candidates(req: AssetRequest): string[] {
    if (req.dir) return [req.path];
    if (req.kind === 'sprite') return [`${req.path}/spriteFrame`, req.path];
    if (req.kind === 'texture') return [`${req.path}/texture`, req.path];
    return [req.path];
}

function bundleOf(name: string | undefined): Promise<any> {
    if (!name) return Promise.resolve(resources);
    const existing = assetManager.getBundle(name);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
        assetManager.loadBundle(name, (err, bundle: AssetManager.Bundle) => {
            if (err || !bundle) reject(err || new Error(`loadBundle failed: ${name}`));
            else resolve(bundle);
        });
    });
}

const assetOf = (req: AssetRequest, a: any): unknown => (req.kind === 'json' ? a.json : a);

/** 有人沒 addRef 就拿著用過的貼圖；歸零只減數不銷毀（同舊載入器） */
const external = new WeakSet<object>();

async function loadOwned(req: AssetRequest): Promise<LoadedAsset> {
    const bundle = await bundleOf(req.bundle);
    const type = typeOf(req.kind);
    const attempt = (path: string): Promise<any> => new Promise((resolve, reject) => {
        const done = (err: unknown, result: unknown): void => {
            if (err || !result) reject(err || new Error(`load ${req.kind} failed: ${path}`));
            else resolve(result);
        };
        if (req.dir) bundle.loadDir(path, type, done);
        else bundle.load(path, type, done);
    });
    let lastError: unknown = null;
    for (const path of candidates(req)) {
        try {
            // 借之前就在引擎裡、引用數卻是 0：有人直接載了在畫
            const before = req.kind === 'texture' && !req.dir ? (bundle as any).get?.(path, type) : null;
            if (before && before.refCount === 0) external.add(before);
            const result = await attempt(path);
            // 複製一份：只放當下載到的這些物件
            const assets: Asset[] = req.dir ? result.slice() : [result];
            assets.forEach((a) => a.addRef());
            return {
                asset: req.dir
                    ? assets.map((a) => ({ name: a.name, asset: assetOf(req, a) }))
                    : assetOf(req, result),
                dispose: () => assets.forEach((a) => a.decRef(!external.has(a))),
            };
        } catch (error) {
            lastError = error;
        }
    }
    throw lastError;
}

const resident = (asset: unknown): LoadedAsset => ({ asset, dispose: () => undefined });

export function createLegacyBackend(rm: LegacyResourceApi): ResourceBackend {
    return {
        async load(req: AssetRequest): Promise<LoadedAsset> {
            if (!req.dir && !req.bundle) {
                switch (req.kind) {
                    case 'sprite': {
                        const frame = await rm.loadSpriteFrame(req.path, { preferTextureFallback: req.preferTexture });
                        return { asset: frame, dispose: () => rm.releaseSpriteFrame(req.path, frame) };
                    }
                    case 'json': return resident(await rm.loadJson(req.path));
                    case 'prefab': return resident(await rm.loadPrefab(req.path));
                    case 'font': return resident(await rm.loadFont(req.path));
                }
            }
            if (!req.dir && req.bundle && req.kind === 'prefab') return resident(await rm.loadBundlePrefab(req.bundle, req.path));
            return loadOwned(req);
        },

        has(req: AssetRequest): boolean {
            const bundle: any = req.bundle ? assetManager.getBundle(req.bundle) : resources;
            if (!bundle) return false;
            // 沒有查詢能力的環境當作有，讓 load 自己決定
            if (typeof bundle.getInfoWithPath !== 'function') return true;
            return candidates(req).some((path) => !!bundle.getInfoWithPath(path, typeOf(req.kind)));
        },

        instantiate(source: Prefab | Node): Node {
            return instantiate(source as Prefab) as unknown as Node;
        },
    };
}

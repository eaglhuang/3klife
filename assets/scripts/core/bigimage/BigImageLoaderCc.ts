// @spec-source → 場景大圖共用載入器；PROG-2-12215
/**
 * BigImageLoaderCc — BigImageCache 的 Cocos 3.8 載入器（唯一 import cc 的檔）。
 *
 * 引用語意（Cocos 3.8）：
 * - resources.load 回來的資產 refCount 為 0；若沒人 addRef，下次 releaseUnusedAssets 才會回收。
 * - 這裡載完立即 addRef()（快取持有），淘汰時 decRef()：歸零時引擎會 assetManager.releaseAsset，
 *   連同其依賴（SpriteFrame 的 Texture2D、ImageAsset）一起釋放，貼圖記憶體才真的還給系統。
 * - 使用端 spriteFrame 賦值給 Sprite 時，Sprite 本身也會 addRef；所以呼叫端必須在 handle.release() 前
 *   先把 Sprite.spriteFrame 設 null（或節點銷毀），否則貼圖還被 Sprite 持有、decRef 後仍不會釋放。
 */
import { SpriteFrame, resources } from 'cc';
import { BigImageCache, BigImageLoader } from './BigImageCache';

export class SpriteFrameBigImageLoader implements BigImageLoader<SpriteFrame> {
    load(path: string, done: (err: unknown | null, asset?: SpriteFrame) => void): void {
        const p = path.replace(/\\/g, '/').replace(/^(db:\/\/)?(assets\/)?resources\//, '').replace(/\.(png|jpg|jpeg|webp)$/i, '');
        resources.load(`${p}/spriteFrame`, SpriteFrame, (err, sf) => done(err, sf ?? undefined));
    }
    sizeOf(asset: SpriteFrame): number {
        const tex = asset.texture as { width?: number; height?: number } | null;
        const w = tex?.width ?? asset.originalSize?.width ?? 0;
        const h = tex?.height ?? asset.originalSize?.height ?? 0;
        return w * h * 4;
    }
    retain(asset: SpriteFrame): void { asset.addRef(); }
    dispose(asset: SpriteFrame): void { asset.decRef(); }
}

let shared: BigImageCache<SpriteFrame> | null = null;

/** 全專案共用實例（生活場景、天下地圖共用同一份預算）。 */
export function getBigImageCache(): BigImageCache<SpriteFrame> {
    if (!shared) shared = new BigImageCache<SpriteFrame>(new SpriteFrameBigImageLoader());
    return shared;
}

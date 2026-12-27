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
import { Rect, SpriteFrame, Texture2D, resources } from 'cc';
import { BigImageCache, BigImageLoader } from './BigImageCache';
import { textureBytes } from '../systems/ResourceIdleCache';

export class SpriteFrameBigImageLoader implements BigImageLoader<SpriteFrame> {
    load(path: string, done: (err: unknown | null, asset?: SpriteFrame) => void): void {
        const p = path.replace(/\\/g, '/').replace(/^(db:\/\/)?(assets\/)?resources\//, '').replace(/\.(png|jpg|jpeg|webp)$/i, '');
        resources.load(`${p}/spriteFrame`, SpriteFrame, (err, sf) => {
            if (!err && sf) { done(null, sf); return; }
            // 匯入型別是 texture 的圖（多數武將頭像）沒有 spriteFrame 子資源：改載貼圖自己包一張
            resources.load(`${p}/texture`, Texture2D, (texErr, tex) => {
                if (texErr || !tex) { done(err ?? texErr); return; }
                const frame = new SpriteFrame();
                frame.packable = false;
                frame.rect = new Rect(0, 0, Math.max(1, tex.width), Math.max(1, tex.height));
                frame.texture = tex;
                tex.addRef();
                this.wrapped.set(frame, tex);
                done(null, frame);
            });
        });
    }
    sizeOf(asset: SpriteFrame): number {
        const tex = asset.texture as { width?: number; height?: number } | null;
        const formats = (Texture2D as unknown as { PixelFormat?: Record<string, unknown> }).PixelFormat;
        return textureBytes(tex?.width ? tex : asset.originalSize, formats);
    }
    retain(asset: SpriteFrame): void { asset.addRef(); }
    dispose(asset: SpriteFrame): void {
        const tex = this.wrapped.get(asset);
        this.wrapped.delete(asset);
        asset.decRef();
        tex?.decRef();
    }
    private readonly wrapped = new Map<SpriteFrame, Texture2D>();
}

let shared: BigImageCache<SpriteFrame> | null = null;

/** 全專案共用實例（生活場景、天下地圖共用同一份預算）。 */
export function getBigImageCache(): BigImageCache<SpriteFrame> {
    if (!shared) shared = new BigImageCache<SpriteFrame>(new SpriteFrameBigImageLoader());
    return shared;
}

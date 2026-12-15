/**
 * MapTextureProvider — 天下大地圖取大圖（底圖、州板塊）的介面（PROG-2-12207）。
 *
 * 生活圈正在做共用大圖載入器（離開畫面卸載、LRU、記憶體預算）。天下地圖只依賴本介面，
 * 之後把共用載入器包成 MapTextureProvider 再用 setMapTextureProvider() 換進來即可。
 * 本檔不做 LRU、不管預算；預設實作只是直接 resources.load。
 *
 * key：resources 內圖片資產的路徑（不含副檔名）；圖片以 ImageAsset 載入並自行包成 SpriteFrame（texture 型 meta 沒有 spriteFrame 子資源），例如 'data/hall-map/han13-terrain'。
 * acquire／release 要成對：取用時計數 +1，離開畫面時 release；何時真正卸載由實作決定。
 */
import { ImageAsset, SpriteFrame, Texture2D, resources } from 'cc';

export interface MapTextureProvider {
    /** 取得貼圖；載入失敗回 null（不 reject）。 */
    acquire(key: string): Promise<SpriteFrame | null>;
    /** 歸還一次 acquire；對沒取用過的 key 呼叫要安全（忽略）。 */
    release(key: string): void;
}

/** 預設實作：直接 resources.load，只記取用次數，release 不卸載（卸載交給共用載入器）。 */
export class ResourcesMapTextureProvider implements MapTextureProvider {
    private readonly _refs = new Map<string, number>();
    private readonly _frames = new Map<string, SpriteFrame>();

    public acquire(key: string): Promise<SpriteFrame | null> {
        const cached = this._frames.get(key);
        if (cached && cached.isValid) {
            this._refs.set(key, (this._refs.get(key) ?? 0) + 1);
            return Promise.resolve(cached);
        }
        return new Promise((resolve) => {
            resources.load(key, ImageAsset, (err, img) => {
                if (err || !img) {
                    resolve(null);
                    return;
                }
                const tex = new Texture2D();
                tex.image = img;
                const sf = new SpriteFrame();
                sf.texture = tex;
                this._frames.set(key, sf);
                this._refs.set(key, (this._refs.get(key) ?? 0) + 1);
                resolve(sf);
            });
        });
    }

    public release(key: string): void {
        const n = this._refs.get(key) ?? 0;
        if (n <= 1) this._refs.delete(key);
        else this._refs.set(key, n - 1);
    }

    /** 目前取用中的 key 與次數（測試與 QA 用）。 */
    public refCount(key: string): number {
        return this._refs.get(key) ?? 0;
    }
}

let current: MapTextureProvider = new ResourcesMapTextureProvider();

export function getMapTextureProvider(): MapTextureProvider {
    return current;
}

/** 換成共用大圖載入器（或測試替身）。 */
export function setMapTextureProvider(p: MapTextureProvider): void {
    current = p;
}

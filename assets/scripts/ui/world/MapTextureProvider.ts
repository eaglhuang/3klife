/**
 * MapTextureProvider — 天下大地圖取大圖（底圖、州板塊）的介面（PROG-2-12207）。
 *
 * 生活圈正在做共用大圖載入器（離開畫面卸載、LRU、記憶體預算）。天下地圖只依賴本介面，
 * 之後把共用載入器包成 MapTextureProvider 再用 setMapTextureProvider() 換進來即可。
 * 本檔不做 LRU、不管預算；預設實作經資源範圍（ResourceScope）借 ImageAsset。
 *
 * key：resources 內圖片資產的路徑（不含副檔名）；圖片以 ImageAsset 載入並自行包成 SpriteFrame（texture 型 meta 沒有 spriteFrame 子資源），例如 'data/hall-map/han13-terrain'。
 * acquire／release 要成對：取用時計數 +1，離開畫面時 release；何時真正卸載由實作決定。
 */
import { ImageAsset, SpriteFrame, Texture2D } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import type { Lease, ResourceScope } from '../../core/systems/ResourceScope';
import { RefCountedCache } from '../../core/world/RefCountedCache';

export interface MapTextureProvider {
    /** 取得貼圖；載入失敗回 null（不 reject）。 */
    acquire(key: string): Promise<SpriteFrame | null>;
    /** 歸還一次 acquire；對沒取用過的 key 呼叫要安全（忽略）。 */
    release(key: string): void;
}

/**
 * 預設實作：向資源範圍借 ImageAsset，包成 SpriteFrame；引用計數歸 0 就卸載
 * （自建的 SpriteFrame、Texture2D 銷毀，ImageAsset 歸還），關閉大地圖後不再常駐約 4.7 MiB 貼圖。
 * 載入途中被歸還也安全（RefCountedCache 處理）。
 */
interface LoadedMapTexture {
    readonly frame: SpriteFrame;
    readonly texture: Texture2D;
    readonly lease: Lease<ImageAsset>;
}

export class ResourcesMapTextureProvider implements MapTextureProvider {
    private _scope: ResourceScope | null = null;

    /** 範圍第一次借圖時才開；本體常在，借用歸零靠 release */
    public constructor(private readonly _openScope: () => ResourceScope = () => services().resource.scope('MapTextureProvider')) {}

    private readonly _cache = new RefCountedCache<LoadedMapTexture>({
        load: async (key) => {
            const lease = await (this._scope ??= this._openScope()).load<ImageAsset>(key, 'image');
            if (!lease) return null;
            const texture = new Texture2D();
            texture.image = lease.asset;
            const frame = new SpriteFrame();
            frame.texture = texture;
            return { frame, texture, lease };
        },
        dispose: (key, value) => {
            if (value.frame.isValid) value.frame.destroy();
            if (value.texture.isValid) value.texture.destroy();
            value.lease.release();
        },
    });

    public acquire(key: string): Promise<SpriteFrame | null> {
        return this._cache.acquire(key).then((value) => (value ? value.frame : null));
    }

    public release(key: string): void {
        this._cache.release(key);
    }

    /** 目前取用中的 key 與次數（測試與 QA 用）。 */
    public refCount(key: string): number {
        return this._cache.refCount(key);
    }

    /** 這張圖現在是否還在記憶體（QA：開關 5 次後應為 false）。 */
    public isLoaded(key: string): boolean {
        return this._cache.isLoaded(key);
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

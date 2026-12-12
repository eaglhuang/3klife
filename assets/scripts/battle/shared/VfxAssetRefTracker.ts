/**
 * 戰場 VFX 資產引用追蹤器（PROG-2-12223）。
 *
 * 棋盤等元件從 vfx_core bundle／resources 取得 EffectAsset、Texture2D 後，
 * 以 acquire() 登記並 addRef；離場 close() 時對每個登記過的資產 decRef(false)。
 * decRef(false) 只減計數、不自動 releaseAsset：材質可能仍在延後一幀的釋放佇列中引用它，
 * 不能在這裡直接銷毀。計數歸零的資產會留在快取中，交給 releaseUnusedAssets 回收。
 *
 * 同一實例對同一資產只 addRef 一次（Set 去重），確保 addRef／decRef 成對。
 * close() 之後的 acquire() 不再登記，避免非同步載入回來時洩漏引用。
 */
export interface RefCountedAsset {
    addRef(): void;
    decRef(autoRelease?: boolean): unknown;
}

export class VfxAssetRefTracker<T extends RefCountedAsset> {
    private readonly held = new Set<T>();
    private closed = false;

    /** 登記並回傳資產；已關閉時原樣回傳、不計數。 */
    acquire(asset: T): T {
        if (this.closed || this.held.has(asset)) return asset;
        asset.addRef();
        this.held.add(asset);
        return asset;
    }

    get heldCount(): number {
        return this.held.size;
    }

    /** 釋放全部登記的引用並關閉追蹤器。回傳釋放的數量。 */
    close(): number {
        this.closed = true;
        const count = this.held.size;
        for (const asset of this.held) asset.decRef(false);
        this.held.clear();
        return count;
    }
}

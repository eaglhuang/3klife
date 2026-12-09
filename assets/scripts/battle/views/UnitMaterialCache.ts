/**
 * UnitMaterialCache — 戰場單位材質的快取與釋放純邏輯（PROG-2-11276）。
 *
 * 不 import cc，可在 headless 測試直接跑。UnitRenderer 以此管理自己 new 出來的材質：
 * - KeyedMaterialCache：同 key 只建一顆，同類實例共用（例如士兵影子與通用影子）。
 * - OwnedMaterialSet：只釋放「本類自己建的」材質；原始資產材質絕不在此釋放。
 */

/** 任何可銷毀的材質（測試用替身亦符合）。 */
export interface DisposableMaterial {
    destroy(): unknown;
}

/** 依 key 快取材質：第一次取得時建立，之後回傳同一顆。 */
export class KeyedMaterialCache<K, M extends DisposableMaterial> {
    private readonly items = new Map<K, M>();

    constructor(private readonly factory: (key: K) => M) {}

    get(key: K): M {
        const cached = this.items.get(key);
        if (cached) return cached;
        const created = this.factory(key);
        this.items.set(key, created);
        return created;
    }

    has(key: K): boolean {
        return this.items.has(key);
    }

    get size(): number {
        return this.items.size;
    }

    /** 銷毀所有快取材質並清空；之後再取得會重新建立。 */
    disposeAll(): void {
        for (const mat of this.items.values()) mat.destroy();
        this.items.clear();
    }
}

/** 追蹤自建材質。只有曾經 track 過的材質才會被 release 銷毀。 */
export class OwnedMaterialSet<M extends DisposableMaterial> {
    private readonly owned = new Set<M>();

    /** 登記一顆自建材質，回傳原物件方便串接。 */
    track(mat: M): M {
        this.owned.add(mat);
        return mat;
    }

    isOwned(mat: M | null | undefined): boolean {
        return !!mat && this.owned.has(mat);
    }

    /** 若為自建材質則銷毀並移除追蹤；回傳是否真的銷毀了。重複呼叫安全。 */
    release(mat: M | null | undefined): boolean {
        if (!mat || !this.owned.has(mat)) return false;
        this.owned.delete(mat);
        mat.destroy();
        return true;
    }

    /** 釋放傳入清單中屬於自己的材質（外部材質會被略過）。回傳實際銷毀數。 */
    releaseMany(mats: ReadonlyArray<M | null | undefined>): number {
        let count = 0;
        for (const mat of mats) {
            if (this.release(mat)) count++;
        }
        return count;
    }

    get size(): number {
        return this.owned.size;
    }

    releaseAll(): void {
        for (const mat of this.owned) mat.destroy();
        this.owned.clear();
    }
}

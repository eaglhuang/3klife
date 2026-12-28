/**
 * 學府先生補位的延期存讀（本機儲存，不進存檔、不加存檔欄位）— 純函式，不依賴 cc。
 *
 * 本模組不直接碰 sys.localStorage 或任何全域物件；儲存介面由呼叫端注入：
 *   - 正式環境：呼叫端把 localStorage 傳入 createKeyValueStoreFromStorage()
 *   - 測試：用 createMemoryKeyValueStore()
 *
 * 預設 key：ACADEMY_REPLACEMENT_DEFERRED_KEY（與開蒙資料分開的 key，互不共用）。
 * 讀到壞 JSON、非物件、缺欄位或型別不符 → 當沒有延期（回 null），不丟例外。
 */
import type { ReplacementDeferral } from './AcademyReplacementFlow';

/** 學府補位延期的本機儲存 key（與開蒙的任何 key 分開） */
export const ACADEMY_REPLACEMENT_DEFERRED_KEY = 'academy_replacement_deferred_v1' as const;

/** 呼叫端注入的儲存介面（get/set/remove；字串鍵值） */
export interface AcademyReplacementKeyValueStore {
    get(key: string): string | null;
    set(key: string, value: string): void;
    remove(key: string): void;
}

/** 與瀏覽器 localStorage 形狀相容的最小介面（呼叫端傳入，本模組不取全域） */
export interface AcademyReplacementStorageLike {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

/** 把 localStorage 形狀的物件包成注入介面 */
export function createKeyValueStoreFromStorage(storage: AcademyReplacementStorageLike): AcademyReplacementKeyValueStore {
    return {
        get: (key: string) => storage.getItem(key),
        set: (key: string, value: string) => storage.setItem(key, value),
        remove: (key: string) => storage.removeItem(key),
    };
}

/** 記憶體版儲存（測試或無本機儲存時用） */
export function createMemoryKeyValueStore(): AcademyReplacementKeyValueStore & { readonly data: Map<string, string> } {
    const data = new Map<string, string>();
    return {
        data,
        get: (key: string) => (data.has(key) ? (data.get(key) as string) : null),
        set: (key: string, value: string) => { data.set(key, value); },
        remove: (key: string) => { data.delete(key); },
    };
}

/** 解析延期紀錄；任何不合格的輸入都回 null（視為沒有延期）。 */
export function parseAcademyDeferral(raw: unknown): ReplacementDeferral | null {
    if (typeof raw !== 'string') return null;
    let obj: unknown;
    try {
        obj = JSON.parse(raw);
    } catch {
        return null;
    }
    if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return null;
    const o = obj as Record<string, unknown>;
    const teacherId = o.teacherId;
    const deferredUntilRound = o.deferredUntilRound;
    const reminded = o.reminded;
    const pendingBadge = o.pendingBadge;
    if (typeof teacherId !== 'string' || teacherId === '') return null;
    if (typeof deferredUntilRound !== 'number' || !Number.isInteger(deferredUntilRound)) return null;
    if (typeof reminded !== 'boolean') return null;
    if (typeof pendingBadge !== 'boolean') return null;
    return { teacherId, deferredUntilRound, reminded, pendingBadge };
}

/** 讀學府延期；儲存層丟例外或資料不合格都回 null。 */
export function readAcademyDeferral(
    store: AcademyReplacementKeyValueStore,
    key: string = ACADEMY_REPLACEMENT_DEFERRED_KEY,
): ReplacementDeferral | null {
    let raw: string | null;
    try {
        raw = store.get(key);
    } catch {
        return null;
    }
    return parseAcademyDeferral(raw);
}

/**
 * 寫學府延期；傳 null 則移除該 key。
 * 回傳是否成功（儲存層丟例外時回 false，不往外拋）。
 */
export function writeAcademyDeferral(
    store: AcademyReplacementKeyValueStore,
    deferral: ReplacementDeferral | null,
    key: string = ACADEMY_REPLACEMENT_DEFERRED_KEY,
): boolean {
    try {
        if (deferral === null) {
            store.remove(key);
        } else {
            store.set(key, JSON.stringify({
                teacherId: deferral.teacherId,
                deferredUntilRound: deferral.deferredUntilRound,
                reminded: deferral.reminded,
                pendingBadge: deferral.pendingBadge,
            }));
        }
        return true;
    } catch {
        return false;
    }
}

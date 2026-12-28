/**
 * 學府先生補位的延期存讀（本機儲存，不進存檔、不加存檔欄位）— 純函式，不依賴 cc。
 *
 * 本模組不直接碰 sys.localStorage 或任何全域物件；儲存介面由呼叫端注入：
 *   - 正式環境：呼叫端把 localStorage 傳入 createKeyValueStoreFromStorage()
 *   - 測試：用 createMemoryKeyValueStore()
 *
 * 內容是延期小表 AcademyDeferrals（位子編號 → 延期到的回合），JSON 物件字串。上限 ACADEMY_DEFERRAL_MAX 筆。
 * 預設 key：ACADEMY_REPLACEMENT_DEFERRED_KEY（與開蒙資料分開的 key，互不共用）。
 * 讀到壞 JSON、非物件、任一筆值不是整數回合、或鍵為空字串 → 整張表當沒有延期（回 {}），不丟例外。
 * 舊版單筆格式（teacherId／deferredUntilRound…）讀起來因值型別不符，同樣當沒有延期。
 */
import {
    capAcademyDeferrals,
    type AcademyDeferrals,
} from './AcademyReplacementFlow';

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

/** 解析延期小表；任何不合格的輸入都回 {}（視為沒有延期）。 */
export function parseAcademyDeferrals(raw: unknown): AcademyDeferrals {
    if (typeof raw !== 'string') return {};
    let obj: unknown;
    try {
        obj = JSON.parse(raw);
    } catch {
        return {};
    }
    if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return {};
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
        if (key === '') return {};
        if (typeof value !== 'number' || !Number.isInteger(value)) return {};
        out[key] = value;
    }
    return capAcademyDeferrals(out);
}

/** 讀學府延期小表；儲存層丟例外或資料不合格都回 {}。 */
export function readAcademyDeferrals(
    store: AcademyReplacementKeyValueStore,
    key: string = ACADEMY_REPLACEMENT_DEFERRED_KEY,
): AcademyDeferrals {
    let raw: string | null;
    try {
        raw = store.get(key);
    } catch {
        return {};
    }
    return parseAcademyDeferrals(raw);
}

/**
 * 寫學府延期小表；空表則移除該 key。
 * 回傳是否成功（儲存層丟例外時回 false，不往外拋）。
 */
export function writeAcademyDeferrals(
    store: AcademyReplacementKeyValueStore,
    deferrals: AcademyDeferrals,
    key: string = ACADEMY_REPLACEMENT_DEFERRED_KEY,
): boolean {
    try {
        if (Object.keys(deferrals).length === 0) {
            store.remove(key);
        } else {
            store.set(key, JSON.stringify(capAcademyDeferrals(deferrals)));
        }
        return true;
    } catch {
        return false;
    }
}

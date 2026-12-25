// @spec-source → QA 新手存檔入口（總 PM 12/13 核准）；PROG-2-12205
/**
 * QaSaveSlot — QA 隔離存檔槽（純邏輯，不依賴 cc）。
 *
 * 網址帶 ?qaSave=fresh 且是預覽模式時，所有存檔 key 加上 qa-fresh: 前綴，與正式存檔完全分開，
 * 每次載入都從全新的新手局開始（載入時先清掉槽內的主存檔）。非預覽（公開版、正式遊玩）一律不生效，
 * 參數會被忽略，也不會碰到任何 key。
 *
 * 前綴只有這裡一份：IndexedDB 存檔（含學府修業，學府存檔是 player.save 的一個欄位）走 PrefixedStorageAdapter，
 * localStorage 的武將名冊走 qaSaveKey；兩邊用同一個前綴常數。
 *
 * 回到正式存檔：網址拿掉 qaSave 參數即可。正式存檔從頭到尾沒被讀寫。
 */
import { DataStorageAdapter, type StorageQueryFilter, type StorageStats } from './DataStorageAdapter';

export const QA_SAVE_PARAM = 'qaSave';
export const QA_SAVE_FRESH_VALUE = 'fresh';
export const QA_SAVE_FRESH_PREFIX = 'qa-fresh:';

/** 主存檔 key（與 PlayerSaveService 的 PLAYER_SAVE_KEY 相同；這裡不 import，避免核心存檔服務被拉進來） */
const MAIN_SAVE_KEY = 'player.save';

/** 判斷要用的 key 前綴：預覽模式且 ?qaSave=fresh 才回前綴，其餘一律空字串（＝正式存檔）。 */
export function resolveQaSavePrefix(isPreview: boolean, search: string | null | undefined): string {
    if (isPreview !== true || !search) return '';
    try {
        return new URLSearchParams(search).get(QA_SAVE_PARAM) === QA_SAVE_FRESH_VALUE ? QA_SAVE_FRESH_PREFIX : '';
    } catch {
        return '';
    }
}

/** 加前綴；沒有前綴原樣回傳。 */
export function qaSaveKey(key: string, prefix: string): string {
    return prefix ? prefix + key : key;
}

/**
 * 把所有 key 加上前綴的儲存後端包裝。第一次 init 時先刪掉槽內主存檔，保證從新手局開始。
 * clear() 不轉發：隔離槽不能清到正式資料，這裡刻意不做事。
 */
export class PrefixedStorageAdapter extends DataStorageAdapter {
    readonly adapterName: string;
    private _fresh = false;

    constructor(private readonly _inner: DataStorageAdapter, private readonly _prefix: string) {
        super();
        this.adapterName = `${_inner.adapterName}+${_prefix}`;
    }

    async init(): Promise<void> {
        await this._inner.init();
        if (this._fresh) return;
        this._fresh = true;
        await this._inner.delete(qaSaveKey(MAIN_SAVE_KEY, this._prefix));
        // 主檔不見時會讀備份，備份也要清掉才是新手局
        await this._inner.delete(qaSaveKey(`${MAIN_SAVE_KEY}.bak`, this._prefix));
    }

    get<T>(key: string): Promise<T | null> { return this._inner.get<T>(qaSaveKey(key, this._prefix)); }
    set<T>(key: string, value: T): Promise<void> { return this._inner.set(qaSaveKey(key, this._prefix), value); }
    delete(key: string): Promise<void> { return this._inner.delete(qaSaveKey(key, this._prefix)); }
    override setIfMatches(guardKey: string, matches: (current: unknown) => boolean, entries: ReadonlyArray<readonly [string, unknown]>): Promise<boolean> {
        return this._inner.setIfMatches(qaSaveKey(guardKey, this._prefix), matches, entries.map(([key, value]) => [qaSaveKey(key, this._prefix), value] as const));
    }
    async clear(): Promise<void> { /* 隔離槽不清整個後端，避免連正式存檔一起清掉 */ }
    query<T>(storeName: string, filters: StorageQueryFilter[], limit?: number, offset?: number): Promise<T[]> {
        return this._inner.query<T>(storeName, filters, limit, offset);
    }
    getStorageStats(): Promise<StorageStats> { return this._inner.getStorageStats(); }
    dispose(): Promise<void> { return this._inner.dispose(); }
}

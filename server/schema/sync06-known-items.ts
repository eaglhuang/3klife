// @spec-source → 同步API規格書.md §3 /sync/delta、§7 步驟 5；PROG-2-10957 後續（未知品項拒收）
/**
 * sync06-known-items — /sync/delta 經濟欄位的「合法品項 id」白名單（純 TS，不連資料庫）
 *
 * 來源：server/schema/sync06-known-product-item-ids.json（由成品表 market-goods 與 itemIdPrefix 算出，
 * 與客戶端 knownProductItemIds 同規則；伺服器不依賴 assets/scripts 引擎模組）。
 *
 * 檢查範圍（與 sync06-economy-nested 的根段落相同，只看 add／replace）：
 *   - marketListings：每筆掛單的 itemId。
 *   - generalProductStock：武將→品項→數量 三層表的品項 key。
 *
 * 退回策略：
 *   - 清單為空或缺檔（設定缺失）→ 寬鬆退回：不擋任何正常存檔，只在載入時記一次警告。
 *   - 清單正常時，未知品項拒收（由 validateSyncPatchPaths 回 400）。
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
import knownItemConfig = require('./sync06-known-product-item-ids.json');

export interface KnownItemConfigShape {
    itemIds?: unknown;
}

/** 由 JSON 內容取出品項 id 集合；格式不符或為空回傳 null（代表寬鬆退回）。 */
export function parseKnownItemIds(raw: unknown): ReadonlySet<string> | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const list = (raw as KnownItemConfigShape).itemIds;
    if (!Array.isArray(list)) return null;
    const ids = list.filter((id): id is string => typeof id === 'string' && id !== '');
    return ids.length > 0 ? new Set(ids) : null;
}

export const KNOWN_PRODUCT_ITEM_IDS: ReadonlySet<string> | null = (() => {
    const parsed = parseKnownItemIds(knownItemConfig);
    if (parsed === null) {
        console.warn('[sync06-known-items] 合法品項清單為空或缺失，未知品項檢查已寬鬆退回（不擋存檔）。');
    }
    return parsed;
})();

function isPlainObject(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * 檢查單一 patch 的品項 id 是否都在合法清單內；不適用或全部合法回 null，否則回說明。
 * segments 為已解碼的 JSON Pointer 段；known 為 null 時直接放行（寬鬆退回）。
 */
export function checkKnownItemIds(
    segments: readonly string[],
    op: string,
    value: unknown,
    known: ReadonlySet<string> | null = KNOWN_PRODUCT_ITEM_IDS,
): string | null {
    if (known === null || op === 'remove') return null;
    const root = segments[0];

    if (root === 'marketListings') {
        if (segments.length === 1 && Array.isArray(value)) {
            for (const entry of value) {
                if (isPlainObject(entry) && typeof entry.itemId === 'string' && !known.has(entry.itemId)) {
                    return 'listing references an unknown item id.';
                }
            }
        } else if (segments.length === 2 && isPlainObject(value)) {
            if (typeof value.itemId === 'string' && !known.has(value.itemId)) {
                return 'listing references an unknown item id.';
            }
        }
        return null;
    }

    if (root === 'generalProductStock') {
        if (segments.length === 1 && isPlainObject(value)) {
            for (const table of Object.values(value)) {
                if (!isPlainObject(table)) continue;
                for (const itemId of Object.keys(table)) {
                    if (!known.has(itemId)) return 'product stock references an unknown item id.';
                }
            }
        } else if (segments.length === 2 && isPlainObject(value)) {
            for (const itemId of Object.keys(value)) {
                if (!known.has(itemId)) return 'product stock references an unknown item id.';
            }
        } else if (segments.length === 3 && !known.has(segments[2])) {
            return 'product stock references an unknown item id.';
        }
    }
    return null;
}

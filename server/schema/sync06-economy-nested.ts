// @spec-source → 同步API規格書.md §3 /sync/delta、§7 步驟 5；PROG-2-10957（承接 PROG-2-10949 客戶端讀檔修復）
/**
 * sync06-economy-nested — /sync/delta 經濟巢狀欄位的值檢查（純函式，不連資料庫）
 *
 * 只檢查 add／replace 的 value，且 path 的根段落在 ECONOMY_NESTED_ROOTS 內：
 *   - 數字必須有限、非負、不超過 MAX_AMOUNT；數量（count 鍵，或 generalProductStock 下的數字）
 *     必須為整數且不超過 MAX_COUNT。
 *   - marketListings：整表長度 ≤ MAX_LISTINGS；單筆掛單（整表或 /marketListings/N）需有字串 id／sellerId／itemId，
 *     count 為正整數，unitPriceGold 為非負數。
 *   - 巢狀深度超過 MAX_DEPTH 一律拒絕（防止過深結構）。
 *
 * 約束：
 *   - 伺服器不依賴 assets/scripts，規則與客戶端 EconomySaveGuard 同向但獨立實作。
 *   - 未知品項拒收未做：伺服器沒有品項表（需要時另開卡注入）。
 */

export const ECONOMY_NESTED_ROOTS: readonly string[] = ['economy', 'marketListings', 'generalProductStock', 'lifeSkills'];

export const MAX_AMOUNT = 1_000_000_000;
export const MAX_COUNT = 100_000;
export const MAX_LISTINGS = 500;
export const MAX_DEPTH = 8;

const ROOT_SET = new Set(ECONOMY_NESTED_ROOTS);
const LIFE_SKILLS_OWN_KEYS = new Set(['lifeWorks', '__practiceQuota', '__workQuota']);

function isPlainObject(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function checkNumber(value: number, isCount: boolean): string | null {
    if (!Number.isFinite(value)) return 'contains a non-finite number.';
    if (value < 0) return 'contains a negative amount.';
    if (isCount) {
        if (!Number.isInteger(value)) return 'contains a non-integer count.';
        if (value > MAX_COUNT) return 'count exceeds the allowed cap.';
        return null;
    }
    if (value > MAX_AMOUNT) return 'amount exceeds the allowed cap.';
    return null;
}

/** 遞迴掃描 value；key 為該值所在的欄位名，countCtx 表示此值是數量。 */
function scanValue(value: unknown, key: string, rootKey: string, countCtx: boolean, depth: number): string | null {
    if (depth > MAX_DEPTH) return 'nests too deeply.';
    if (typeof value === 'number') {
        return checkNumber(value, countCtx || key === 'count');
    }
    if (Array.isArray(value)) {
        for (const item of value) {
            const issue = scanValue(item, key, rootKey, countCtx, depth + 1);
            if (issue !== null) return issue;
        }
        return null;
    }
    if (isPlainObject(value)) {
        for (const [childKey, child] of Object.entries(value)) {
            const childCount = rootKey === 'generalProductStock' && depth >= 1 ? true : countCtx;
            const issue = scanValue(child, childKey, rootKey, childCount, depth + 1);
            if (issue !== null) return issue;
        }
    }
    return null;
}

function checkListing(entry: unknown): string | null {
    if (!isPlainObject(entry)) return 'listing must be an object.';
    if (typeof entry.id !== 'string' || entry.id === '') return 'listing id must be a non-empty string.';
    if (typeof entry.sellerId !== 'string') return 'listing sellerId must be a string.';
    if (typeof entry.itemId !== 'string') return 'listing itemId must be a string.';
    if (typeof entry.count !== 'number' || !Number.isInteger(entry.count) || entry.count < 1 || entry.count > MAX_COUNT) {
        return 'listing count must be a positive integer within the cap.';
    }
    if (entry.unitPriceGold !== undefined) {
        if (typeof entry.unitPriceGold !== 'number' || !Number.isFinite(entry.unitPriceGold) || entry.unitPriceGold < 0 || entry.unitPriceGold > MAX_AMOUNT) {
            return 'listing unitPriceGold must be a non-negative amount within the cap.';
        }
    }
    return null;
}

/**
 * 檢查單一 patch 寫入經濟巢狀根欄位的值。
 * segments 為已解碼的 JSON Pointer 段（segments[0] 為頂層欄位）；非經濟根欄位或 remove 一律回 null。
 */
export function validateEconomyNestedPatch(segments: readonly string[], op: string, value: unknown): string | null {
    const rootKey = segments[0];
    if (op === 'remove' || !ROOT_SET.has(rootKey)) return null;

    if (rootKey === 'marketListings') {
        if (segments.length === 1) {
            if (!Array.isArray(value)) return 'marketListings must be an array.';
            if (value.length > MAX_LISTINGS) return 'marketListings exceeds the allowed length.';
            for (const entry of value) {
                const issue = checkListing(entry);
                if (issue !== null) return issue;
            }
        } else if (segments.length === 2) {
            const issue = checkListing(value);
            if (issue !== null) return issue;
        }
    }

    if (rootKey === 'lifeSkills') {
        // lifeWorks 帳本、__practiceQuota 與 __workQuota 由各自的解析器驗證，這裡不掃描（與客戶端 EconomySaveGuard 一致）。
        if (segments.length >= 2 && LIFE_SKILLS_OWN_KEYS.has(segments[1])) return null;
        if (segments.length === 1 && isPlainObject(value)) {
            const filtered: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(value)) {
                if (!LIFE_SKILLS_OWN_KEYS.has(k)) filtered[k] = v;
            }
            value = filtered;
        }
    }

    const leafKey = segments.length > 1 ? segments[segments.length - 1] : rootKey;
    const countCtx = rootKey === 'generalProductStock' && segments.length >= 3;
    return scanValue(value, leafKey, rootKey, countCtx, 0);
}

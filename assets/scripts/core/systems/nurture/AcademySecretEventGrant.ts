// @spec-source → 學府培育機制拆解_賽馬娘對照.md §5 裁定 5（奧義只能事件取得，不能用點數買，PM 暫定 12/07）
/**
 * AcademySecretEventGrant — 奧義只能由事件取得（純邏輯，不依賴 cc）。
 *
 * PM 暫定 12/07：
 * - 奧義不能用學識點購買（purchaseTactic 之外的購買路徑也不允許）。
 * - 奧義不在學府結業自動取得（結業只給 tier1 免費戰法）。
 * - 傳承師／道場的奧義取得由傳承系統另行處理，本檔不接受 INHERIT_MASTER 來源。
 * - 只有 source 為 'EVENT' 才能給予奧義。
 *
 * 本檔不寫存檔、不接 UI；奧義清單由呼叫端傳入（來源為 academy-tactic-tiers.json 的 secretTacticIds）。
 */

/** 奧義取得來源。只有 'EVENT' 會被接受。 */
export type SecretGrantSource = 'EVENT' | 'PURCHASE' | 'GRADUATION' | 'INHERIT_MASTER';

export type SecretGrantResult =
    | { ok: true; learned: Set<string> }
    | { ok: false; reason: 'not-secret' | 'already-learned' | 'not-allowed-source' };

/** 判斷 id 是否為奧義。 */
export function isSecretTactic(id: string, secretIds: readonly string[]): boolean {
    return secretIds.includes(id);
}

/**
 * 以事件給予奧義。
 * 檢查順序：非奧義 → 來源不允許 → 已學會。通過時回傳新的 Set，不改傳入的 learned。
 * 非奧義 id 本函式不處理，回 'not-secret'。
 * 注意：此順序是刻意的。來源不允許的判定排在「已學會」之前，因此即使奧義已學會，
 * 非 EVENT 來源的呼叫仍回報 'not-allowed-source'，不會被誤判為已學會而掩蓋來源違規。
 */
export function grantSecretByEvent(
    learned: ReadonlySet<string>,
    id: string,
    secretIds: readonly string[],
    source: SecretGrantSource,
): SecretGrantResult {
    if (!isSecretTactic(id, secretIds)) {
        return { ok: false, reason: 'not-secret' };
    }
    if (source !== 'EVENT') {
        return { ok: false, reason: 'not-allowed-source' };
    }
    if (learned.has(id)) {
        return { ok: false, reason: 'already-learned' };
    }
    const next = new Set(learned);
    next.add(id);
    return { ok: true, learned: next };
}

/**
 * 回傳購買池中混入的奧義 id（依池內順序），供測試與 PM 檢查用。不丟錯。
 * 池內無奧義時回空陣列。
 */
export function listSecretIdsInPool(
    pool: readonly string[],
    secretIds: readonly string[],
): string[] {
    return pool.filter((id) => isSecretTactic(id, secretIds));
}

// @spec-source → 共用框架總綱規格書 (doc_spec_1182) §5.2 本機 adapter；PROG-2-11173、PROG-2-11664
/**
 * GachaLegacyStorage — 轉蛋錢包與保底表的「舊版 localStorage」讀寫，只供一次性遷移使用。
 *
 * 舊版（PROG-2-0337／0338 之前）把錢包與保底存在 localStorage。現在兩者都走存檔（GachaSaveStore）。
 * 本模組是唯一保留舊鍵的地方：服務只在存檔沒有資料時讀一次，遷入存檔後呼叫 clear* 清掉舊鍵。
 * 純讀寫，不含任何錢包或保底邏輯；正規化由 LocalGachaService 處理。
 * 這是客戶端專用（import cc）：PROG-2-11664 從 core/api/localserver 移到 core/api/clientstorage，讓命令處理器目錄可被伺服器引用（doc_spec_1617 §2.2）。
 */
import { sys } from 'cc';

/** 舊版錢包鍵（只用於遷移） */
export const LEGACY_GACHA_WALLET_KEY = 'ucuf.gacha.wallet.v1';
/** 舊版保底鍵（只用於遷移） */
export const LEGACY_GACHA_PITY_KEY = 'ucuf.gacha.pity.v1';

/** 讀取舊錢包原始值（已 JSON.parse）；沒有或壞掉回 null */
export function readLegacyGachaWallet(): unknown {
    return readLegacyJson(LEGACY_GACHA_WALLET_KEY);
}

/** 讀取舊保底原始值（已 JSON.parse）；沒有或壞掉回 null */
export function readLegacyGachaPity(): unknown {
    return readLegacyJson(LEGACY_GACHA_PITY_KEY);
}

/** 遷移完成後清除舊錢包鍵；清不掉也無妨，存檔已有資料就不會再讀 */
export function clearLegacyGachaWallet(): void {
    clearLegacyKey(LEGACY_GACHA_WALLET_KEY);
}

/** 遷移完成後清除舊保底鍵；清不掉也無妨，存檔已有資料就不會再讀 */
export function clearLegacyGachaPity(): void {
    clearLegacyKey(LEGACY_GACHA_PITY_KEY);
}

function readLegacyJson(key: string): unknown {
    try {
        const stored = sys.localStorage.getItem(key);
        return stored ? JSON.parse(stored) : null;
    } catch {
        return null;
    }
}

function clearLegacyKey(key: string): void {
    try {
        sys.localStorage.removeItem(key);
    } catch {
        // 清不掉也無妨：下次讀取時存檔已有資料，不會再遷移
    }
}

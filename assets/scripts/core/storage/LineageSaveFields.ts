/**
 * 1.2.0 新增的傳承／道場存檔欄位：型別與「讀檔保留」工具（純邏輯，不依賴 cc）
 *
 * 欄位：lineageCardInventory（傳承卡庫存）、lineageTickets（抽券）、lineageGachaPity（傳承卡池保底）、
 * dojoVisitLog（道場今日拜訪次數與重置日）。遊戲端尚未接上這些狀態，所以讀檔時原樣保留，存檔時寫回，
 * 避免存一次就被丟掉。預設值由 PlayerSaveMigrations.migrateSaveTo120 補。
 */

export interface LineageSaveFields {
    lineageCardInventory?: Record<string, { star: number; count: number }>;
    lineageTickets?: number;
    lineageGachaPity?: { pity: number; ceiling: number };
    dojoVisitLog?: { day: string; visits: Record<string, number> };
}

const KEYS = ['lineageCardInventory', 'lineageTickets', 'lineageGachaPity', 'dojoVisitLog'] as const;

/** 從存檔取出 1.2.0 欄位（只取存在且不是 undefined 的），其餘忽略 */
export function pickLineageSaveFields(source: object): LineageSaveFields {
    const src = source as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of KEYS) {
        if (src[key] !== undefined) out[key] = src[key];
    }
    return out as LineageSaveFields;
}

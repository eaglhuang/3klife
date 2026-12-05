// @spec-source → 熱更新與版本控制規格書.md (doc_tech_0012) §二.1 版本比對與本機遷移流程（PROG-2-1720）
/**
 * PlayerSaveMigrations — 玩家存檔的遷移步驟登錄表與讀檔遷移入口（純邏輯，不依賴 cc）
 *
 * 規格 §二.1：讀檔發現 Save_Version 過舊時，依序往上執行各版的 Migration，
 * 全部完成後把 Save_Version 標成最新。之後新增欄位或改結構時，在 PLAYER_SAVE_MIGRATIONS
 * 加一步並提升 SAVE_VERSION_LATEST，讀檔就會自動升級舊存檔。
 *
 * Unity 對照：像 FormerlySerializedAs + 自訂 ISerializationCallbackReceiver，
 * 舊資料在反序列化前先整理成新結構。
 */
import { runSemverMigrations, SAVE_VERSION_LATEST, SaveVersionString, SemverMigrationStep } from './SaveVersion';
import { migrateGeneralProwessScale } from '../systems/nurture/ProwessScale';

/**
 * 1.0.0 → 1.1.0：傳承系統批 0 一次性舊存檔遷移（PROG-2-10360）
 * - 舊父母（fatherId / motherId / parentIds）改當傳承師（mentorIds）
 * - 舊世家（clanId / clanName / nobleHouse）改師門（shimenId / shimenName）
 * - 刪 originalSurname 前先回填至 surname，再刪除 originalSurname
 */
function migrateLineageRecord(record: Record<string, unknown>): void {
    // 1. 刪 originalSurname 前先遷移回 surname（姓氏回歸自家）
    if (typeof record.originalSurname === 'string' && record.originalSurname.length > 0) {
        record.surname = record.originalSurname;
    }
    delete record.originalSurname;

    // 2. 舊父母改當傳承師（mentorIds）
    const existingMentors = Array.isArray(record.mentorIds)
        ? record.mentorIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
        : [];
    const mentorSet = new Set<string>(existingMentors);
    if (typeof record.fatherId === 'string' && record.fatherId.length > 0) {
        mentorSet.add(record.fatherId);
    }
    if (typeof record.motherId === 'string' && record.motherId.length > 0) {
        mentorSet.add(record.motherId);
    }
    if (Array.isArray(record.parentIds)) {
        for (const pid of record.parentIds) {
            if (typeof pid === 'string' && pid.length > 0) {
                mentorSet.add(pid);
            }
        }
    }
    if (mentorSet.size > 0) {
        record.mentorIds = Array.from(mentorSet);
    }

    // 3. 舊世家改師門
    if (record.clanId !== undefined && record.shimenId === undefined) {
        record.shimenId = record.clanId;
    }
    if (record.clanName !== undefined && record.shimenName === undefined) {
        record.shimenName = record.clanName;
    }
    if (record.nobleHouse !== undefined && record.shimenName === undefined) {
        record.shimenName = record.nobleHouse;
    }
    delete record.clanId;
    delete record.clanName;
    delete record.nobleHouse;
}

/** 逐筆複製並遷移陣列內的物件紀錄；非陣列回傳 undefined（不動原值） */
function migrateRecordList(list: unknown): unknown[] | undefined {
    if (!Array.isArray(list)) return undefined;
    return list.map((item) => {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
            const copy = { ...(item as Record<string, unknown>) };
            migrateLineageRecord(copy);
            return copy;
        }
        return item;
    });
}

export function migrateLineageToShimen110(raw: Record<string, unknown>): Record<string, unknown> {
    const next: Record<string, unknown> = { ...raw };
    migrateLineageRecord(next);

    if (next.clans !== undefined && next.shimens === undefined) {
        next.shimens = next.clans;
    }
    delete next.clans;

    // 名冊（roster，即 PlayerSaveSnapshot.roster）是武將主資料，舊血緣欄位都在這裡；generals／children 為更早期的鍵名
    const listKeys = ['roster', 'generals', 'children', 'nurtureSessions'] as const;
    for (const key of listKeys) {
        const migrated = migrateRecordList(next[key]);
        if (migrated !== undefined) next[key] = migrated;
    }

    // 培育（nurture.sessions／graduationRecords）內也夾帶舊血緣欄位，要跟著遷移
    const nurture = next.nurture;
    if (nurture && typeof nurture === 'object' && !Array.isArray(nurture)) {
        const nurtureCopy = { ...(nurture as Record<string, unknown>) };
        for (const key of ['sessions', 'graduationRecords'] as const) {
            const migrated = migrateRecordList(nurtureCopy[key]);
            if (migrated !== undefined) nurtureCopy[key] = migrated;
        }
        next.nurture = nurtureCopy;
    }

    return next;
}

/**
 * 遞迴複製存檔，凡是帶 dualLayerStats 的物件（武將紀錄）都做實力層遷移。
 * 名冊之外還有俘虜監獄（prison.pending／prisoners）等地方夾帶武將紀錄，都要一起遷；
 * 培育會話的 prowess（純數字表、沒有 dualLayerStats）不符合條件，保持原值。
 */
function migrateGeneralRecordsDeep(node: unknown): unknown {
    if (Array.isArray(node)) return node.map(migrateGeneralRecordsDeep);
    if (!node || typeof node !== 'object') return node;
    const copy: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
        copy[key] = migrateGeneralRecordsDeep(value);
    }
    if (copy.dualLayerStats && typeof copy.dualLayerStats === 'object') {
        migrateGeneralProwessScale(copy);
    }
    return copy;
}

/**
 * 1.1.0 → 1.2.0：實力層改新刻度（PROG-2-10779，12/04 PM 數值裁定）
 * 全存檔中每筆武將紀錄（有 dualLayerStats 者）都遷移；每筆記 prowessScaleVersion，重跑不會再變（冪等）。
 */
export function migrateProwessScale120(raw: Record<string, unknown>): Record<string, unknown> {
    return migrateGeneralRecordsDeep(raw) as Record<string, unknown>;
}

/** 依版號由舊到新排列的遷移步驟 */
export const PLAYER_SAVE_MIGRATIONS: readonly SemverMigrationStep<Record<string, unknown>>[] = [
    {
        from: '1.0.0',
        to: '1.1.0',
        migrate: migrateLineageToShimen110,
    },
    {
        from: '1.1.0',
        to: '1.2.0',
        migrate: migrateProwessScale120,
    },
];

/**
 * 讀檔前把原始存檔升級到 latest，回傳已蓋上新版號的資料。
 * 版號等於或新於 latest 時原樣回傳（不降版）；缺少可接的步驟時拋錯，交給讀檔的備份回復流程處理。
 *
 * PROG-2-10423：#2898 曾把漏轉的存檔直接標成 1.1.0，版號檢查會跳過遷移，所以血緣舊欄位清掃
 * 不能只掛在步驟上。最後再對結果掃一次舊欄位（migrateLineageToShimen110 冪等，已遷移過的存檔不變）。
 */
export function migratePlayerSaveRaw(
    raw: Record<string, unknown>,
    steps: readonly SemverMigrationStep<Record<string, unknown>>[] = PLAYER_SAVE_MIGRATIONS,
    latest: SaveVersionString = SAVE_VERSION_LATEST,
): Record<string, unknown> {
    const upgraded = runSemverMigrations(raw, steps, latest).data;
    return migrateLineageToShimen110(upgraded);
}

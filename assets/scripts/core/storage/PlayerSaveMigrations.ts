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
import { compareSemver, runSemverMigrations, SAVE_VERSION_LATEST, SaveVersionString, SemverMigrationStep, saveVersionOf } from './SaveVersion';
import { migrateTallyTemplateAliases } from './TallyIdAliasMigration';
import { readTeacherGratitude } from '../systems/nurture/AcademyTeacherGratitude';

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
 * 師恩搬家（PROG-2-11744 後續）：#3986 曾把師恩存在學府紀錄（academy.teacherGratitude），
 * 結業時學府紀錄會被清掉，師恩跟著消失。現在改存武將身上的 academyTeacherGratitude（道場傳承資料）。
 * 舊存檔的學府紀錄若還帶著師恩，搬到對應武將（武將已有師恩則不覆蓋），再從學府紀錄移除。冪等。
 */
export function migrateAcademyTeacherGratitude(raw: Record<string, unknown>): Record<string, unknown> {
    const academy = raw.academy;
    if (!academy || typeof academy !== 'object' || Array.isArray(academy)) return raw;
    const academyRec = academy as Record<string, unknown>;
    if (!('teacherGratitude' in academyRec)) return raw;
    const { teacherGratitude, ...academyRest } = academyRec;
    const next: Record<string, unknown> = { ...raw, academy: academyRest };
    const gratitude = readTeacherGratitude(teacherGratitude);
    const committed = academyRec.committed as { childId?: unknown } | null | undefined;
    const childId = committed && typeof committed.childId === 'string' ? committed.childId : '';
    if (!gratitude || !childId || !Array.isArray(raw.roster)) return next;
    next.roster = raw.roster.map((g) => {
        if (!g || typeof g !== 'object' || (g as Record<string, unknown>).id !== childId) return g;
        if (readTeacherGratitude((g as Record<string, unknown>).academyTeacherGratitude)) return g;
        return { ...(g as Record<string, unknown>), academyTeacherGratitude: gratitude };
    });
    return next;
}

/**
 * 1.1.0 → 1.2.0：只補「已確定要新增」的欄位，缺欄位讀入補預設（PM 12/18 裁定）。
 *   - lineageCardInventory：傳承卡庫存 cardId → {star,count}，預設空物件（來源＝傳承卡系統）。
 *   - lineageGachaPity：共用轉蛋保底若已存（gachaPity 非空）就複用、不新增；沒有才補 {pity:0,ceiling:0}（來源＝共用轉蛋）。
 *   - lineageTickets：任務成就抽券數，預設 0（來源＝任務／獎勵系統）。
 *   - dojoVisitLog：道場今日拜訪次數 { day 重置日, visits 道場 id → 今日已拜訪 }，預設 { day: '', visits: {} }。
 * 已存在的欄位一律不覆寫；其餘新欄位各自走自己的升版。
 */
export function migrateSaveTo120(raw: Record<string, unknown>): Record<string, unknown> {
    const next: Record<string, unknown> = { ...raw };
    if (next.lineageCardInventory === undefined) next.lineageCardInventory = {};
    if (next.lineageTickets === undefined) next.lineageTickets = 0;
    const sharedPity = next.gachaPity;
    const hasSharedPity = !!sharedPity && typeof sharedPity === 'object' && !Array.isArray(sharedPity) && Object.keys(sharedPity as object).length > 0;
    if (!hasSharedPity && next.lineageGachaPity === undefined) next.lineageGachaPity = { pity: 0, ceiling: 0 };
    if (next.dojoVisitLog === undefined) next.dojoVisitLog = { day: '', visits: {} };
    return next;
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
        migrate: migrateSaveTo120,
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
    // PROG-2-10864：虎符舊 id（tiger-tally-jiao-ji）同樣每次讀檔掃一次，不升版號（見 TallyIdAliasMigration）
    return migrateAcademyTeacherGratitude(migrateTallyTemplateAliases(migrateLineageToShimen110(upgraded)));
}

/**
 * 升版前備份（PM 12/18 裁定 (b) 升級版）：讀到低於最新版的存檔時，先把升版前的原始存檔另存一份。
 * 獨立鍵 `player.save.pre-upgrade`，只留一份；標明來源版本與目標版本。
 * 舊版客戶端若之後寫回而丟掉新欄位，可由 PlayerSaveService.restorePreUpgradeBackup 還原。
 */
export const PLAYER_SAVE_PRE_UPGRADE_SUFFIX = '.pre-upgrade';

export interface PreUpgradeBackup {
    readonly sourceVersion: SaveVersionString;
    readonly targetVersion: SaveVersionString;
    /** 備份寫入時間（ISO 字串），只供辨識 */
    readonly backedUpAt: string;
    readonly snapshot: Record<string, unknown>;
}

/** 版號低於 latest 時回傳備份內容（淺拷貝），已是最新版則回傳 null（不需要備份） */
export function buildPreUpgradeBackup(
    raw: Record<string, unknown>,
    backedUpAt: string,
    latest: SaveVersionString = SAVE_VERSION_LATEST,
): PreUpgradeBackup | null {
    const sourceVersion = saveVersionOf(raw);
    if (compareSemver(sourceVersion, latest) >= 0) return null;
    return { sourceVersion, targetVersion: latest, backedUpAt, snapshot: { ...raw } };
}

/** 形狀檢查：讀回的鍵值是否為合法的升版前備份（格式不符視為無效，不拿來還原） */
export function isPreUpgradeBackup(value: unknown): value is PreUpgradeBackup {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const rec = value as Record<string, unknown>;
    if (typeof rec.sourceVersion !== 'string' || typeof rec.targetVersion !== 'string' || typeof rec.backedUpAt !== 'string') return false;
    return !!rec.snapshot && typeof rec.snapshot === 'object' && !Array.isArray(rec.snapshot);
}

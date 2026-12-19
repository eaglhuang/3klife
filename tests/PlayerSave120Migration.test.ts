/**
 * PlayerSave 1.1.0 → 1.2.0 遷移（PM 12/18 裁定：只收已確定要新增的欄位，缺欄位讀入補預設）
 *
 * 涵蓋：lineageCardInventory 預設空物件、lineageTickets 預設 0、lineageGachaPity 只在共用保底不存在時補、
 * 已存在的值不覆寫、遷移冪等。
 */
import { assert, TestSuite } from './TestRunner';
import { migratePlayerSaveRaw, migrateSaveTo120 } from '../assets/scripts/core/storage/PlayerSaveMigrations';
import { SAVE_VERSION_LATEST } from '../assets/scripts/core/storage/SaveVersion';
import { pickLineageSaveFields } from '../assets/scripts/core/storage/LineageSaveFields';
import { PLAYER_SAVE_MIGRATIONS } from '../assets/scripts/core/storage/PlayerSaveMigrations';
import { runSemverMigrations } from '../assets/scripts/core/storage/SaveVersion';

export function createPlayerSave120MigrationSuite(): TestSuite {
    const suite = new TestSuite('PlayerSave 1.2.0 遷移（傳承卡庫存／抽券／轉蛋保底）');

    suite.test('1.1.0 舊檔讀入：補 lineageCardInventory={}、lineageTickets=0、無共用保底時補 lineageGachaPity', () => {
        const migrated = migratePlayerSaveRaw({ saveVersion: '1.1.0', gold: 10 });
        assert.equals(SAVE_VERSION_LATEST, migrated.saveVersion as string);
        assert.equals(JSON.stringify({}), JSON.stringify(migrated.lineageCardInventory));
        assert.equals(0, migrated.lineageTickets as number);
        assert.equals(JSON.stringify({ pity: 0, ceiling: 0 }), JSON.stringify(migrated.lineageGachaPity));
    });

    suite.test('共用轉蛋保底已存在（gachaPity 非空）：複用，不新增 lineageGachaPity', () => {
        const migrated = migrateSaveTo120({ saveVersion: '1.1.0', gachaPity: { pool_a: { pullCount: 7 } } });
        assert.equals(undefined, migrated.lineageGachaPity, '不應新增 lineageGachaPity');
        assert.equals(JSON.stringify({ pool_a: { pullCount: 7 } }), JSON.stringify(migrated.gachaPity));
    });

    suite.test('已存在的新欄位不覆寫', () => {
        const migrated = migrateSaveTo120({
            saveVersion: '1.1.0',
            lineageTickets: 3,
            lineageCardInventory: { 'card-x': { star: 2, count: 1 } },
            lineageGachaPity: { pity: 5, ceiling: 9 },
        });
        assert.equals(3, migrated.lineageTickets as number);
        assert.equals(JSON.stringify({ 'card-x': { star: 2, count: 1 } }), JSON.stringify(migrated.lineageCardInventory));
        assert.equals(JSON.stringify({ pity: 5, ceiling: 9 }), JSON.stringify(migrated.lineageGachaPity));
    });

    suite.test('遷移冪等：已升到最新版的存檔再跑一次不改內容', () => {
        const once = migratePlayerSaveRaw({ saveVersion: '1.1.0', gold: 10 });
        assert.equals(JSON.stringify(once), JSON.stringify(migratePlayerSaveRaw(once)));
    });

    suite.test('道場拜訪欄位：舊 1.1 檔補 dojoVisitLog={day:"",visits:{}}，既有值不覆寫', () => {
        const fresh = migratePlayerSaveRaw({ saveVersion: '1.1.0' });
        assert.equals(JSON.stringify({ day: '', visits: {} }), JSON.stringify(fresh.dojoVisitLog));
        const kept = migrateSaveTo120({ saveVersion: '1.1.0', dojoVisitLog: { day: '2026-12-18', visits: { d1: 2 } } });
        assert.equals(JSON.stringify({ day: '2026-12-18', visits: { d1: 2 } }), JSON.stringify(kept.dojoVisitLog));
    });

    suite.test('舊 1.1 檔遷移後原有欄位不變（gold、roster 等不被刪改）', () => {
        const raw = { saveVersion: '1.1.0', gold: 123, roster: [{ id: 'g1' }] };
        const migrated = migratePlayerSaveRaw({ ...raw });
        assert.equals(123, migrated.gold as number);
        assert.equals(JSON.stringify(raw.roster), JSON.stringify(migrated.roster));
    });

    suite.test('pickLineageSaveFields：只取存在的 1.2.0 欄位，round-trip 後值不變', () => {
        const migrated = migratePlayerSaveRaw({ saveVersion: '1.1.0' });
        const picked = pickLineageSaveFields({ ...migrated, unrelated: 1 });
        assert.equals(JSON.stringify(migrated.lineageCardInventory), JSON.stringify(picked.lineageCardInventory));
        assert.equals(migrated.lineageTickets as number, picked.lineageTickets as number);
        assert.equals(JSON.stringify(migrated.dojoVisitLog), JSON.stringify(picked.dojoVisitLog));
        assert.equals(undefined, (picked as Record<string, unknown>).unrelated);
        assert.equals(JSON.stringify({}), JSON.stringify(pickLineageSaveFields({ gold: 1 })));
    });

    suite.test('舊版（1.1 程式）讀 1.2.0 存檔：不拋錯、版號保留 1.2.0、1.2.0 欄位原樣保留', () => {
        // 模擬 1.1 版 loader：只認到 1.1.0 的遷移步驟，最新版號為 1.1.0
        const oldSteps = PLAYER_SAVE_MIGRATIONS.filter((st) => st.to === '1.1.0' || st.to === '1.0.0');
        const v12 = {
            saveVersion: '1.2.0', schemaVersion: 1, gold: 500,
            lineageCardInventory: { c1: { star: 3, count: 2 } }, lineageTickets: 4,
            lineageGachaPity: { pity: 5, ceiling: 80 }, dojoVisitLog: { day: '2026-12-18', visits: { d1: 1 } },
        };
        const result = runSemverMigrations({ ...v12 }, oldSteps as never, '1.1.0');
        assert.equals('1.2.0', result.version);
        assert.equals(0, result.applied.length);
        assert.equals(500, result.data.gold as number);
        assert.equals(JSON.stringify(v12.lineageCardInventory), JSON.stringify(result.data.lineageCardInventory));
        assert.equals(4, result.data.lineageTickets as number);
        assert.equals(JSON.stringify(v12.dojoVisitLog), JSON.stringify(result.data.dojoVisitLog));
    });

    return suite;
}

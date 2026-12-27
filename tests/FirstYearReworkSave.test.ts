// PROG-2-12715：存檔選填欄位 firstYearRework（使用者 12/27 21:16「好，照做並寄信」；總PM 12/27 22:10）
/**
 * 鎖住：
 * - 讀檔只認 true；false、字串、數字、缺欄都當作沒有，不讓整份存檔失敗。
 * - 差異上傳白名單有這個欄位、型別 boolean（白名單與存檔型別一致由 ServerSchemaSync06 鎖）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { TestSuite, assert } from './TestRunner';
import { validatePlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { SYNC_PATCH_ROOT_KEYS, SYNC_ROOT_KEY_KINDS } from '../server/schema/sync06-patch-whitelist';

export function createFirstYearReworkSaveSuite(): TestSuite {
    const suite = new TestSuite('FirstYearReworkSave');
    const base = (): Record<string, unknown> => ({ ...(new GameSession().createSnapshot() as unknown as Record<string, unknown>) });
    const read = (v: unknown): unknown => (validatePlayerSaveSnapshot({ ...base(), firstYearRework: v }) as unknown as Record<string, unknown>).firstYearRework;

    suite.test('讀檔保留 true', () => {
        assert.equals(true, read(true));
    });

    suite.test('只認 true：其他值與缺欄都當作沒有', () => {
        for (const bad of [false, 'true', 1, null, {}]) assert.equals(undefined, read(bad), JSON.stringify(bad));
        assert.equals(undefined, (validatePlayerSaveSnapshot(base()) as unknown as Record<string, unknown>).firstYearRework, '舊檔沒有這欄');
    });

    suite.test('差異上傳白名單有這個欄位，型別 boolean', () => {
        assert.isTrue(SYNC_PATCH_ROOT_KEYS.indexOf('firstYearRework') >= 0, '白名單');
        assert.equals('boolean', SYNC_ROOT_KEY_KINDS.firstYearRework);
    });

    return suite;
}

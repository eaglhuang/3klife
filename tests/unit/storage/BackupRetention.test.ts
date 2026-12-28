/** 備份保留純邏輯：挑刪、手動滿額訊號、低空間警告、說明文字（PROG-2-12787） */
import { assert, TestSuite } from '../../TestRunner';
import {
    BACKUP_RETENTION_ENABLED, BACKUP_RETENTION_MAX, BackupEntry, backupPageNote, lowStorageWarning,
    pickBackupsToRemove, planNewBackup,
} from '../../../assets/scripts/core/storage/BackupRetention';

function auto(id: string, savedAtMs: number): BackupEntry {
    return { id, savedAtMs, sizeBytes: 100, kind: 'auto' };
}

function manual(id: string, savedAtMs: number): BackupEntry {
    return { id, savedAtMs, sizeBytes: 100, kind: 'manual' };
}

const MB = 1024 * 1024;

export function createBackupRetentionSuite(): TestSuite {
    const suite = new TestSuite('BackupRetention (備份保留純邏輯)');

    suite.test('開關預設關閉；上限為 3', () => {
        assert.equals(false, BACKUP_RETENTION_ENABLED);
        assert.equals(3, BACKUP_RETENTION_MAX);
    });

    suite.test('自動 3 份以內不刪', () => {
        const entries = [auto('a1', 1), auto('a2', 2), auto('a3', 3)];
        assert.lengthEquals(0, pickBackupsToRemove(entries, null));
    });

    suite.test('自動第 4 份 → 刪最舊的那一份', () => {
        const entries = [auto('a4', 4), auto('a1', 1), auto('a3', 3), auto('a2', 2)];
        assert.equals('a1', pickBackupsToRemove(entries, null).join(','));
    });

    suite.test('protectedId 超出名額時不刪', () => {
        const entries = [auto('a4', 4), auto('a3', 3), auto('a2', 2), auto('a1', 1)];
        assert.lengthEquals(0, pickBackupsToRemove(entries, 'a1'));
    });

    suite.test('protectedId 超出名額時，只刪其他超額者', () => {
        const entries = [auto('a5', 5), auto('a4', 4), auto('a3', 3), auto('a2', 2), auto('a1', 1)];
        assert.equals('a2', pickBackupsToRemove(entries, 'a1').join(','));
    });

    suite.test('5 份刪 2 份，依由舊到新排列', () => {
        const entries = [auto('a2', 2), auto('a5', 5), auto('a1', 1), auto('a4', 4), auto('a3', 3)];
        assert.equals('a1,a2', pickBackupsToRemove(entries, null).join(','));
    });

    suite.test('輸入陣列未被改動（內容與順序皆同）', () => {
        const entries = [auto('a2', 2), auto('a5', 5), auto('a1', 1), auto('a4', 4), auto('a3', 3)];
        const before = JSON.stringify(entries);
        pickBackupsToRemove(entries, 'a1');
        planNewBackup(entries, 'auto', null);
        assert.equals(before, JSON.stringify(entries));
    });

    suite.test('手動備份永不被自動刪除（手動比自動舊也不碰）', () => {
        const entries = [manual('m1', 0), manual('m2', 0), auto('a4', 4), auto('a3', 3), auto('a2', 2), auto('a1', 1)];
        assert.equals('a1', pickBackupsToRemove(entries, null).join(','));
    });

    suite.test('手動滿 3 份時 pickBackupsToRemove 不刪手動', () => {
        const entries = [manual('m1', 1), manual('m2', 2), manual('m3', 3)];
        assert.lengthEquals(0, pickBackupsToRemove(entries, null));
    });

    suite.test('自動 3 份時新增自動：刪最舊自動，手動一份都不動', () => {
        const entries = [auto('a3', 3), auto('a2', 2), auto('a1', 1), manual('m1', 0), manual('m2', 0)];
        const plan = planNewBackup(entries, 'auto', null);
        assert.equals('a1', plan.removeIds.join(','));
        assert.equals(false, plan.needsUserChoice);
    });

    suite.test('自動僅 2 份時新增自動：不刪', () => {
        const entries = [auto('a2', 2), auto('a1', 1), manual('m1', 0)];
        const plan = planNewBackup(entries, 'auto', null);
        assert.lengthEquals(0, plan.removeIds);
        assert.equals(false, plan.needsUserChoice);
    });

    suite.test('手動已滿 3 份時新增手動：needsUserChoice 為 true，不刪任何檔', () => {
        const entries = [manual('m1', 1), manual('m2', 2), manual('m3', 3), auto('a1', 1)];
        const plan = planNewBackup(entries, 'manual', null);
        assert.equals(true, plan.needsUserChoice);
        assert.lengthEquals(0, plan.removeIds);
    });

    suite.test('手動未滿（2 份）時新增手動：不刪、不需選擇', () => {
        const entries = [manual('m1', 1), manual('m2', 2), auto('a1', 1)];
        const plan = planNewBackup(entries, 'manual', null);
        assert.equals(false, plan.needsUserChoice);
        assert.lengthEquals(0, plan.removeIds);
    });

    suite.test('lowStorageWarning 剛好等於 margin 為 false', () => {
        assert.equals(false, lowStorageWarning(10 * MB, 5 * MB));
        assert.equals(false, lowStorageWarning(5 * MB + 1024, 0, 5 * MB + 1024));
    });

    suite.test('lowStorageWarning 低於 margin 1 byte 為 true', () => {
        assert.equals(true, lowStorageWarning(10 * MB - 1, 5 * MB));
    });

    suite.test('lowStorageWarning 高於 margin 為 false；預設 margin 為 5 MB', () => {
        assert.equals(false, lowStorageWarning(100 * MB, 1 * MB));
        assert.equals(true, lowStorageWarning(5 * MB, 1));
    });

    suite.test('lowStorageWarning 非有限數字視為 true', () => {
        assert.equals(true, lowStorageWarning(NaN, 0));
        assert.equals(true, lowStorageWarning(Infinity, 0));
        assert.equals(true, lowStorageWarning(100 * MB, NaN));
        assert.equals(true, lowStorageWarning(100 * MB, -Infinity));
    });

    suite.test('backupPageNote 文字含「3」', () => {
        assert.equals('最多保留 3 份', backupPageNote());
        assert.contains(backupPageNote(), '3');
    });

    return suite;
}

/** 備份頁列表純邏輯：排序、標籤、說明與滿額文字、暫代資料來源（PROG-2-12787） */
import { assert, TestSuite } from '../../TestRunner';
import { BACKUP_RETENTION_MAX, BackupEntry } from '../../../assets/scripts/core/storage/BackupRetention';
import {
    BACKUP_PAGE_NOTE, backupFullChoiceText, buildBackupRows, formatBackupLabel, loadBackupEntries,
} from '../../../assets/scripts/ui/core/SaveBackupListModel';

function entry(id: string, savedAtMs: number, kind: 'auto' | 'manual'): BackupEntry {
    return { id, savedAtMs, sizeBytes: 100, kind };
}

export function createSaveBackupListModelSuite(): TestSuite {
    const suite = new TestSuite('SaveBackupListModel (備份頁列表純邏輯)');

    suite.test('排序：依 savedAtMs 由新到舊', () => {
        const rows = buildBackupRows([entry('a', 1, 'auto'), entry('c', 3, 'manual'), entry('b', 2, 'auto')]);
        assert.equals('c,b,a', rows.map((r) => r.id).join(','));
    });

    suite.test('排序不變更輸入陣列', () => {
        const input = [entry('a', 1, 'auto'), entry('b', 2, 'auto')];
        buildBackupRows(input);
        assert.equals('a,b', input.map((e) => e.id).join(','));
    });

    suite.test('空陣列 → 空列表', () => {
        assert.lengthEquals(0, buildBackupRows([]));
    });

    suite.test('kindText：auto 為「自動」、manual 為「手動」', () => {
        const rows = buildBackupRows([entry('a', 2, 'auto'), entry('m', 1, 'manual')]);
        assert.equals('自動', rows[0].kindText);
        assert.equals('手動', rows[1].kindText);
    });

    suite.test('label：本地時間 YYYY-MM-DD HH:mm（補零）', () => {
        const ms = new Date(2026, 0, 2, 3, 4).getTime();
        assert.equals('2026-01-02 03:04', formatBackupLabel(ms));
        const rows = buildBackupRows([entry('a', ms, 'auto')]);
        assert.equals('2026-01-02 03:04', rows[0].label);
    });

    suite.test('列資料只含 id、label、kindText', () => {
        const rows = buildBackupRows([entry('x', new Date(2026, 5, 10, 12, 30).getTime(), 'manual')]);
        assert.equals('x', rows[0].id);
        assert.equals('2026-06-10 12:30', rows[0].label);
        assert.equals('手動', rows[0].kindText);
    });

    suite.test('頂部說明：最多保留 3 份（取自 BACKUP_RETENTION_MAX）', () => {
        assert.equals(3, BACKUP_RETENTION_MAX);
        assert.equals('最多保留 3 份', BACKUP_PAGE_NOTE);
    });

    suite.test('手動已滿文字：已滿 3 份，請選一份換掉', () => {
        assert.equals('已滿 3 份，請選一份換掉', backupFullChoiceText());
    });

    suite.test('暫代：loadBackupEntries 目前回傳空陣列', () => {
        assert.lengthEquals(0, loadBackupEntries());
    });

    return suite;
}

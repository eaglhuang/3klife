/** 存檔狀態列純邏輯：文字、橘點、按鈕文字（PROG-2-12787） */
import { assert, TestSuite } from '../../TestRunner';
import {
    SAVE_STATUS_BACKUP_OFFLINE_HINT, SAVE_STATUS_BUTTON_LABEL, SAVE_STATUS_ROW_ENABLED, saveStatusHasDot, saveStatusText,
} from '../../../assets/scripts/ui/coreux/SaveStatusModel';

export function createSaveStatusModelSuite(): TestSuite {
    const suite = new TestSuite('SaveStatusModel (存檔狀態列純邏輯)');

    suite.test('開關預設關閉', () => {
        assert.equals(false, SAVE_STATUS_ROW_ENABLED);
    });

    suite.test('synced 0 分鐘 → 「已備份到雲端：剛剛」', () => {
        assert.equals('已備份到雲端：剛剛', saveStatusText({ kind: 'synced', minutesAgo: 0 }));
    });

    suite.test('synced 37 分鐘 → 「已備份到雲端：37 分鐘前」', () => {
        assert.equals('已備份到雲端：37 分鐘前', saveStatusText({ kind: 'synced', minutesAgo: 37 }));
    });

    suite.test('synced 負數視為 0 → 剛剛', () => {
        assert.equals('已備份到雲端：剛剛', saveStatusText({ kind: 'synced', minutesAgo: -5 }));
    });

    suite.test('synced 小數無條件捨去（37.9 → 37；0.7 → 剛剛）', () => {
        assert.equals('已備份到雲端：37 分鐘前', saveStatusText({ kind: 'synced', minutesAgo: 37.9 }));
        assert.equals('已備份到雲端：剛剛', saveStatusText({ kind: 'synced', minutesAgo: 0.7 }));
    });

    suite.test('pending → 「有新進度，等網路」', () => {
        assert.equals('有新進度，等網路', saveStatusText({ kind: 'pending' }));
    });

    suite.test('offline_queued → 「已排隊，一連上網就送」', () => {
        assert.equals('已排隊，一連上網就送', saveStatusText({ kind: 'offline_queued' }));
    });

    suite.test('橘點：pending 為 true', () => {
        assert.equals(true, saveStatusHasDot({ kind: 'pending' }));
    });

    suite.test('橘點：offline_queued 為 true', () => {
        assert.equals(true, saveStatusHasDot({ kind: 'offline_queued' }));
    });

    suite.test('橘點：synced 為 false', () => {
        assert.equals(false, saveStatusHasDot({ kind: 'synced', minutesAgo: 3 }));
    });

    suite.test('按鈕文字為「立即備份」；離線提示與 offline_queued 文字一致', () => {
        assert.equals('立即備份', SAVE_STATUS_BUTTON_LABEL);
        assert.equals('已排隊，一連上網就送', SAVE_STATUS_BACKUP_OFFLINE_HINT);
        assert.equals(saveStatusText({ kind: 'offline_queued' }), SAVE_STATUS_BACKUP_OFFLINE_HINT);
    });

    return suite;
}

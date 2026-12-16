import assert from 'node:assert/strict';
import { migrateHonorWallSaveSlice } from '../assets/scripts/core/systems/HonorWallModel';
import {
    HONOR_WALL_ENTRY_LABEL,
    HONOR_WALL_ENTRY_PREVIEW_HINT,
    honorWallEntryView,
    shouldShowNetworkStatus,
} from '../assets/scripts/ui/core/LobbyEntryController';
import { TestSuite } from './TestRunner';

export function createLobbyEntryControllerSuite(): TestSuite {
    const suite = new TestSuite('LobbyEntryController');

    suite.test('榮譽牆入口：第一年尚無榮譽紀錄時顯示白話預告', () => {
        const view = honorWallEntryView(migrateHonorWallSaveSlice(null));
        assert.equal(view.label, HONOR_WALL_ENTRY_LABEL);
        assert.equal(view.hint, HONOR_WALL_ENTRY_PREVIEW_HINT);
        assert.equal(view.hint, '年底典禮會在這裡掛上你的名字');
    });

    suite.test('榮譽牆入口：已有榮譽紀錄時不顯示預告', () => {
        const slice = migrateHonorWallSaveSlice({
            honorWallRecords: [{ year: 1 } as never],
            currentYearSnapshot: null,
        });
        const view = honorWallEntryView(slice);
        assert.equal(view.hint, null);
        assert.equal(view.label, HONOR_WALL_ENTRY_LABEL);
    });

    suite.test('網路狀態指示器：單機模式（未設定同步伺服器）不顯示', () => {
        assert.equal(shouldShowNetworkStatus(false), false);
    });

    suite.test('網路狀態指示器：線上模式（已設定同步伺服器）才顯示', () => {
        assert.equal(shouldShowNetworkStatus(true), true);
    });

    return suite;
}

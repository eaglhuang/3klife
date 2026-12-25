/**
 * SortiePresetSave.test.ts — 編制預設存檔與畫面接線（PROG-2-0784）
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { normalizeSortiePresets } from '../assets/scripts/core/services/PlayerSaveService';

export function createSortiePresetSaveSuite(): TestSuite {
    const suite = new TestSuite('SortiePresetSave (編制預設存檔與畫面 PROG-2-0784)');

    suite.test('舊存檔沒有 sortiePresets 欄位：讀回為空', () => {
        assert.equals(0, Object.keys(normalizeSortiePresets(undefined)).length);
        assert.equals(0, Object.keys(normalizeSortiePresets('bad')).length);
    });

    suite.test('讀回時丟棄格式錯誤的條目，保留正確的', () => {
        const out = normalizeSortiePresets({
            'cao-cao': { strategistUid: 'xun-yu', deputyUid: null },
            'bad': 'x',
            'half': { strategistUid: 3, deputyUid: 'cao-ren' },
        });
        assert.equals('xun-yu', out['cao-cao'].strategistUid);
        assert.equals(undefined, out.bad);
        assert.equals(null, out.half.strategistUid);
        assert.equals('cao-ren', out.half.deputyUid);
    });

    suite.test('存檔快照會帶上編制預設，且與 session 內容一致', () => {
        const session = new GameSession(3);
        session.setSortiePresets({ 'cao-cao': { strategistUid: 'xun-yu', deputyUid: 'cao-ren' } });
        const snapshot = session.createSnapshot();
        assert.equals('xun-yu', snapshot.sortiePresets?.['cao-cao'].strategistUid);
        assert.equals('cao-ren', snapshot.sortiePresets?.['cao-cao'].deputyUid);
    });

    return suite;
}

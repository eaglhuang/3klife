// PROG-2-12715：存檔選填欄位 lastBattleClaimId（使用者 12/27 16:33「加，只開草稿」；總PM 12/27 18:20、18:50）
/**
 * 鎖住：
 * - 讀檔保留合法字串（1～64 字），其他（非字串、空字串、太長）當作沒有，不讓整份存檔失敗。
 * - B 級分片自己一片 battle_claim，mirror。
 * - 差異上傳白名單有這個欄位、型別 string（白名單與存檔型別完全一致由 ServerSchemaSync06 鎖）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { TestSuite, assert } from './TestRunner';
import { validatePlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { B_FIXED_SLICES, bSliceOwnership, splitBSave } from '../assets/scripts/shared/api/BSaveSlicer';
import { SYNC_PATCH_ROOT_KEYS, SYNC_ROOT_KEY_KINDS } from '../server/schema/sync06-patch-whitelist';

export function createLastBattleClaimIdSaveSuite(): TestSuite {
    const suite = new TestSuite('LastBattleClaimIdSave');
    const base = (): Record<string, unknown> => ({ ...(new GameSession().createSnapshot() as unknown as Record<string, unknown>) });
    const read = (v: unknown): unknown => (validatePlayerSaveSnapshot({ ...base(), lastBattleClaimId: v }) as unknown as Record<string, unknown>).lastBattleClaimId;

    suite.test('讀檔保留合法的最後一場戰鬥編號', () => {
        assert.equals('battle-2026-0001', read('battle-2026-0001'));
        assert.equals('x'.repeat(64), read('x'.repeat(64)));
    });

    suite.test('不合法的值當作沒有，整份存檔照讀', () => {
        for (const bad of [42, '', 'x'.repeat(65), null, { id: 'a' }]) assert.equals(undefined, read(bad), JSON.stringify(bad));
        assert.equals(undefined, (validatePlayerSaveSnapshot(base()) as unknown as Record<string, unknown>).lastBattleClaimId, '舊檔沒有這欄');
    });

    suite.test('分片：自己一片 battle_claim，mirror', () => {
        assert.equals('lastBattleClaimId', (B_FIXED_SLICES.battle_claim ?? []).join(','));
        assert.equals('mirror', bSliceOwnership('battle_claim'));
        const s = splitBSave({ lastBattleClaimId: 'b1' }).slices.find((x) => x.key === 'battle_claim');
        assert.equals(JSON.stringify({ lastBattleClaimId: 'b1' }), JSON.stringify(s?.data));
    });

    suite.test('差異上傳白名單有這個欄位，型別 string', () => {
        assert.isTrue(SYNC_PATCH_ROOT_KEYS.indexOf('lastBattleClaimId') >= 0, '白名單');
        assert.equals('string', SYNC_ROOT_KEY_KINDS.lastBattleClaimId);
    });

    return suite;
}

// PROG-2-12719：存檔選填欄位 worldCityOwners 的伺服器白名單（總PM 12/28 00:00；使用者 12/27 23:52「好」）
/**
 * 鎖住：
 * - 差異上傳與整份上傳：格式對（"W1:" 加 1～256 字元）就收。
 *   以大地圖組 WorldCityOwnerCode 為準（總PM 12/28 13:00 裁定）：城只會往後加、短字串尾端照開局表，所以不鎖死 61 城。
 * - 沒有內容、太長、版本碼不是 W1、不是字串、含控制字元：擋。
 * - 沒有這欄：照常。
 * 先寫測試再實作（使用者 2026-12-13 規則）。客戶端寫入由大地圖組做。
 */
import { TestSuite, assert } from './TestRunner';
import { validateSyncFullSaveKeys, validateSyncPatchValues, SYNC_ROOT_KEY_KINDS } from '../server/schema/sync06-patch-whitelist';
import { B_FIXED_SLICES, bSliceOwnership, splitBSave } from '../assets/scripts/shared/api/BSaveSlicer';

const OK = 'W1:' + 'a'.repeat(61);
const SHORT = 'W1:' + 'a'.repeat(10);
const GROWN = 'W1:' + 'a'.repeat(80);
const patch = (value: unknown) => [{ op: 'replace', path: '/worldCityOwners', value }];

export function createWorldCityOwnersWhitelistSuite(): TestSuite {
    const suite = new TestSuite('WorldCityOwnersWhitelist');

    suite.test('格式對：差異上傳與整份上傳都收', () => {
        assert.equals('string', SYNC_ROOT_KEY_KINDS.worldCityOwners);
        assert.equals(null, validateSyncPatchValues(patch(OK)));
        assert.equals(null, validateSyncFullSaveKeys({ savedAt: 'x', worldCityOwners: OK }));
        for (const v of [SHORT, GROWN]) {
            assert.equals(null, validateSyncPatchValues(patch(v)), `差異 ${v.length}`);
            assert.equals(null, validateSyncFullSaveKeys({ savedAt: 'x', worldCityOwners: v }), `整份 ${v.length}`);
        }
    });

    suite.test('沒有內容、太長、版本碼、型別、控制字元不對：擋', () => {
        for (const bad of ['W1:', 'W1:' + 'a'.repeat(257), 'W2:' + 'a'.repeat(61), 42, 'W1:' + 'a'.repeat(60) + '\n']) {
            assert.isTrue(validateSyncPatchValues(patch(bad)) !== null, `差異 ${JSON.stringify(bad)}`);
            assert.isTrue(validateSyncFullSaveKeys({ savedAt: 'x', worldCityOwners: bad }) !== null, `整份 ${JSON.stringify(bad)}`);
        }
    });

    suite.test('沒有這欄照常；清空（null）也照收', () => {
        assert.equals(null, validateSyncFullSaveKeys({ savedAt: 'x' }));
        assert.equals(null, validateSyncPatchValues([{ op: 'remove', path: '/worldCityOwners' }]));
        assert.equals(null, validateSyncPatchValues(patch(null)));
    });

    suite.test('伺服器分片：自己一片 world_city_owners，mirror（總PM 12/28 02:00）', () => {
        assert.equals('worldCityOwners', (B_FIXED_SLICES.world_city_owners ?? []).join(','));
        assert.equals('mirror', bSliceOwnership('world_city_owners'));
        const s = splitBSave({ worldCityOwners: OK }).slices.find((x) => x.key === 'world_city_owners');
        assert.equals(JSON.stringify({ worldCityOwners: OK }), JSON.stringify(s?.data));
    });

    return suite;
}

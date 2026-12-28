// PROG-2-12721：存檔選填欄位 lifeThrow（總PM 12/28 05:24、13:00；使用者 12/29 04:04「欄位也同意」）
/**
 * 鎖住：
 * - 欄位形狀：{ ledger, duelSeason, duelByGeneral, lightInjury }（總PM 12/28 01:40 信）。
 * - 沒用到就不寫：全空回 undefined，存檔不帶這欄。
 * - 整包上限 4KB：超過就整欄不收（客戶端讀回與伺服器白名單一致）。
 * - 輕傷能跨存檔保留：寫進去、讀回來還在。
 * - 伺服器白名單收 lifeThrow（object），整份與差異上傳都擋超過 4KB；分片自己一片 life_throw（mirror）。
 * - SAVE_VERSION 不變。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { TestSuite, assert } from './TestRunner';
import { LIFE_THROW_SAVE_MAX_BYTES, normalizeLifeThrowSave } from '../assets/scripts/core/life/throw/LifeThrowSave';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { SAVE_VERSION_LATEST } from '../assets/scripts/core/storage/SaveVersion';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { SYNC_ROOT_KEY_KINDS, validateSyncFullSaveKeys, validateSyncPatchValues, SYNC_ROOT_BYTE_LIMITS } from '../server/schema/sync06-patch-whitelist';
import { B_FIXED_SLICES, bSliceOwnership } from '../assets/scripts/shared/api/BSaveSlicer';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

const ledger = { day: 3, season: 1, throwsToday: 2, subject: { a: 1 }, pair: {}, zone: {}, eventDay: {}, eventSeason: {}, eventLast: {}, romanceDay: 0, duelDay: 3, matchSeason: 0 };
const full = { ledger, duelSeason: 5, duelByGeneral: { 'guan-yu': 5 }, lightInjury: { 'zhang-fei': 6 } };
const bytes = (v: unknown): number => new TextEncoder().encode(JSON.stringify(v)).length;

export function createLifeThrowSaveSuite(): TestSuite {
    const suite = new TestSuite('LifeThrowSave');

    suite.test('沒用到就不寫：空的、壞的、沒有都回 undefined', () => {
        assert.equals(undefined, normalizeLifeThrowSave(undefined));
        assert.equals(undefined, normalizeLifeThrowSave(null));
        assert.equals(undefined, normalizeLifeThrowSave('x'));
        assert.equals(undefined, normalizeLifeThrowSave({ duelSeason: 0, duelByGeneral: {}, lightInjury: {} }));
    });

    suite.test('形狀對就留；壞的子欄位丟掉（數字以外、負數）', () => {
        const out = normalizeLifeThrowSave({ ...full, duelByGeneral: { 'guan-yu': 5, bad: 'x', neg: -1 }, lightInjury: { 'zhang-fei': 6, x: Number.NaN } });
        assert.equals(JSON.stringify({ ledger, duelSeason: 5, duelByGeneral: { 'guan-yu': 5 }, lightInjury: { 'zhang-fei': 6 } }), JSON.stringify(out));
    });

    suite.test('超過 4KB 整欄不收', () => {
        assert.equals(4096, LIFE_THROW_SAVE_MAX_BYTES);
        const big: Record<string, number> = {};
        for (let i = 0; i < 400; i++) big[`general-${i}`] = 1;
        const huge = { ...full, lightInjury: big };
        assert.isTrue(bytes(huge) > 4096);
        assert.equals(undefined, normalizeLifeThrowSave(huge));
    });

    suite.test('輕傷跨存檔保留；空的不寫進存檔；SAVE_VERSION 不變', async () => {
        const before = SAVE_VERSION_LATEST;
        const service = new PlayerSaveService(new MemoryStorageAdapter());
        const session = new GameSession(5);
        session.setRosterStore(new InMemoryRosterStore());
        const base = session.createSnapshot();
        await service.save({ ...base, lifeThrow: full } as never);
        const back = (await service.load()) as unknown as { lifeThrow?: typeof full };
        assert.equals(6, back.lifeThrow?.lightInjury['zhang-fei']);
        await service.save({ ...base, lifeThrow: { duelSeason: 0, duelByGeneral: {}, lightInjury: {} } } as never);
        const empty = (await service.load()) as unknown as Record<string, unknown>;
        assert.isTrue(!('lifeThrow' in empty), '空的不寫');
        assert.equals('1.3.0', before);
        assert.equals(before, SAVE_VERSION_LATEST);
    });

    suite.test('伺服器白名單：object、4KB 上限（整份與差異），分片 life_throw mirror', () => {
        assert.equals('object', SYNC_ROOT_KEY_KINDS.lifeThrow);
        assert.equals(LIFE_THROW_SAVE_MAX_BYTES, SYNC_ROOT_BYTE_LIMITS.lifeThrow);
        assert.equals(null, validateSyncFullSaveKeys({ savedAt: 'x', lifeThrow: full }));
        assert.equals(null, validateSyncPatchValues([{ op: 'replace', path: '/lifeThrow', value: full }]));
        const big: Record<string, number> = {};
        for (let i = 0; i < 400; i++) big[`general-${i}`] = 1;
        const huge = { ...full, lightInjury: big };
        assert.isTrue(validateSyncFullSaveKeys({ savedAt: 'x', lifeThrow: huge }) !== null, '整份太大');
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/lifeThrow', value: huge }]) !== null, '差異太大');
        assert.equals('lifeThrow', (B_FIXED_SLICES.life_throw ?? []).join(','));
        assert.equals('mirror', bSliceOwnership('life_throw'));
    });

    return suite;
}

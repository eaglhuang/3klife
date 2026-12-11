/**
 * PlayerSaveExport.test.ts — 玩家手動匯出／匯入存檔檔（PROG-2-11150）
 *
 * 檢查：匯出→清空→匯入後存檔深比對相同；校驗碼錯誤、版本過新、格式錯、內容壞都被拒絕且不覆蓋現檔；
 * 主檔損壞時載入走備份並回報 recovered；匯入前的有效主檔留在備份槽。
 */
import { TestSuite, assert } from './TestRunner';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import {
    PlayerSaveService,
    PLAYER_SAVE_KEY,
    PLAYER_SAVE_BACKUP_SUFFIX,
    PLAYER_SAVE_SCHEMA_VERSION,
    createPlayerSaveSnapshot,
} from '../assets/scripts/core/services/PlayerSaveService';
import {
    SAVE_EXPORT_FORMAT,
    SAVE_EXPORT_VERSION,
    decodeSaveExport,
    encodeSaveExport,
    exportSave,
    importSave,
    saveChecksum,
    type SaveExportPort,
} from '../assets/scripts/core/services/PlayerSaveExport';
import { createInitialGameTimeState } from '../assets/scripts/core/systems/GameClock';

function snapshotWith(stageId: string) {
    return createPlayerSaveSnapshot(createInitialGameTimeState(), [], new Date(0), undefined, [], null, 1, undefined, 0, undefined, 0, [stageId]);
}

function portOf(service: PlayerSaveService): SaveExportPort {
    return {
        load: async () => ({ snapshot: await service.load(), recoveredFromBackup: service.lastLoadRecoveredFromBackup() }),
        save: (snapshot) => service.save(snapshot),
    };
}

export function createPlayerSaveExportSuite(): TestSuite {
    const suite = new TestSuite('PlayerSaveExport (玩家匯出／匯入存檔 PROG-2-11150)');

    suite.test('匯出→清空→匯入：存檔深比對相同', async () => {
        const service = new PlayerSaveService(new MemoryStorageAdapter());
        await service.save(snapshotWith('encounter-007'));
        const before = await service.load();
        const text = await exportSave(portOf(service));
        assert.isTrue(typeof text === 'string');
        await service.clear();
        assert.equals(null, await service.load());
        const result = await importSave(portOf(service), text);
        assert.isTrue(result.ok);
        assert.equals(JSON.stringify(before), JSON.stringify(await service.load()));
    });

    suite.test('沒有存檔時匯出回傳 null', async () => {
        const service = new PlayerSaveService(new MemoryStorageAdapter());
        assert.equals(null, await exportSave(portOf(service)));
    });

    suite.test('校驗碼錯誤：拒絕且不覆蓋現檔', async () => {
        const service = new PlayerSaveService(new MemoryStorageAdapter());
        await service.save(snapshotWith('encounter-001'));
        const text = encodeSaveExport(snapshotWith('encounter-999'));
        const env = JSON.parse(text);
        env.payload = env.payload.replace('encounter-999', 'encounter-998');
        const result = await importSave(portOf(service), JSON.stringify(env));
        assert.isFalse(result.ok);
        assert.equals('BAD_CHECKSUM', (result as { reason: string }).reason);
        assert.equals('encounter-001', (await service.load())!.clearedStageIds![0]);
    });

    suite.test('版本過新（匯出版本或存檔版本）：拒絕且不覆蓋現檔', async () => {
        const service = new PlayerSaveService(new MemoryStorageAdapter());
        await service.save(snapshotWith('encounter-001'));
        const base = JSON.parse(encodeSaveExport(snapshotWith('encounter-999')));
        const newerExport = { ...base, exportVersion: SAVE_EXPORT_VERSION + 1 };
        const newerSchema = { ...base, schemaVersion: PLAYER_SAVE_SCHEMA_VERSION + 1 };
        for (const env of [newerExport, newerSchema]) {
            const result = await importSave(portOf(service), JSON.stringify(env));
            assert.isFalse(result.ok);
            assert.equals('TOO_NEW', (result as { reason: string }).reason);
        }
        assert.equals('encounter-001', (await service.load())!.clearedStageIds![0]);
    });

    suite.test('壞檔：空字串、非 JSON、格式不符、內容壞掉都被拒絕且不覆蓋現檔', async () => {
        const service = new PlayerSaveService(new MemoryStorageAdapter());
        await service.save(snapshotWith('encounter-001'));
        const badPayload = JSON.stringify({ broken: true });
        const cases: Array<[unknown, string]> = [
            ['', 'EMPTY'],
            [null, 'EMPTY'],
            ['not json {', 'NOT_JSON'],
            ['[1,2]', 'BAD_FORMAT'],
            [JSON.stringify({ format: 'other', payload: 'x' }), 'BAD_FORMAT'],
            [JSON.stringify({
                format: SAVE_EXPORT_FORMAT, exportVersion: SAVE_EXPORT_VERSION, schemaVersion: PLAYER_SAVE_SCHEMA_VERSION,
                savedAt: 'x', checksum: saveChecksum(badPayload), payload: badPayload,
            }), 'INVALID_SAVE'],
            [JSON.stringify(snapshotWith('encounter-999')), 'BAD_FORMAT'],
        ];
        for (const [input, reason] of cases) {
            const result = await importSave(portOf(service), input);
            assert.isFalse(result.ok);
            assert.equals(reason, (result as { reason: string }).reason);
        }
        assert.equals('encounter-001', (await service.load())!.clearedStageIds![0]);
    });

    suite.test('decode 只驗證不寫入', () => {
        const ok = decodeSaveExport(encodeSaveExport(snapshotWith('encounter-005')));
        assert.isTrue(ok.ok);
    });

    suite.test('匯入前的有效主檔留在備份槽', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        await service.save(snapshotWith('encounter-001'));
        const result = await importSave(portOf(service), encodeSaveExport(snapshotWith('encounter-002')));
        assert.isTrue(result.ok);
        const backup = await adapter.get<any>(`${PLAYER_SAVE_KEY}${PLAYER_SAVE_BACKUP_SUFFIX}`);
        assert.equals('encounter-001', backup.clearedStageIds[0]);
        assert.equals('encounter-002', (await service.load())!.clearedStageIds![0]);
    });

    suite.test('主檔損壞：載入走備份並回報 recovered', async () => {
        const adapter = new MemoryStorageAdapter();
        const service = new PlayerSaveService(adapter);
        await service.save(snapshotWith('encounter-001'));
        await service.save(snapshotWith('encounter-002'));
        await adapter.set(PLAYER_SAVE_KEY, { broken: true });
        const loaded = await portOf(service).load();
        assert.equals('encounter-001', loaded.snapshot!.clearedStageIds![0]);
        assert.isTrue(loaded.recoveredFromBackup);
    });

    return suite;
}

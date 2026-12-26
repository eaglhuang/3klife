import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService, PLAYER_SAVE_KEY, validatePlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { decodeSaveExport, encodeSaveExport } from '../assets/scripts/core/services/PlayerSaveExport';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

const FUTURE = { fromNewerVersion: { a: [1, { b: '甲' }], n: 0 }, futureFlag: false };

function build(adapter: MemoryStorageAdapter): GameSession {
    const s = new GameSession(7);
    s.setRosterStore(new InMemoryRosterStore([]));
    s.setSaveService(new PlayerSaveService(adapter));
    s.setAutoSave(false);
    return s;
}

/** 先存一份正常檔，再直接在儲存層塞進不認得的頂層區塊（模擬較新版本寫的檔） */
async function seeded(): Promise<MemoryStorageAdapter> {
    services().initialize();
    const adapter = new MemoryStorageAdapter();
    const s = build(adapter);
    s.startNewGame(5);
    await s.save();
    const raw = await adapter.get<Record<string, unknown>>(PLAYER_SAVE_KEY);
    await adapter.set(PLAYER_SAVE_KEY, { ...raw, ...FUTURE });
    return adapter;
}

const futureOf = (o: any): string => JSON.stringify({ fromNewerVersion: o?.fromNewerVersion, futureFlag: o?.futureFlag });

export function createSaveKeepUnknownSuite(): TestSuite {
    const suite = new TestSuite('SaveKeepUnknown');

    suite.test('讀檔再存檔：不認得的頂層區塊原樣帶回', async () => {
        const adapter = await seeded();
        const s = build(adapter);
        assert.isTrue(await s.load());
        assert.equals('fromNewerVersion,futureFlag', s.unknownSaveRoots().sort().join(','));
        await s.save();
        assert.equals(futureOf(FUTURE), futureOf(await adapter.get(PLAYER_SAVE_KEY)));
        assert.equals(futureOf(FUTURE), futureOf(await new PlayerSaveService(adapter).load()));
    });

    suite.test('匯出再匯入不掉', async () => {
        const adapter = await seeded();
        const snapshot = (await new PlayerSaveService(adapter).load())!;
        const decoded = decodeSaveExport(encodeSaveExport(snapshot));
        assert.isTrue(decoded.ok);
        if (decoded.ok) assert.equals(futureOf(FUTURE), futureOf(decoded.snapshot));
    });

    suite.test('開新局不帶舊局的未知區塊', async () => {
        const s = build(await seeded());
        await s.load();
        s.startNewGame(6);
        assert.equals(0, s.unknownSaveRoots().length);
        assert.equals(undefined, (s.createSnapshot() as any).fromNewerVersion);
    });

    suite.test('認得的欄位不受影響；危險鍵名不帶', async () => {
        const adapter = await seeded();
        const raw = JSON.parse(JSON.stringify(await adapter.get(PLAYER_SAVE_KEY)));
        const hostile = JSON.parse(JSON.stringify(raw).replace(/^\{/, '{"__proto__":{"polluted":1},"constructor":2,'));
        const out = validatePlayerSaveSnapshot(hostile) as any;
        assert.equals(undefined, out.polluted);
        assert.isFalse(Object.prototype.hasOwnProperty.call(out, 'constructor'));
        const plain = { ...raw }; delete plain.fromNewerVersion; delete plain.futureFlag;
        const known = { ...out }; delete known.fromNewerVersion; delete known.futureFlag;
        assert.equals(JSON.stringify(validatePlayerSaveSnapshot(plain)), JSON.stringify(known));
    });

    return suite;
}

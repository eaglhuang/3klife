/**
 * SaveSwapRecovery.test.ts — 開機時中繼鍵還在：判斷主檔是否完整，壞掉或半套才接回（PROG-2-12456）
 *
 * 「關掉遊戲」用 CrashAdapter 模擬：還原做到第 N 次寫入後，後面的寫入與刪除全部不生效並丟錯。
 */
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { CommandOutbox } from '../assets/scripts/core/api/outbox/CommandOutbox';
import { OutboxSaveStore } from '../assets/scripts/core/api/outbox/OutboxSaveStore';
import { createApiSaveExportPort } from '../assets/scripts/core/services/PlayerSaveExport';
import {
    createPlayerSaveSnapshot, PLAYER_SAVE_BACKUP_SUFFIX, PLAYER_SAVE_COMPANION_KEYS, PLAYER_SAVE_KEY,
    PLAYER_SAVE_RESTART_SUFFIX, PLAYER_SAVE_SWAP_SUFFIX, PlayerSaveService,
} from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { createInitialGameTimeState } from '../assets/scripts/core/systems/GameClock';

const SWAP = PLAYER_SAVE_KEY + PLAYER_SAVE_SWAP_SUFFIX;
const SLOT = PLAYER_SAVE_KEY + PLAYER_SAVE_RESTART_SUFFIX;
const BAK = PLAYER_SAVE_KEY + PLAYER_SAVE_BACKUP_SUFFIX;

class CrashAdapter extends MemoryStorageAdapter {
    /** 還能生效幾次寫入／刪除；負數＝不限制 */
    public left = -1;
    public writes = 0;
    private _use(): void {
        if (this.left === 0) throw new Error('closed');
        if (this.left > 0) this.left -= 1;
        this.writes += 1;
    }
    async set<T>(key: string, value: T): Promise<void> { this._use(); await super.set(key, value); }
    async delete(key: string): Promise<void> { this._use(); await super.delete(key); }
}

function snap(names: string[], at: number) {
    const roster = names.map((id) => ({ id, name: id })) as unknown as Parameters<typeof createPlayerSaveSnapshot>[1];
    return createPlayerSaveSnapshot(createInitialGameTimeState(), roster, new Date(at));
}

async function setCompanions(adapter: MemoryStorageAdapter, from: string): Promise<void> {
    for (const key of PLAYER_SAVE_COMPANION_KEYS) await adapter.set(key, { from, key });
}

async function companions(adapter: MemoryStorageAdapter): Promise<string> {
    const out = new Set<string>();
    for (const key of PLAYER_SAVE_COMPANION_KEYS) out.add((await adapter.get<{ from: string }>(key))?.from ?? 'none');
    return Array.from(out).sort().join(',');
}

/** 上一局 old（2 人）在備份槽，目前這局 cur（1 人）在主檔 */
async function ready(): Promise<CrashAdapter> {
    const adapter = new CrashAdapter();
    const service = new PlayerSaveService(adapter);
    await service.save(snap(['a', 'b'], 100));
    await setCompanions(adapter, 'old');
    assert.isTrue((await service.restartWithBackup(1000)).ok);
    await service.save(snap(['x'], 1500));
    await setCompanions(adapter, 'cur');
    return adapter;
}

/** 還原做到第 n 次寫入就關掉遊戲 */
async function crashedAt(n: number): Promise<CrashAdapter> {
    const adapter = await ready();
    adapter.left = n;
    await new PlayerSaveService(adapter).restoreFromRestartBackup(2000);
    adapter.left = -1;
    return adapter;
}

const names = async (service: PlayerSaveService): Promise<string> => ((await service.load())?.roster ?? []).map((g) => g.id).join(',');

export function createSaveSwapRecoverySuite(): TestSuite {
    const suite = new TestSuite('SaveSwapRecovery（開機接回沒換完的還原，PROG-2-12456）');

    suite.test('正常：沒有中繼鍵時開機一個字都不寫，也不提示', async () => {
        const adapter = await ready();
        const before = adapter.writes;
        const service = new PlayerSaveService(adapter);
        assert.equals('x', await names(service));
        assert.equals(before, adapter.writes);
        assert.isFalse(service.reattachedFromSwap());
    });

    suite.test('還原做到任何一步關掉遊戲：重開後都是完整的一局，另一局也還在，中繼鍵清掉', async () => {
        const full = await ready();
        const start = full.writes;
        assert.isTrue((await new PlayerSaveService(full).restoreFromRestartBackup(2000)).ok);
        const total = full.writes - start;
        assert.isTrue(total >= PLAYER_SAVE_COMPANION_KEYS.length + 4, '前提：步數有含主檔、附屬鍵、備份槽、中繼鍵');
        let reattached = 0;
        for (let n = 1; n <= total; n += 1) {
            const adapter = await crashedAt(n);
            const service = new PlayerSaveService(adapter);
            const main = await names(service);
            const comp = await companions(adapter);
            assert.isTrue((main === 'x' && comp === 'cur') || (main === 'a,b' && comp === 'old'), `第 ${n} 步：${main}／${comp}`);
            assert.equals(main === 'x' ? 2 : 1, (await service.describeRestartBackup())?.generals ?? 0, `第 ${n} 步：另一局要在備份槽`);
            assert.equals(null, await adapter.get(SWAP), `第 ${n} 步`);
            if (service.reattachedFromSwap()) { reattached += 1; assert.equals('x', main); }
        }
        // 多出的 1 步：主檔寫完、版本戳剛寫完、附屬鍵還沒換
        assert.equals(PLAYER_SAVE_COMPANION_KEYS.length + 1, reattached, '只有新舊混在一起的那幾步才算接回');
    });

    suite.test('主檔壞掉或不見：用中繼鍵接回，附屬資料一起回來；再開一次不再提示', async () => {
        for (const broken of [{ nope: 1 }, null]) {
            const adapter = await crashedAt(4);
            if (broken) await adapter.set(PLAYER_SAVE_KEY, broken);
            else await adapter.delete(PLAYER_SAVE_KEY);
            const service = new PlayerSaveService(adapter);
            assert.equals('x', await names(service));
            assert.isTrue(service.reattachedFromSwap());
            assert.isFalse(service.lastLoadRecoveredFromBackup());
            assert.equals('cur', await companions(adapter));
            assert.equals(null, await adapter.get(SWAP));
            const again = new PlayerSaveService(adapter);
            assert.equals('x', await names(again));
            assert.isFalse(again.reattachedFromSwap());
        }
    });

    suite.test('主檔較新：之後又玩過的完整存檔與附屬資料都不動，只清掉中繼鍵', async () => {
        const adapter = await crashedAt(1);
        await adapter.set(PLAYER_SAVE_KEY, snap(['x', 'y', 'z'], 5000));
        await setCompanions(adapter, 'later');
        const service = new PlayerSaveService(adapter);
        assert.equals('x,y,z', await names(service));
        assert.equals('later', await companions(adapter));
        assert.isFalse(service.reattachedFromSwap());
        assert.equals(null, await adapter.get(SWAP));
        assert.equals(2, (await service.describeRestartBackup())?.generals ?? 0);
    });

    suite.test('主檔沒再存、附屬資料已有新內容：不當成半套，不蓋掉', async () => {
        const adapter = await crashedAt(1);
        await adapter.set('sync.action-log', { from: 'later' });
        const service = new PlayerSaveService(adapter);
        assert.equals('x', await names(service));
        assert.isFalse(service.reattachedFromSwap());
        assert.equals('later', (await adapter.get<{ from: string }>('sync.action-log'))?.from ?? '');
    });

    suite.test('主檔壞掉但備份檔比中繼鍵新：照舊讀備份檔，不用較舊的中繼鍵蓋掉', async () => {
        const adapter = await crashedAt(1);
        await adapter.set(BAK, snap(['x', 'y'], 5000));
        await adapter.set(PLAYER_SAVE_KEY, { nope: 1 });
        const service = new PlayerSaveService(adapter);
        assert.equals('x,y', await names(service));
        assert.isTrue(service.lastLoadRecoveredFromBackup());
        assert.isFalse(service.reattachedFromSwap());
    });

    suite.test('中繼鍵之後又按過重新開始：沒有主檔是正常的，不把舊局叫回來', async () => {
        const adapter = await crashedAt(1);
        const stale = await adapter.get(SWAP);
        assert.isTrue((await new PlayerSaveService(adapter).restartWithBackup(9000)).ok);
        await adapter.set(SWAP, stale); // 清到最後一步前關掉遊戲
        const service = new PlayerSaveService(adapter);
        assert.equals(null, await service.load());
        assert.isFalse(service.reattachedFromSwap());
        assert.equals(null, await adapter.get(SWAP));
        assert.equals(1, (await service.describeRestartBackup())?.generals ?? 0);
    });

    suite.test('中繼鍵壞掉：主檔完好就不動並清掉；主檔也壞就都不動，讀檔照舊報錯', async () => {
        const good = await ready();
        await good.set(SWAP, { v: 1, savedAt: 1, snapshot: { broken: true }, companions: {} });
        const service = new PlayerSaveService(good);
        assert.equals('x', await names(service));
        assert.equals('cur', await companions(good));
        assert.equals(null, await good.get(SWAP));
        assert.isFalse(service.reattachedFromSwap());

        const bad = await ready();
        await bad.set(SWAP, 'garbage');
        await bad.set(PLAYER_SAVE_KEY, { nope: 1 });
        await bad.delete(BAK);
        const svc = new PlayerSaveService(bad);
        let threw = false;
        try { await svc.load(); } catch { threw = true; }
        assert.isTrue(threw);
        assert.equals('garbage', await bad.get(SWAP));
        assert.isTrue((await bad.get(SLOT)) !== null);
    });

    suite.test('接回時又寫不進去：不擋開機，中繼鍵留著，下次開機再接回', async () => {
        const adapter = await crashedAt(4);
        adapter.left = 0;
        const service = new PlayerSaveService(adapter);
        await service.load();
        assert.isFalse(service.reattachedFromSwap());
        adapter.left = -1;
        assert.isTrue((await adapter.get(SWAP)) !== null);
        const next = new PlayerSaveService(adapter);
        assert.equals('x', await names(next));
        assert.isTrue(next.reattachedFromSwap());
    });

    suite.test('標題經共通 API 讀檔後，同一個存檔服務就知道有接回，讀到的是接回的那局', async () => {
        const service = new PlayerSaveService(await crashedAt(4));
        const port = createApiSaveExportPort(createLocalApi(new OutboxSaveStore(service, new CommandOutbox()), { now: () => 1 }).api);
        assert.isFalse(service.reattachedFromSwap());
        const loaded = await port.load();
        assert.equals('x', (loaded.snapshot?.roster ?? []).map((g) => g.id).join(','));
        assert.isFalse(loaded.recoveredFromBackup);
        assert.isTrue(service.reattachedFromSwap());
    });

    return suite;
}

/**
 * SaveQuota.test.ts - 另存副本不可讓正常存檔寫不進去：空間不足時清掉最舊的副本再寫一次。
 */
import { sys } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerRosterService, setRosterKeyPrefix } from '../assets/scripts/core/services/PlayerRosterService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const LOADFAIL = 'player.save.loadfail';
const PRERESTORE = 'player.save.prerestore';

const quota = (): Error => Object.assign(new Error('full'), { name: 'QuotaExceededError' });

/** 假配額儲存：所有值的字串長度總和超過上限就丟 QuotaExceededError */
class QuotaAdapter extends MemoryStorageAdapter {
    public limit = Number.MAX_SAFE_INTEGER;
    private readonly _sizes = new Map<string, number>();
    public used(): number { return Array.from(this._sizes.values()).reduce((a, b) => a + b, 0); }
    public override async set<T>(key: string, value: T): Promise<void> {
        const size = JSON.stringify(value).length;
        if (this.used() - (this._sizes.get(key) ?? 0) + size > this.limit) throw quota();
        await super.set(key, value);
        this._sizes.set(key, size);
    }
    public override async delete(key: string): Promise<void> {
        await super.delete(key);
        this._sizes.delete(key);
    }
}

async function setup() {
    const adapter = new QuotaAdapter();
    const service = new PlayerSaveService(adapter);
    const session = new GameSession(1);
    session.setSaveService(service);
    await session.save();
    await session.save();
    return { adapter, service, session };
}

const rejects = async (job: () => Promise<unknown>): Promise<boolean> => {
    try { await job(); return false; } catch { return true; }
};

export function createSaveQuotaSuite(): TestSuite {
    const suite = new TestSuite('SaveQuota');

    suite.test('a copy that does not fit leaves normal saving working', async () => {
        const { adapter, service, session } = await setup();
        adapter.limit = adapter.used() + 100;
        await service.reportSessionLoad(false);
        assert.equals(null, await adapter.get(LOADFAIL));
        await service.reportSessionLoad(true);
        assert.isFalse(await rejects(() => session.save()));
    });

    suite.test('a full store drops the oldest copy first and saves', async () => {
        const { adapter, session } = await setup();
        const filler = 'x'.repeat(20000);
        await adapter.set(LOADFAIL, { v: 1, savedAt: 1, filler });
        await adapter.set(PRERESTORE, { v: 1, savedAt: 2, filler });
        adapter.limit = adapter.used() - 10000;
        assert.isFalse(await rejects(() => session.save()));
        assert.equals(null, await adapter.get(LOADFAIL));
        assert.isTrue((await adapter.get(PRERESTORE)) !== null);
    });

    suite.test('while the load is failing the only copy is never removed', async () => {
        const { adapter, service, session } = await setup();
        await service.reportSessionLoad(false);
        adapter.limit = adapter.used();
        assert.isTrue(await rejects(() => session.save()));
        assert.isTrue((await adapter.get(LOADFAIL)) !== null);
    });

    suite.test('other write errors do not remove copies', async () => {
        const { adapter, session } = await setup();
        await adapter.set(LOADFAIL, { v: 1, savedAt: 1 });
        const write = adapter.set.bind(adapter);
        adapter.set = async (key, value) => { if (key === 'player.save') throw new Error('broken'); await write(key, value); };
        assert.isTrue(await rejects(() => session.save()));
        assert.isTrue((await adapter.get(LOADFAIL)) !== null);
    });

    suite.test('roster cache: a full localStorage drops the corrupt copy and writes', () => {
        const store = sys.localStorage;
        const original = store.setItem;
        const sizes = new Map<string, number>();
        let limit = Number.MAX_SAFE_INTEGER;
        store.setItem = function (this: typeof store, key: string, value: string): void {
            const others = Array.from(sizes.entries()).reduce((a, [k, n]) => a + (k === key ? 0 : n), 0);
            if (others + value.length > limit) throw quota();
            original.call(this, key, value);
            sizes.set(key, value.length);
        };
        try {
            store.removeItem('ucuf.player-roster.corrupt');
            store.setItem('ucuf.player-roster', '{'.repeat(500));
            setRosterKeyPrefix('');
            PlayerRosterService.getCount(); // 壞字串另存 500 字，名冊鍵還是原來的 500 字
            limit = 600;
            const big = [{ id: 'G001', name: 'n'.repeat(300) }] as unknown as GeneralConfig[];
            PlayerRosterService.replaceAll(big);
            assert.isTrue((store.getItem('ucuf.player-roster') ?? '').includes('G001'));
            assert.equals('', store.getItem('ucuf.player-roster.corrupt'));
        } finally {
            store.setItem = original;
            store.removeItem('ucuf.player-roster');
            store.removeItem('ucuf.player-roster.corrupt');
            setRosterKeyPrefix('');
        }
    });

    return suite;
}

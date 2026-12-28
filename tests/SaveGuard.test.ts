/** SaveGuard — 存檔第 1 階段（?saveGuard=1）：雙份槽、主檔同步、切背景落盤、永久儲存提醒 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { saveGuardEnabled } from '../assets/scripts/core/storage/SaveGuardFlag';
import {
    claimEvictionWarning, createBackgroundSaver, requestPersistentStorage, resumeBackgroundSave, suspendBackgroundSave,
} from '../assets/scripts/core/services/SaveGuard';

const K = 'player.save';
const A = 'player.save.slot.a';
const B = 'player.save.slot.b';

class Store extends MemoryStorageAdapter {
    /** 總字串長度上限 */
    public limit = Number.MAX_SAFE_INTEGER;
    public failKey: string | null = null;
    public readonly sizes = new Map<string, number>();
    public override async set<T>(key: string, value: T): Promise<void> {
        if (key === this.failKey) throw new Error('power lost');
        const size = JSON.stringify(value).length;
        let used = size;
        this.sizes.forEach((v, k) => { if (k !== key) used += v; });
        if (used > this.limit) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
        await super.set(key, value);
        this.sizes.set(key, size);
    }
    public override async delete(key: string): Promise<void> {
        await super.delete(key);
        this.sizes.delete(key);
    }
}

const base = (): PlayerSaveSnapshot => new GameSession(1).createSnapshot();
const at = (snap: PlayerSaveSnapshot, n: number): PlayerSaveSnapshot => ({ ...snap, savedAt: `2026-01-0${n}T00:00:00.000Z` });
const day = (snap: PlayerSaveSnapshot | null): number => (snap ? Number(snap.savedAt.slice(9, 10)) : 0);

/** 開關打開存 n 次（版本戳 1..n） */
async function written(n: number, guard = true) {
    const store = new Store();
    const service = new PlayerSaveService(store, K, guard);
    const snap = base();
    for (let i = 1; i <= n; i++) await service.save(at(snap, i), i);
    return { store, service, snap };
}
const reopen = (store: Store, guard = true) => new PlayerSaveService(store, K, guard);
const fails = async (job: () => Promise<unknown>): Promise<boolean> => {
    try { await job(); return false; } catch { return true; }
};
async function lose(store: Store, ...keys: string[]) { for (const key of keys) await store.delete(key); }

export function createSaveGuardSuite(): TestSuite {
    const suite = new TestSuite('SaveGuard (存檔第1階段)');

    suite.test('開關：預覽＋?saveGuard=1 才開', () => {
        assert.equals(true, saveGuardEnabled(true, '?a=1&saveGuard=1'));
        assert.equals(false, saveGuardEnabled(false, '?saveGuard=1'));
        assert.equals(false, saveGuardEnabled(true, '?saveGuard=10'));
        assert.equals(false, saveGuardEnabled(true, undefined));
    });

    suite.test('開關關：不寫槽、鍵與內容同基底、主檔不見照舊讀備份', async () => {
        const { store } = await written(3, false);
        assert.equals(`${K},${K}.bak,${K}.rev`, [...store.sizes.keys()].sort().join(','));
        await lose(store, K);
        assert.equals(2, day(await reopen(store, false).load()));
    });

    suite.test('開關開：雙份輪流寫，主檔同步最新；關掉仍讀得到最新', async () => {
        const { store } = await written(3);
        assert.equals(true, (await store.get(A)) !== null && (await store.get(B)) !== null);
        assert.equals(3, day(await reopen(store, false).load()));
    });

    suite.test('寫到一半斷電：槽沒寫成不影響存檔；主檔寫壞用最新好槽', async () => {
        const { store, service, snap } = await written(2);
        store.failKey = A;
        await service.save(at(snap, 3), 3);
        assert.equals(3, day(await reopen(store).load()));
        store.failKey = null;
        await service.save(at(snap, 4), 4);
        await store.set(K, { half: true });
        const next = reopen(store);
        assert.equals(4, day(await next.load()));
        assert.equals(true, next.lastLoadRecoveredFromBackup());
    });

    suite.test('一份壞：主檔與備份都不見仍由最新好槽救回；最新槽壞時退上一槽，不當新玩家', async () => {
        const good = await written(2);
        await good.store.set(A, 'junk');
        await lose(good.store, K, `${K}.bak`);
        assert.equals(2, day(await reopen(good.store).load()));
        const bad = await written(2);
        await bad.store.set(B, 'junk');
        await lose(bad.store, K, `${K}.bak`);
        assert.equals(1, day(await reopen(bad.store).load()));
    });

    suite.test('兩份壞：主檔在就讀主檔；主檔全失不可回 null，放棄時原樣另存', async () => {
        const { store } = await written(2);
        await store.set(A, 'junk');
        await store.set(B, { gen: 9 });
        assert.equals(2, day(await reopen(store).load()));
        await lose(store, K, `${K}.bak`);
        const service = reopen(store);
        assert.equals(true, await fails(() => service.load()));
        assert.equals(true, await service.abandonUnreadableSave());
        assert.equals(true, JSON.stringify(await store.get(`${K}.loadfail`)).includes('junk'));
        assert.equals(null, await reopen(store).load());
    });

    suite.test('空間不足：槽寫不下不算失敗；已有槽時讓位給主檔', async () => {
        const one = await written(1, false);
        const size = one.store.sizes.get(K) as number;
        const tight = new Store();
        tight.limit = Math.floor(size * 2.5);
        const service = reopen(tight);
        for (let i = 1; i <= 3; i++) await service.save(at(one.snap, i), i);
        assert.equals(3, day(await reopen(tight, false).load()));
        const full = await written(3);
        full.store.limit = Math.floor(size * 2.5);
        await full.service.save(at(full.snap, 4), 4);
        assert.equals(4, day(await reopen(full.store, false).load()));
    });

    suite.test('舊單份存檔升級：讀得到，下次存檔長出槽', async () => {
        const { store, snap } = await written(2, false);
        const service = reopen(store);
        assert.equals(2, day(await service.load()));
        await service.save(at(snap, 3), 3);
        assert.equals(true, (await store.get(A)) !== null);
    });

    suite.test('開→關玩→開：舊槽不蓋新進度；關掉時重新開始後舊槽不復活', async () => {
        const { store, snap } = await written(2);
        const off = reopen(store, false);
        await off.load();
        await off.save(at(snap, 5), 3);
        await off.save(at(snap, 6), 4);
        await store.set(K, { half: true });
        assert.equals(5, day(await reopen(store).load()), '備份比舊槽新');
        const again = await written(2);
        await reopen(again.store, false).clear();
        assert.equals(null, await reopen(again.store).load());
    });

    suite.test('開關開時清檔連槽一起清', async () => {
        const { store, service } = await written(2);
        await service.clear();
        assert.equals(null, await store.get(A));
        assert.equals(null, await store.get(B));
    });

    suite.test('連續切背景只補寫一次；不可寫或暫停中不寫', async () => {
        let saves = 0;
        let allowed = true;
        const flush = createBackgroundSaver(() => allowed, async () => { saves += 1; });
        const first = flush(); void flush(); void flush();
        await first;
        assert.equals(2, saves);
        allowed = false;
        await flush();
        allowed = true;
        suspendBackgroundSave();
        await flush();
        resumeBackgroundSave();
        assert.equals(2, saves);
    });

    suite.test('落盤時機：未建檔、讀檔中、讀檔失敗、換季中都不寫', async () => {
        const store = new Store();
        const session = new GameSession(1);
        session.setSaveService(new PlayerSaveService(store, K, true));
        assert.equals(false, session.backgroundSaveReady, '開場未建檔');
        await session.save();
        assert.equals(true, session.backgroundSaveReady);
        const loading = session.load();
        assert.equals(false, session.backgroundSaveReady, '讀檔中');
        await loading;
        assert.equals(true, session.backgroundSaveReady);
        const release = session.holdSeasonSaves();
        assert.equals(false, session.backgroundSaveReady, '壓住存檔中');
        await release();
        await store.set(K, 'junk');
        await lose(store, `${K}.bak`, A, B);
        assert.equals(true, await fails(() => session.load()));
        assert.equals(false, session.backgroundSaveReady);
    });

    suite.test('永久儲存：記結果、不支援照常；沒核准只提醒一次', async () => {
        const map = new Map<string, string>();
        const memo = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); } };
        assert.equals('unsupported', await requestPersistentStorage(undefined, memo));
        assert.equals('unsupported', await requestPersistentStorage({ persist: async () => { throw new Error('x'); } }, memo));
        assert.equals('granted', await requestPersistentStorage({ persist: async () => true }, memo));
        assert.equals(false, claimEvictionWarning('granted', memo));
        assert.equals('denied', await requestPersistentStorage({ persist: async () => false }, memo));
        assert.equals(true, claimEvictionWarning('denied', memo));
        assert.equals(false, claimEvictionWarning('denied', memo));
    });
    return suite;
}

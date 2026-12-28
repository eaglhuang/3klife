/** SaveGuard 反證：版本戳遺失、清到一半、關開關後的殘槽、匯入舊檔 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

import { importSave } from '../assets/scripts/core/services/PlayerSaveExport';
import { backgroundSaveSuspended, resumeBackgroundSave } from '../assets/scripts/core/services/SaveGuard';
import { encodeSaveExport } from '../assets/scripts/core/services/PlayerSaveExport';

const K = 'player.save';
const A = `${K}.slot.a`;
const B = `${K}.slot.b`;

class Store extends MemoryStorageAdapter {
    public limit = Number.MAX_SAFE_INTEGER;
    public failDelete: string | null = null;
    public readonly sizes = new Map<string, number>();
    public used(): number { let n = 0; this.sizes.forEach((v) => { n += v; }); return n; }
    public override async set<T>(key: string, value: T): Promise<void> {
        const size = JSON.stringify(value).length;
        if (this.used() - (this.sizes.get(key) ?? 0) + size > this.limit) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
        await super.set(key, value);
        this.sizes.set(key, size);
    }
    public override async delete(key: string): Promise<void> {
        if (key === this.failDelete) throw new Error('power lost');
        await super.delete(key);
        this.sizes.delete(key);
    }
}

const base = (): PlayerSaveSnapshot => new GameSession(1).createSnapshot();
const at = (snap: PlayerSaveSnapshot, n: number): PlayerSaveSnapshot => ({ ...snap, savedAt: `2026-01-0${n}T00:00:00.000Z` });
const day = (snap: PlayerSaveSnapshot | null): number => (snap ? Number(snap.savedAt.slice(9, 10)) : 0);
const open = (store: Store, guard = true) => new PlayerSaveService(store, K, guard);
const after = (): number => Date.parse('2026-01-09T00:00:00.000Z');
async function written(n: number) {
    const store = new Store();
    const service = open(store);
    const snap = base();
    for (let i = 1; i <= n; i++) await service.save(at(snap, i), i);
    return { store, service, snap };
}
async function lose(store: Store, ...keys: string[]) { for (const key of keys) await store.delete(key); }
const hasSlot = async (store: Store) => (await store.get(A)) !== null || (await store.get(B)) !== null;

export function createSaveGuardRefuteSuite(): TestSuite {
    const suite = new TestSuite('SaveGuardRefute (存檔第1階段反證)');

    suite.test('版本戳鍵遺失且主檔備份都沒有：還原好槽，不當新玩家', async () => {
        const { store } = await written(3);
        await lose(store, K, `${K}.bak`, `${K}.rev`);
        assert.equals(3, day(await open(store).load()));
    });

    suite.test('重新開始後舊槽殘留（舊版清檔不清槽）：仍是新玩家', async () => {
        const { store, service } = await written(2);
        const a = await store.get(A);
        const b = await store.get(B);
        assert.equals(true, (await service.restartWithBackup(after())).ok);
        await store.set(A, a);
        await store.set(B, b);
        assert.equals(null, await open(store).load());
    });

    for (const bad of [A, B]) {
        suite.test(`清槽清到一半（卡在 ${bad}）：舊局還在；重按重新開始後不復活`, async () => {
            const { store, service } = await written(2);
            store.failDelete = bad;
            assert.equals(false, (await service.restartWithBackup(after())).ok);
            assert.equals(2, day(await open(store).load()));
            store.failDelete = null;
            assert.equals(true, (await open(store).restartWithBackup(after())).ok);
            assert.equals(null, await open(store).load());
        });
    }

    suite.test('主檔是好 JSON 但驗不過、備份沒有、槽好：用槽', async () => {
        const { store } = await written(2);
        await lose(store, `${K}.bak`);
        await store.set(K, { version: 1, half: true });
        assert.equals(2, day(await open(store).load()));
    });

    suite.test('還原上一局後主檔備份都不見：不拿還原前的舊槽頂替', async () => {
        const { store, service, snap } = await written(2);
        await service.restartWithBackup(after());
        const second = open(store);
        await second.save(at(snap, 3), 10);
        assert.equals(true, (await second.restoreFromRestartBackup(after())).ok);
        await lose(store, K, `${K}.bak`);
        assert.equals(false, await hasSlot(store));
    });

    suite.test('匯入較舊的檔後主檔壞：用匯入的那份，不退回匯入前', async () => {
        const { store, service, snap } = await written(5);
        await service.save(at(snap, 1));
        await store.set(K, { half: true });
        assert.equals(1, day(await open(store).load()));
    });

    suite.test('開過再關：重新開始不留舊槽', async () => {
        const { store } = await written(2);
        assert.equals(true, (await open(store, false).restartWithBackup(after())).ok);
        assert.equals(false, await hasSlot(store));
    });

    suite.test('開過再關、空間滿：先讓出槽，不刪玩家的另存副本', async () => {
        const { store, snap } = await written(2);
        await store.set(`${K}.prerestore`, { v: 1, savedAt: 1, entries: {} });
        store.limit = store.used() - 100;
        await open(store, false).save({ ...at(snap, 3), savedAt: '2026-01-03T00:00:00.000Z' }, 3);
        assert.equals(true, (await store.get(`${K}.prerestore`)) !== null);
    });

    suite.test('槽佔住空間：重新開始的備份仍寫得下', async () => {
        const { store, service } = await written(3);
        store.limit = store.used() + 200;
        assert.equals(true, (await service.restartWithBackup(after())).ok);
    });

    suite.test('主檔壞、空間滿：不丟唯一的好槽', async () => {
        const { store, snap } = await written(2);
        await lose(store, `${K}.bak`);
        await store.set(K, { half: true });
        const next = open(store);
        await next.load();
        store.limit = 1;
        await next.save(at(snap, 3), 3).catch(() => undefined);
        assert.equals(true, await hasSlot(store));
    });

    suite.test('匯入：寫入起暫停切背景落盤，失敗或壞檔才恢復', async () => {
        const text = encodeSaveExport(base());
        resumeBackgroundSave();
        let during = false;
        await importSave({ load: async () => ({ snapshot: null, recoveredFromBackup: false }), save: async () => { during = backgroundSaveSuspended(); } }, text);
        assert.equals(true, during);
        assert.equals(true, backgroundSaveSuspended());
        resumeBackgroundSave();
        await importSave({ load: async () => ({ snapshot: null, recoveredFromBackup: false }), save: async () => { throw new Error('full'); } }, text).catch(() => undefined);
        assert.equals(false, backgroundSaveSuspended());
        await importSave({ load: async () => ({ snapshot: null, recoveredFromBackup: false }), save: async () => undefined }, 'junk');
        assert.equals(false, backgroundSaveSuspended());
    });

    return suite;
}

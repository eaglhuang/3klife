/**
 * IndexedDbKvHeal.test.ts — IndexedDB 開庫自癒（缺 kv store 時升版補建，不刪資料）
 *
 * 用假的 IDBFactory 模擬三種庫：零 store 的舊庫、正常的 kv 庫、有資料的舊庫（無 kv）。
 */
import { assert, TestSuite } from './TestRunner';
import { openKvDatabase } from '../assets/scripts/core/storage/IndexedDbAdapter';

type Store = Map<string, unknown>;
interface FakeState { version: number; stores: Map<string, Store> }

/** 最小假 IDBFactory：open 非同步回呼，升版時先跑 onupgradeneeded。 */
function fakeFactory(initial: FakeState | null) {
    let state: FakeState | null = initial;
    const factory = {
        open(_name: string, version?: number) {
            const req: Record<string, unknown> = { result: undefined, error: null };
            setTimeout(() => {
                const current = state;
                const target = version ?? current?.version ?? 1;
                if (current && version !== undefined && version < current.version) {
                    req.error = { name: 'VersionError' };
                    (req.onerror as ((e: unknown) => void) | undefined)?.({ target: req });
                    return;
                }
                const next: FakeState = current ?? { version: 0, stores: new Map() };
                const conn = {
                    get version() { return target; },
                    objectStoreNames: { contains: (n: string) => next.stores.has(n) },
                    createObjectStore: (n: string) => { next.stores.set(n, new Map()); return {}; },
                    close: () => undefined,
                };
                req.result = conn;
                if (target > next.version) {
                    (req.onupgradeneeded as ((e: unknown) => void) | undefined)?.({ target: req });
                    next.version = target;
                }
                state = next;
                (req.onsuccess as ((e: unknown) => void) | undefined)?.({ target: req });
            }, 0);
            return req;
        },
    };
    return { factory: factory as unknown as IDBFactory, state: () => state };
}

export function createIndexedDbKvHealSuite(): TestSuite {
    const suite = new TestSuite('IndexedDbKvHeal');

    suite.test('零 store 的舊庫（v1、無任何 store）：升版補建 kv，版本變 2', async () => {
        const fake = fakeFactory({ version: 1, stores: new Map() });
        const db = await openKvDatabase(fake.factory, '3KLifeData');
        assert.isTrue(db.objectStoreNames.contains('kv'), '補建 kv');
        assert.equals(2, fake.state()!.version, '升一版');
    });

    suite.test('已補建過的庫（v2 有 kv）再開：不報 VersionError、不再升版', async () => {
        const kv: Store = new Map([['save', { ok: true }]]);
        const fake = fakeFactory({ version: 2, stores: new Map([['kv', kv]]) });
        const db = await openKvDatabase(fake.factory, '3KLifeData');
        assert.isTrue(db.objectStoreNames.contains('kv'));
        assert.equals(2, fake.state()!.version, '版本保持 2');
    });

    suite.test('正常的 kv 庫：不升版、資料原樣保留', async () => {
        const kv: Store = new Map([['save', { ok: true }]]);
        const fake = fakeFactory({ version: 1, stores: new Map([['kv', kv]]) });
        const db = await openKvDatabase(fake.factory, '3KLifeData');
        assert.isTrue(db.objectStoreNames.contains('kv'));
        assert.equals(1, fake.state()!.version, '版本不變');
        assert.equals(true, (kv.get('save') as { ok: boolean }).ok, '資料仍在');
    });

    suite.test('有資料的舊庫（無 kv 但有其他 store）：補 kv，既有資料一筆不刪', async () => {
        const legacy: Store = new Map([['slot-1', { name: '舊存檔' }]]);
        const fake = fakeFactory({ version: 1, stores: new Map([['legacy', legacy]]) });
        const db = await openKvDatabase(fake.factory, '3KLifeData');
        assert.isTrue(db.objectStoreNames.contains('kv'), '補建 kv');
        assert.isTrue(fake.state()!.stores.has('legacy'), '舊 store 仍在');
        assert.equals('舊存檔', (legacy.get('slot-1') as { name: string }).name, '舊資料仍在');
    });

    suite.test('全新空庫：建立 kv 即可，不需二次升版', async () => {
        const fake = fakeFactory(null);
        const db = await openKvDatabase(fake.factory, '3KLifeData');
        assert.isTrue(db.objectStoreNames.contains('kv'));
        assert.equals(1, fake.state()!.version);
    });

    return suite;
}

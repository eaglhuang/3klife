/**
 * SaveMultiTab.test.ts - 同一台開兩個分頁：舊分頁不可蓋掉另一分頁較新的進度與備份。
 */
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { IndexedDbAdapter } from '../assets/scripts/core/storage/IndexedDbAdapter';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { DataStorageAdapter } from '../assets/scripts/core/storage/DataStorageAdapter';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { BATTLE_RESUME_KEY, BATTLE_RESUME_VERSION } from '../assets/scripts/core/systems/BattleResume';
import { RULE_VER } from '../assets/scripts/shared/api/RuleVersion';
import { setBattleResumeOverride } from '../assets/scripts/core/config/BattleResumeSwitch';
import { BattleResumeRecorder, lobbyBattleResumeCore } from '../assets/scripts/battle/views/BattleResumeSession';

/** 一個分頁＝一套自己的存檔服務／本機 API／session，共用同一個儲存 */
function openTab(db: DataStorageAdapter) {
    const service = new PlayerSaveService(db);
    const session = new GameSession(5);
    session.setSaveService(new ApiSaveGateway(createLocalApi(service).api, service));
    session.setAutoSave(false);
    return { service, session };
}

const disk = async (db: DataStorageAdapter): Promise<string> =>
    JSON.stringify([await db.get('player.save'), await db.get('player.save.bak'), await db.get('player.save.rev')]);

const rejects = async (job: () => Promise<unknown>): Promise<boolean> => {
    try { await job(); return false; } catch { return true; }
};

async function twoTabs() {
    const db = new MemoryStorageAdapter();
    const first = openTab(db);
    await first.session.load();
    await first.session.save();
    const old = openTab(db);
    const fresh = openTab(db);
    await old.session.load();
    await fresh.session.load();
    return { db, old, fresh };
}

/** 假 kv store：同一庫的交易依序執行，交易內的 get/put 不會被別的交易插隊 */
function fakeIdb() {
    const rows = new Map<string, unknown>();
    let tail: Promise<void> = Promise.resolve();
    const db = {
        transaction: () => {
            const queue: (() => void)[] = [];
            const tx: Record<string, unknown> = { error: null };
            const request = (run: () => unknown) => {
                const req: Record<string, unknown> = {};
                queue.push(() => { req.result = run(); (req.onsuccess as (() => void) | undefined)?.(); });
                return req;
            };
            const store = {
                transaction: tx,
                get: (key: string) => request(() => (rows.has(key) ? { key, value: rows.get(key) } : undefined)),
                put: (row: { key: string; value: unknown }) => request(() => { rows.set(row.key, JSON.parse(JSON.stringify(row.value))); }),
                delete: (key: string) => request(() => { rows.delete(key); }),
            };
            tx.objectStore = () => store;
            tail = tail.then(() => new Promise<void>((resolve) => setTimeout(() => {
                while (queue.length > 0) queue.shift()!();
                (tx.oncomplete as (() => void) | undefined)?.();
                resolve();
            }, 0)));
            return tx;
        },
    };
    const adapter = (): IndexedDbAdapter => {
        const made = new IndexedDbAdapter();
        Reflect.set(made, '_db', db);
        return made;
    };
    return { rows, adapter };
}

export function createSaveMultiTabSuite(): TestSuite {
    const suite = new TestSuite('SaveMultiTab');

    suite.test('舊分頁存兩次：主檔、備份、版本戳都停在較新分頁的內容', async () => {
        const { db, old, fresh } = await twoTabs();
        await fresh.session.save();
        await fresh.session.save();
        const newer = await disk(db);
        assert.isTrue(await rejects(() => old.session.save()));
        assert.isTrue(await rejects(() => old.session.save()));
        assert.equals(newer, await disk(db));
    });

    suite.test('舊分頁被擋後常駐暫停，重讀也不解除；較新分頁照常存', async () => {
        const { db, old, fresh } = await twoTabs();
        await fresh.session.save();
        assert.isFalse(old.service.staleTab);
        await rejects(() => old.session.save());
        assert.isTrue(old.service.staleTab);
        assert.isTrue(old.service.saveBlocked);
        await old.session.load();
        assert.isTrue(await rejects(() => old.session.save()));
        const before = await db.get<number>('player.save.rev');
        await fresh.session.save();
        assert.isTrue((await db.get<number>('player.save.rev'))! > before!);
        assert.isFalse(fresh.service.saveBlocked);
    });

    suite.test('兩個分頁都是新玩家：後存的那個不蓋掉先存的', async () => {
        const db = new MemoryStorageAdapter();
        const a = openTab(db), b = openTab(db);
        await a.session.load();
        await b.session.load();
        await a.session.save();
        const first = await disk(db);
        assert.isTrue(await rejects(() => b.session.save()));
        assert.equals(first, await disk(db));
    });

    suite.test('另一分頁重新開始後，舊分頁不可把清掉的那局寫回去', async () => {
        const { db, old, fresh } = await twoTabs();
        assert.isTrue((await fresh.service.restartWithBackup(1)).ok);
        assert.isTrue(await rejects(() => old.session.save()));
        assert.equals(null, await db.get('player.save'));
    });

    suite.test('另一分頁還原上一局後，舊分頁不可蓋掉還原結果', async () => {
        const { db, fresh } = await twoTabs();
        assert.isTrue((await fresh.service.restartWithBackup(1)).ok);
        const next = openTab(db);
        await next.session.load();
        await next.session.save();
        const old = openTab(db);
        await old.session.load();
        assert.isTrue((await openTab(db).service.restoreFromRestartBackup(2)).ok);
        const restored = await disk(db);
        assert.isTrue(await rejects(() => old.session.save()));
        assert.equals(restored, await disk(db));
    });

    suite.test('重新開始後新局存到同樣的次數：舊分頁仍不可寫', async () => {
        const { db, old, fresh } = await twoTabs();
        assert.isTrue((await fresh.service.restartWithBackup(1)).ok);
        const next = openTab(db);
        await next.session.load();
        await next.session.save();
        const newGame = await disk(db);
        assert.isTrue(await rejects(() => old.session.save()));
        assert.equals(newGame, await disk(db));
    });

    for (const action of ['restart', 'restore'] as const) {
        suite.test(`沒有版本戳的舊存檔：另一分頁${action === 'restart' ? '重新開始' : '還原上一局'}後舊分頁停存`, async () => {
            const db = new MemoryStorageAdapter();
            const writer = new GameSession(1);
            writer.setSaveService(new PlayerSaveService(db));
            await writer.save();
            if (action === 'restore') {
                await new PlayerSaveService(db).restartWithBackup(1);
                await writer.save();
                await db.delete('player.save.rev');
            }
            const old = openTab(db);
            await old.session.load();
            const other = openTab(db).service;
            assert.isTrue((action === 'restart' ? await other.restartWithBackup(2) : await other.restoreFromRestartBackup(2)).ok);
            const after = await disk(db);
            assert.isTrue(await rejects(() => old.session.save()));
            assert.equals(after, await disk(db));
        });
    }

    suite.test('另一分頁重新開始清檔中途失敗：舊分頁一樣停存', async () => {
        const db = new (class extends MemoryStorageAdapter {
            public failDelete = false;
            public override async delete(key: string): Promise<void> {
                if (this.failDelete && key === 'player.save.bak') throw new Error('io');
                return super.delete(key);
            }
        })();
        const first = openTab(db);
        await first.session.load();
        await first.session.save();
        const old = openTab(db);
        await old.session.load();
        db.failDelete = true;
        assert.isFalse((await openTab(db).service.restartWithBackup(1)).ok);
        assert.isTrue(await rejects(() => old.session.save()));
    });

    suite.test('同一分頁連續與同時存檔不算衝突', async () => {
        const db = new MemoryStorageAdapter();
        const tab = openTab(db);
        await tab.session.load();
        await tab.session.save();
        await Promise.all([tab.session.save(), tab.session.save(), tab.session.save()]);
        const snapshot = tab.session.createSnapshot();
        await Promise.all([tab.service.save(snapshot, 20), tab.service.save(snapshot, 21)]);
        assert.isFalse(tab.service.saveBlocked);
    });

    suite.test('IndexedDB：兩分頁同時寫，版本比對在寫入交易內，只有一個寫得進去', async () => {
        const idb = fakeIdb();
        const seed = openTab(idb.adapter());
        await seed.session.load();
        await seed.session.save();
        const a = new PlayerSaveService(idb.adapter()), b = new PlayerSaveService(idb.adapter());
        await a.load();
        await b.load();
        const snapshot = seed.session.createSnapshot();
        const results = await Promise.all([rejects(() => a.save(snapshot, 2)), rejects(() => b.save(snapshot, 2))]);
        assert.equals(1, results.filter(Boolean).length);
        assert.equals(2, idb.rows.get('player.save.rev'));
    });

    suite.test('落後分頁不可清掉或接手另一個分頁的戰鬥暫存（大廳檢查與開戰）', async () => {
        const { old, fresh } = await twoTabs();
        await fresh.session.save();
        const g = globalThis as { localStorage?: unknown };
        const had = Object.getOwnPropertyDescriptor(g, 'localStorage');
        const data = new Map<string, string>();
        Object.defineProperty(g, 'localStorage', { configurable: true, value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } } });
        services().initialize();
        const loader = services() as any;
        const previous = loader.saveService;
        loader.saveService = old.service; // 這一頁＝落後的那個
        setBattleResumeOverride(true);
        try {
            const held = JSON.stringify({ v: BATTLE_RESUME_VERSION, battleId: 'battle-7', ruleVer: RULE_VER, savedAt: Date.now(), saveKey: '另一個分頁的進度', entry: {}, setup: { rng: 1, rewardSeed: 7, digest: 'x' }, ops: [], digest: 'x', turn: 3 });
            data.set(BATTLE_RESUME_KEY, held);
            data.set(`${BATTLE_RESUME_KEY}.owner`, 'other-tab');
            assert.isFalse(services().saveStaleTab, '還沒比對前不知道自己落後');
            assert.equals('none', (await lobbyBattleResumeCore(() => undefined).check()).kind);
            assert.isTrue(services().saveStaleTab);
            new BattleResumeRecorder({}, false);
            new BattleResumeRecorder({}, false, true);
            assert.equals(held, data.get(BATTLE_RESUME_KEY), '暫存原封不動');
            assert.equals('other-tab', data.get(`${BATTLE_RESUME_KEY}.owner`), '沒有搶走');
        } finally {
            setBattleResumeOverride(null);
            loader.saveService = previous;
            if (had) Object.defineProperty(g, 'localStorage', had); else delete g.localStorage;
        }
    });

    suite.test('開戰與再戰前都先比版本', () => {
        const scene = require('fs').readFileSync('assets/scripts/battle/views/BattleScene.ts', 'utf8') as string;
        const parts = scene.split('new BattleResumeRecorder(');
        assert.equals(3, parts.length);
        assert.isTrue(parts[0].slice(-400).includes('checkStaleTab()'));
        assert.isTrue(parts[1].slice(-400).includes('checkStaleTab()'));
    });

    return suite;
}

/**
 * SaveBlockedWriters.test.ts - 存檔被封鎖的分頁：附屬鍵、名冊快取、雲端與伺服器上傳一起停。
 */
import { sys } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { CommandOutbox } from '../assets/scripts/core/api/outbox/CommandOutbox';
import { ServerLink, type KeyValueStore } from '../assets/scripts/core/api/remote/ServerLink';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { PlayerRosterService } from '../assets/scripts/core/services/PlayerRosterService';
import { createPlayerSaveSnapshot, PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { GuardedStorageAdapter } from '../assets/scripts/core/storage/DataStorageAdapter';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { EventSystem } from '../assets/scripts/core/systems/EventSystem';
import { createInitialGameTimeState } from '../assets/scripts/core/systems/GameClock';
import { NetworkService } from '../assets/scripts/core/systems/NetworkService';
import { SyncActionType, SyncManager } from '../assets/scripts/core/systems/SyncManager';

const snapshot = () => createPlayerSaveSnapshot(createInitialGameTimeState(), [], new Date(1));
const general = (id: string) => ({ id, name: id }) as unknown as GeneralConfig;

/** 舊分頁 old 讀過之後，新分頁又存了一次；old 還沒嘗試存檔 */
async function staleTab() {
    const db = new MemoryStorageAdapter();
    const fresh = new PlayerSaveService(db);
    await fresh.save(snapshot(), 1);
    const old = new PlayerSaveService(db);
    await old.load();
    await fresh.load();
    await fresh.save(snapshot(), 2);
    return { db, old, fresh };
}

export function createSaveBlockedWritersSuite(): TestSuite {
    const suite = new TestSuite('SaveBlockedWriters');

    suite.test('不必等存檔失敗：writable() 就認得舊分頁；讀檔失敗時也回 false；正常分頁不受影響', async () => {
        const { old, fresh } = await staleTab();
        assert.isTrue(await fresh.writable());
        assert.isFalse(await old.writable());
        assert.isTrue(old.staleTab);
        await fresh.reportSessionLoad(false);
        assert.isFalse(await fresh.writable());
    });

    suite.test('自己正在存檔時查 writable() 不會誤判', async () => {
        const tab = new PlayerSaveService(new MemoryStorageAdapter());
        await tab.load();
        const results = await Promise.all([tab.save(snapshot(), 1), tab.writable(), tab.save(snapshot(), 2), tab.writable()]);
        assert.isTrue(results[1] === true && results[3] === true && !tab.saveBlocked);
    });

    suite.test('附屬鍵與歸檔：封鎖後寫入、刪除都不生效，讀取照常', async () => {
        const { db, old, fresh } = await staleTab();
        await db.set('rollup_history', 'new');
        const guarded = new GuardedStorageAdapter(db, () => old.writable());
        await guarded.set('rollup_history', 'stale');
        await guarded.delete('rollup_history');
        await guarded.clear();
        assert.isFalse(await guarded.setIfMatches('x', () => true, [['rollup_history', 'stale']]));
        assert.equals('new', await guarded.get('rollup_history'));
        await new GuardedStorageAdapter(db, () => fresh.writable()).set('rollup_history', 'newer');
        assert.equals('newer', await db.get('rollup_history'));
    });

    suite.test('名冊快取：讀檔失敗或舊分頁不覆寫；重新開始／放棄舊檔後可以清', async () => {
        const stored = (): string => sys.localStorage.getItem('ucuf.player-roster') ?? '';
        const { db, old } = await staleTab();
        try {
            PlayerRosterService.replaceAll([general('kept')]);
            await old.writable();
            PlayerRosterService.setWriteBlock(() => old.rosterBlocked);
            PlayerRosterService.replaceAll([general('stale')]);
            assert.isTrue(stored().includes('kept') && !stored().includes('stale'));

            const failed = new PlayerSaveService(db);
            PlayerRosterService.setWriteBlock(() => failed.rosterBlocked);
            await failed.reportSessionLoad(false);
            PlayerRosterService.replaceAll([general('halfapplied')]);
            assert.isTrue(!stored().includes('halfapplied'));
            assert.isTrue(await failed.abandonUnreadableSave());
            PlayerRosterService.clear();
            assert.equals('[]', stored());

            await db.set('player.save', snapshot());
            PlayerRosterService.setWriteBlock(() => old.rosterBlocked);
            assert.isTrue((await old.restartWithBackup(9)).ok);
            PlayerRosterService.replaceAll([general('again')]);
            assert.isTrue(stored().includes('again'));
        } finally {
            PlayerRosterService.setWriteBlock(null);
            PlayerRosterService.clear();
        }
    });

    suite.test('雲端同步：封鎖後不送任何請求、不寫本機同步紀錄', async () => {
        const calls: string[] = [];
        const g = globalThis as { fetch?: unknown };
        const original = g.fetch;
        g.fetch = async (url: string) => { calls.push(url); return { ok: true, status: 200, json: async () => ({ Success: true }) }; };
        sys.localStorage.removeItem('OFFLINE_ACTION_LOGS');
        try {
            const events = new EventSystem();
            const network = new NetworkService();
            const sync = new SyncManager();
            sync.setServerUrl('http://mock-sync.test');
            network.setup(events);
            sync.setWriteGate(async () => false);
            sync.setup(events, network);
            await sync.whenHydrated();
            sync.pushAction('BATTLE_WIN', { gold: 1 }, SyncActionType.DEFERRABLE);
            assert.equals('skipped', (await sync.syncDelta({}, { a: 1 })).status);
            assert.equals('skipped', (await sync.syncFull({ a: 1 })).status);
            await sync.flushCompressedActions();
            await sync.flushLocalState();
            assert.equals(0, calls.length);
            assert.isTrue(!sys.localStorage.getItem('OFFLINE_ACTION_LOGS'));
        } finally {
            g.fetch = original;
        }
    });

    suite.test('遊戲伺服器：封鎖後不上傳、不送指令、不寫種子池', async () => {
        const calls: string[] = [];
        const data = new Map<string, string>();
        const storage: KeyValueStore = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } };
        const link = new ServerLink({
            baseUrl: 'http://127.0.0.1:8787', platform: 'web', clientVersion: 't', storage, outbox: new CommandOutbox(),
            fetch: async (url) => { calls.push(url); throw new Error('should not be called'); },
            writable: async () => false, blocked: () => true,
        });
        const report = await link.sync();
        link.saveSeedPool();
        const roll = await link.serverRoll({ poolId: 'p', count: 1, grantKey: 'g', source: { kind: 'x' } }, 'c1');
        const refresh = await link.serverRivalRefresh({ nationId: 'wei', season: 1 });
        assert.equals('offline', report.upload.kind);
        assert.isTrue(!roll.ok && !refresh.ok);
        assert.equals(0, calls.length);
        assert.equals(0, data.size);
    });

    return suite;
}

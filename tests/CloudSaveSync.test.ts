/**
 * CloudSaveSync — 存檔後線上同步接線的行為測試
 *
 * 驗證重點：
 *   1. 設定同步伺服器時，存檔後呼叫 syncDelta；單機（沒有伺服器位址）完全不呼叫
 *   2. delta 基準：第一次以空物件為基準，之後以上一次送出的存檔為基準（深拷貝，不受後續修改影響）
 *   3. syncDelta 回 skipped（同步進行中）時基準不前進，下一次一起送
 *   4. 衝突事件（merged／server-wins）用事件帶的 snapshot 取代記憶體存檔，並通知一次；其他結果不取代
 */
import { TestSuite, assert } from './TestRunner';
import { CloudSaveSync, CloudSaveSyncPort, CloudSaveSyncSessionPort } from '../assets/scripts/core/managers/CloudSaveSync';
import type { PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import type { SaveSyncOutcome } from '../assets/scripts/core/systems/SyncManager';

interface FakeSync extends CloudSaveSyncPort {
    calls: Array<{ base: object; current: object }>;
    nextOutcome: SaveSyncOutcome;
}

function createFakeSync(configured: boolean): FakeSync {
    const fake: FakeSync = {
        calls: [],
        nextOutcome: { status: 'synced' },
        isServerConfigured: () => configured,
        syncDelta: async (base: object, current: object) => {
            fake.calls.push({ base: JSON.parse(JSON.stringify(base)), current: JSON.parse(JSON.stringify(current)) });
            return fake.nextOutcome;
        },
    };
    return fake;
}

function createFakeSession(): CloudSaveSyncSessionPort & { applied: PlayerSaveSnapshot[] } {
    const applied: PlayerSaveSnapshot[] = [];
    return {
        applied,
        applySnapshot: async (snapshot: PlayerSaveSnapshot) => { applied.push(snapshot); },
    };
}

function snap(discoveryLevel: number): PlayerSaveSnapshot {
    return { savedAt: '2026-12-08T00:00:00.000Z', discoveryLevel } as unknown as PlayerSaveSnapshot;
}

export function createCloudSaveSyncSuite(): TestSuite {
    const suite = new TestSuite('CloudSaveSync (存檔線上同步接線)');

    suite.test('有設定伺服器：存檔後呼叫 syncDelta，首次基準為空物件', async () => {
        const sync = createFakeSync(true);
        const cloud = new CloudSaveSync(sync, createFakeSession(), () => undefined);
        await cloud.onSaved(snap(3));
        assert.equals(1, sync.calls.length, '應呼叫一次 syncDelta');
        assert.equals(0, Object.keys(sync.calls[0].base).length, '首次沒有讀檔基準，應以空物件為基準');
        assert.equals(3, (sync.calls[0].current as { discoveryLevel: number }).discoveryLevel);
    });

    suite.test('單機（沒有伺服器位址）：存檔與讀檔都不呼叫 syncDelta', async () => {
        const sync = createFakeSync(false);
        const cloud = new CloudSaveSync(sync, createFakeSession(), () => undefined);
        cloud.onLoaded(snap(1));
        await cloud.onSaved(snap(2));
        assert.equals(0, sync.calls.length, '單機模式不得送網路同步');
    });

    suite.test('第二次存檔的基準是上一次送出的存檔，且為深拷貝', async () => {
        const sync = createFakeSync(true);
        const cloud = new CloudSaveSync(sync, createFakeSession(), () => undefined);
        const first = { savedAt: 'x', discoveryLevel: 1, nested: { a: 1 } } as unknown as PlayerSaveSnapshot;
        await cloud.onSaved(first);
        (first as unknown as { nested: { a: number } }).nested.a = 99;
        const second = { savedAt: 'y', discoveryLevel: 2, nested: { a: 5 } } as unknown as PlayerSaveSnapshot;
        await cloud.onSaved(second);
        assert.equals(2, sync.calls.length);
        const base = sync.calls[1].base as { discoveryLevel: number; nested: { a: number } };
        assert.equals(1, base.discoveryLevel, '基準應是上一次存檔');
        assert.equals(1, base.nested.a, '基準不應受後續對原物件的修改影響');
    });

    suite.test('讀檔後以讀到的存檔為基準', async () => {
        const sync = createFakeSync(true);
        const cloud = new CloudSaveSync(sync, createFakeSession(), () => undefined);
        cloud.onLoaded(snap(7));
        await cloud.onSaved(snap(8));
        assert.equals(7, (sync.calls[0].base as { discoveryLevel: number }).discoveryLevel);
    });

    suite.test('syncDelta 回 skipped 時基準不前進，下一次的 delta 會包含被略過的變更', async () => {
        const sync = createFakeSync(true);
        const cloud = new CloudSaveSync(sync, createFakeSession(), () => undefined);
        cloud.onLoaded(snap(1));
        sync.nextOutcome = { status: 'skipped' };
        await cloud.onSaved(snap(2));
        sync.nextOutcome = { status: 'synced' };
        await cloud.onSaved(snap(3));
        assert.equals(1, (sync.calls[1].base as { discoveryLevel: number }).discoveryLevel, '略過的那次不應成為基準');
    });

    suite.test('衝突 merged：以事件帶的 snapshot 取代記憶體存檔並通知一次', async () => {
        const sync = createFakeSync(true);
        const session = createFakeSession();
        let notified = 0;
        const cloud = new CloudSaveSync(sync, session, () => { notified += 1; });
        await cloud.onConflictResolved({ status: 'merged', snapshot: snap(42) });
        assert.equals(1, session.applied.length, '應套用一次伺服器存檔');
        assert.equals(42, (session.applied[0] as unknown as { discoveryLevel: number }).discoveryLevel);
        assert.equals(1, notified, '應提示玩家一次');
    });

    suite.test('衝突 server-wins：同樣以伺服器存檔取代並通知', async () => {
        const session = createFakeSession();
        let notified = 0;
        const cloud = new CloudSaveSync(createFakeSync(true), session, () => { notified += 1; });
        await cloud.onConflictResolved({ status: 'server-wins', snapshot: snap(9), reason: 'test' });
        assert.equals(1, session.applied.length);
        assert.equals(1, notified);
    });

    suite.test('非衝突結果（synced／queued／failed）不取代記憶體存檔', async () => {
        const session = createFakeSession();
        let notified = 0;
        const cloud = new CloudSaveSync(createFakeSync(true), session, () => { notified += 1; });
        await cloud.onConflictResolved({ status: 'synced' });
        await cloud.onConflictResolved({ status: 'queued' });
        await cloud.onConflictResolved({ status: 'failed' });
        assert.equals(0, session.applied.length);
        assert.equals(0, notified);
    });

    return suite;
}

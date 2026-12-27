/**
 * CloudApplyFailureGuard.test.ts - 同步衝突套用丟錯：記憶體只套了一半，不可再自動存檔；重試成功才解除。
 */
import { assert, TestSuite } from './TestRunner';
import { CloudSaveSync } from '../assets/scripts/core/managers/CloudSaveSync';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

async function setup() {
    const adapter = new MemoryStorageAdapter();
    const session = new GameSession(1);
    session.setSaveService(new PlayerSaveService(adapter));
    await session.save();
    await session.load();
    const apply = session.applySnapshot.bind(session);
    const state = { broken: true, asked: 0, resolved: 0 };
    session.applySnapshot = async (snapshot) => { if (state.broken) throw new Error('apply broke'); await apply(snapshot); };
    const cloud = new CloudSaveSync({ isServerConfigured: () => true, syncDelta: async () => ({ status: 'synced' }) },
        session, () => { state.resolved++; }, () => [], () => { state.asked++; });
    const disk = async (): Promise<string> => JSON.stringify([await adapter.get('player.save'), await adapter.get('player.save.bak')]);
    const remote = JSON.parse(JSON.stringify(session.createSnapshot())) as PlayerSaveSnapshot;
    const conflict = (): Promise<void> => cloud.onConflictResolved({ status: 'server-wins', snapshot: remote } as unknown as Parameters<CloudSaveSync['onConflictResolved']>[0]);
    return { adapter, session, cloud, state, disk, conflict };
}

const rejects = async (job: () => Promise<unknown>): Promise<boolean> => {
    try { await job(); return false; } catch { return true; }
};

export function createCloudApplyFailureGuardSuite(): TestSuite {
    const suite = new TestSuite('CloudApplyFailureGuard');

    suite.test('a failed apply blocks saving, keeps a copy and asks to retry', async () => {
        const { adapter, session, state, disk, conflict } = await setup();
        const before = await disk();
        await conflict();
        assert.equals(1, state.asked);
        assert.equals(0, state.resolved);
        assert.isTrue(await rejects(() => session.save()));
        assert.equals(before, await disk());
        assert.isTrue((await adapter.get('player.save.loadfail')) !== null);
    });

    suite.test('retry stays blocked while it keeps failing, then unblocks on success', async () => {
        const { session, cloud, state, conflict } = await setup();
        await conflict();
        assert.isFalse(await cloud.retryApply());
        assert.isTrue(await rejects(() => session.save()));
        state.broken = false;
        assert.isTrue(await cloud.retryApply());
        assert.equals(1, state.resolved);
        assert.isFalse(await rejects(() => session.save()));
    });

    return suite;
}

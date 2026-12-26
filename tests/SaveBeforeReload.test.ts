/**
 * SaveBeforeReload.test.ts - no save may be lost or rolled back around a reload.
 */
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import { registerSaveCommands, type LocalSaveStore } from '../assets/scripts/core/api/localserver/SaveCommands';
import { registerSaveRestartCommands } from '../assets/scripts/core/api/localserver/SaveRestartCommands';
import type { PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { stampSnapshot } from '../assets/scripts/core/services/SnapshotOrder';
import { committed } from '../assets/scripts/core/storage/IndexedDbAdapter';
import { assert, TestSuite } from './TestRunner';

function setup() {
    const written: string[] = [];
    // The store only passes snapshots through, so a tagged object stands in for a full save.
    const store: LocalSaveStore = {
        load: async () => JSON.parse('{"tag":"disk"}'),
        save: async (snapshot) => { written.push(String(Reflect.get(snapshot, 'tag'))); },
        loadRev: async () => 0,
        lastLoadRecoveredFromBackup: () => false,
    };
    const api = new LocalApiAdapter();
    registerSaveCommands(api, store);
    registerSaveRestartCommands(api, () => ({
        describeCurrent: async () => null,
        describeRestartBackup: async () => null,
        restartWithBackup: async () => ({ ok: true }),
        restoreFromRestartBackup: async () => ({ ok: false, reason: 'NO_BACKUP' }),
    }));
    const snap = (tag: string): PlayerSaveSnapshot => stampSnapshot(JSON.parse(`{"tag":"${tag}"}`));
    const save = (snapshot: PlayerSaveSnapshot) => api.cmd('save.full', { snapshot });
    return { api, written, snap, save };
}

export function createSaveBeforeReloadSuite(): TestSuite {
    const suite = new TestSuite('SaveBeforeReload');

    suite.test('a queued older snapshot never overwrites a newer one written first', async () => {
        const { api, written, snap, save } = setup();
        const older = snap('older');
        const newer = snap('newer');
        await api.invoke('save.full', { snapshot: newer });
        const res = await save(older);
        assert.isTrue(res.ok, 'skipping is not an error');
        assert.equals('newer', written.join(','));
        await save(snap('next'));
        assert.equals('newer,next', written.join(','));
    });

    suite.test('after restart, late saves are ignored until a save is loaded', async () => {
        const { api, written, snap, save } = setup();
        const pending = save(snap('before'));
        await api.cmd('save.restart', {});
        await pending;
        await save(snap('late'));
        assert.equals('before', written.join(','));
        await api.query('save.load');
        await save(snap('after'));
        assert.equals('before,after', written.join(','));
    });

    suite.test('a failed restore keeps saving', async () => {
        const { api, written, snap, save } = setup();
        await api.cmd('save.restore', {});
        await save(snap('still'));
        assert.equals('still', written.join(','));
    });

    suite.test('a storage write resolves on commit and rejects on abort', async () => {
        const tx: IDBTransaction = JSON.parse('{}');
        const request: IDBRequest = JSON.parse('{}');
        let done = false;
        const ok = committed(tx, request).then(() => { done = true; });
        await Promise.resolve();
        assert.isFalse(done, 'not before the commit');
        tx.oncomplete?.call(tx, new Event('complete'));
        await ok;
        assert.isTrue(done);
        const bad = committed(tx, request).then(() => 'resolved', () => 'rejected');
        tx.onabort?.call(tx, new Event('abort'));
        assert.equals('rejected', await bad);
    });

    return suite;
}

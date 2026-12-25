/**
 * RestorePrecopy.test.ts - 「還原上一局」覆蓋前先另存現在這份，畫面要二次確認。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { settingsText } from '../assets/scripts/ui/coreux/SettingsText';
import { settingsConfirmScreen } from '../assets/scripts/ui/coreux/SettingsLayout';

const COPY_KEY = 'player.save.prerestore';

class NoCopyAdapter extends MemoryStorageAdapter {
    public refuse = false;
    public override async set<T>(key: string, value: T): Promise<void> {
        if (this.refuse && key === COPY_KEY) throw new Error('quota');
        await super.set(key, value);
    }
}

async function withBackup() {
    const adapter = new NoCopyAdapter();
    const service = new PlayerSaveService(adapter);
    const session = new GameSession(1);
    session.setSaveService(service);
    await session.save();
    assert.isTrue((await service.restartWithBackup(1000)).ok);
    return { adapter, service, session };
}

export function createRestorePrecopySuite(): TestSuite {
    const suite = new TestSuite('RestorePrecopy');

    suite.test('a damaged current save is copied unparsed before restore overwrites it', async () => {
        const { adapter, service } = await withBackup();
        await adapter.set('player.save', 'damaged{');
        assert.isTrue((await service.restoreFromRestartBackup(2000)).ok);
        const copy = await adapter.get<{ entries: Record<string, unknown> }>(COPY_KEY);
        assert.equals('damaged{', copy?.entries['player.save'] as string);
    });

    suite.test('a readable current save is copied too', async () => {
        const { adapter, service, session } = await withBackup();
        await session.save();
        const main = JSON.stringify(await adapter.get('player.save'));
        assert.isTrue((await service.restoreFromRestartBackup(2000)).ok);
        const copy = await adapter.get<{ entries: Record<string, unknown> }>(COPY_KEY);
        assert.equals(main, JSON.stringify(copy?.entries['player.save']));
    });

    suite.test('restore does nothing when the copy cannot be written', async () => {
        const { adapter, service } = await withBackup();
        await adapter.set('player.save', 'damaged{');
        adapter.refuse = true;
        assert.isFalse((await service.restoreFromRestartBackup(2000)).ok);
        assert.equals('damaged{', await adapter.get<string>('player.save'));
    });

    suite.test('settings: restore runs only after a second confirmation, with the danger button moved', async () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { SettingsPage } = require('../assets/scripts/ui/coreux/SettingsPage') as { SettingsPage: { prototype: object } };
        const calls: string[] = [];
        const page = Object.create(SettingsPage.prototype) as unknown as { _act: (a: string) => void; _step: string };
        const host = { runRestart: async (kind: string): Promise<boolean> => { calls.push(kind); return true; } };
        const node = { isValid: true, active: true };
        Object.assign(page, { _host: host, _page: { render: () => undefined }, node, _first: 'main', _step: 'restore', _busy: false, _armed: false, _status: '' });
        page._act('ok');
        await Promise.resolve();
        assert.equals(0, calls.length);
        page._act('ok');
        await Promise.resolve();
        assert.equals('restore', calls.join());

        const view = { kind: 'restore' as const, title: 't', body: 'b', ok: 'ok', current: null, backup: null, status: '', busy: false, messageOnly: false };
        const xOf = (again: boolean, name: string): number => {
            const item = settingsConfirmScreen(390, 844, { ...view, again }, settingsText()).items.find((i) => i.k === 'button' && i.name === name);
            return item ? item.x : -1;
        };
        assert.equals(xOf(false, 'Ok'), xOf(true, 'Cancel'), '連點兩下要落在取消上');
    });

    return suite;
}

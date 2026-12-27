/**
 * SaveLoadFailureGuard.test.ts - 讀檔失敗（非逾時）不可被當成新玩家把舊存檔蓋掉。
 * 讀檔失敗後：原始資料另存一份、禁止任何自動存檔，直到讀檔成功或玩家二次確認重新開始。
 */
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

const COPY_KEY = 'player.save.loadfail';

class FlakyAdapter extends MemoryStorageAdapter {
    public failKey: string | null = null;
    public override async get<T>(key: string): Promise<T | null> {
        if (key === this.failKey) { this.failKey = null; throw new Error('read blocked'); }
        return super.get<T>(key);
    }
}

async function seeded(viaApi = false) {
    const adapter = new FlakyAdapter();
    const writer = new GameSession(1);
    writer.setSaveService(new PlayerSaveService(adapter));
    await writer.save();
    await writer.save();
    const service = new PlayerSaveService(adapter);
    const session = new GameSession(2);
    const bundle = createLocalApi(service);
    session.setSaveService(viaApi ? new ApiSaveGateway(bundle.api, service) : service);
    const disk = async (): Promise<string> => JSON.stringify([await adapter.get('player.save'), await adapter.get('player.save.bak')]);
    return { adapter, service, session, api: bundle.api, disk, original: await disk() };
}

const rejects = async (job: () => Promise<unknown>): Promise<boolean> => {
    try { await job(); return false; } catch { return true; }
};

/** 開場流程：讀檔失敗後仍嘗試存兩次（第一次把舊檔擠到備份，第二次蓋掉備份） */
async function openingSavesTwice(session: GameSession): Promise<void> {
    await rejects(() => session.save());
    await rejects(() => session.save());
}

interface LobbyFake {
    node: { isValid: boolean };
    calls: string[];
    [key: string]: unknown;
}

function lobbyFake(failures: number, answers: Array<'retry' | 'restart'>, confirm: boolean[]): LobbyFake {
    const calls: string[] = [];
    return {
        node: { isValid: true },
        calls,
        _startSaveLoad: async () => { calls.push('load'); if (failures-- > 0) throw new Error('read blocked'); return true; },
        _applyLoadedSave: (loaded: boolean) => { calls.push('apply'); return loaded; },
        _waitSaveLoadRetry: async () => { calls.push('timeout-modal'); return true; },
        _askSaveLoadFailed: async () => { calls.push('failed-modal'); return answers.shift() ?? 'retry'; },
        _confirmAbandonSave: async () => { calls.push('confirm-modal'); return confirm.shift() ?? false; },
        _abandonSaveAndReload: async () => { calls.push('abandon'); return false; },
    };
}

type LoadProto = { prototype: { _loadPlayerSave(this: LobbyFake): Promise<boolean> } };

/** 用 require 載入：靜態 import 會把整個大廳拉進測試的型別檢查 */
const runLobbyLoad = (fake: LobbyFake): Promise<boolean> => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene') as { LobbyScene: LoadProto };
    return LobbyScene.prototype._loadPlayerSave.call(fake);
};

export function createSaveLoadFailureGuardSuite(): TestSuite {
    const suite = new TestSuite('SaveLoadFailureGuard');

    suite.test('a failed read followed by two opening saves leaves main and backup untouched', async () => {
        const { adapter, session, disk, original } = await seeded();
        adapter.failKey = 'player.save';
        assert.isTrue(await rejects(() => session.load()));
        await openingSavesTwice(session);
        assert.equals(original, await disk());
    });

    suite.test('an applySnapshot error also blocks saving', async () => {
        const { session, disk, original } = await seeded();
        session.applySnapshot = async () => { throw new Error('apply broke'); };
        assert.isTrue(await rejects(() => session.load()));
        await openingSavesTwice(session);
        assert.equals(original, await disk());
    });

    suite.test('the block also covers the save API (save.full through the gateway)', async () => {
        const { adapter, session, api, disk, original } = await seeded(true);
        adapter.failKey = 'player.save';
        assert.isTrue(await rejects(() => session.load()));
        await openingSavesTwice(session);
        await api.cmd('save.full', { snapshot: session.createSnapshot() });
        assert.equals(original, await disk());
    });

    suite.test('the stored data is copied verbatim on failure', async () => {
        const { adapter, session } = await seeded();
        const main = JSON.stringify(await adapter.get('player.save'));
        session.applySnapshot = async () => { throw new Error('apply broke'); };
        await rejects(() => session.load());
        const copy = await adapter.get<{ entries: Record<string, unknown> }>(COPY_KEY);
        assert.equals(main, JSON.stringify(copy?.entries['player.save']));
    });

    suite.test('a damaged save is copied unparsed', async () => {
        const { adapter, session } = await seeded();
        await adapter.set('player.save', 'not-a-save{');
        await adapter.delete('player.save.bak');
        assert.isTrue(await rejects(() => session.load()));
        const copy = await adapter.get<{ entries: Record<string, unknown> }>(COPY_KEY);
        assert.equals('not-a-save{', copy?.entries['player.save'] as string);
    });

    suite.test('a successful retry allows saving again', async () => {
        const { adapter, session, disk, original } = await seeded(true);
        adapter.failKey = 'player.save';
        await rejects(() => session.load());
        assert.isTrue(await session.load());
        await session.save();
        assert.isTrue(original !== await disk());
    });

    suite.test('an explicit abandon keeps the copy, removes the save and keeps old memory blocked', async () => {
        const { adapter, service, session } = await seeded();
        const main = JSON.stringify(await adapter.get('player.save'));
        session.applySnapshot = async () => { throw new Error('apply broke'); };
        await rejects(() => session.load());
        assert.isTrue(await service.abandonUnreadableSave());
        const copy = await adapter.get<{ entries: Record<string, unknown> }>(COPY_KEY);
        assert.equals(main, JSON.stringify(copy?.entries['player.save']));
        assert.equals(null, await adapter.get('player.save'));
        assert.isTrue(await rejects(() => session.save()));
    });

    suite.test('abandon does nothing when the old data cannot be copied', async () => {
        const { adapter, service, disk, original } = await seeded();
        adapter.failKey = 'player.save';
        assert.isFalse(await service.abandonUnreadableSave());
        assert.equals(original, await disk());
    });

    suite.test('lobby: a non-timeout load error asks to retry instead of starting a new game', async () => {
        const fake = lobbyFake(2, ['retry', 'retry'], []);
        assert.isTrue(await runLobbyLoad(fake));
        assert.equals('load,failed-modal,load,failed-modal,load,apply', fake.calls.join(','));
    });

    suite.test('lobby: restarting needs a second confirmation; cancel goes back', async () => {
        const fake = lobbyFake(2, ['restart', 'retry'], [false]);
        assert.isTrue(await runLobbyLoad(fake));
        assert.equals('load,failed-modal,confirm-modal,load,failed-modal,load,apply', fake.calls.join(','));
    });

    suite.test('lobby: a confirmed restart abandons; if that fails the player is asked again', async () => {
        const fake = lobbyFake(2, ['restart', 'retry'], [true]);
        assert.isTrue(await runLobbyLoad(fake));
        assert.equals('load,failed-modal,confirm-modal,abandon,load,failed-modal,load,apply', fake.calls.join(','));
    });

    return suite;
}

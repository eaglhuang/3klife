/** 舊分頁在存檔前先重讀（回大廳）也要停存；自己的寫入、匯入、重新開始、還原、轉向重載、戰後回大廳不可誤判。 */
import { assert, TestSuite } from './TestRunner';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { ApiSaveGateway } from '../assets/scripts/core/api/localserver/ApiSaveGateway';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { createApiSaveExportPort, exportSave, importSave } from '../assets/scripts/core/services/PlayerSaveExport';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { DataStorageAdapter } from '../assets/scripts/core/storage/DataStorageAdapter';

function openTab(db: DataStorageAdapter) {
    const service = new PlayerSaveService(db);
    const session = new GameSession(5);
    const api = createLocalApi(service).api;
    session.setSaveService(new ApiSaveGateway(api, service));
    session.setAutoSave(false);
    return { service, session, api };
}

async function startedTab() {
    const db = new MemoryStorageAdapter();
    const tab = openTab(db);
    await tab.session.load();
    await tab.session.save();
    return { db, tab };
}

const rejects = async (job: () => Promise<unknown>): Promise<boolean> => {
    try { await job(); return false; } catch { return true; }
};

/** 同一分頁：重讀、再存，全程不可被當成舊分頁 */
async function assertStillLive(tab: ReturnType<typeof openTab>): Promise<void> {
    await tab.session.load();
    assert.isFalse(tab.service.staleTab);
    await tab.session.save();
    await tab.session.load();
    assert.isTrue(await tab.service.writable());
}

export function createSaveStaleOnReloadSuite(): TestSuite {
    const suite = new TestSuite('SaveStaleOnReload');

    suite.test('別的分頁寫過後，舊分頁重讀就停存，磁碟不被蓋掉', async () => {
        const { db, tab: old } = await startedTab();
        const fresh = openTab(db);
        await fresh.session.load();
        await fresh.session.save();
        const disk = JSON.stringify(await db.get('player.save'));
        await old.session.load();
        assert.isTrue(old.service.staleTab);
        assert.isTrue(await rejects(() => old.session.save()));
        assert.equals(disk, JSON.stringify(await db.get('player.save')));
        await assertStillLive(fresh);
    });

    suite.test('戰後回大廳／轉向重載（存完立刻重讀，含存檔還沒寫完就讀）不誤判', async () => {
        const { tab } = await startedTab();
        for (let i = 0; i < 3; i++) await assertStillLive(tab);
        const writing = tab.session.save();
        const reading = tab.session.load();
        await Promise.all([writing, reading]);
        assert.isFalse(tab.service.staleTab);
        await assertStillLive(tab);
    });

    suite.test('匯入存檔後重讀不誤判', async () => {
        const { tab } = await startedTab();
        const port = createApiSaveExportPort(tab.api);
        const text = await exportSave(port);
        assert.isTrue((await importSave(port, text)).ok);
        await assertStillLive(tab);
    });

    suite.test('重新開始、還原上一局後重讀不誤判', async () => {
        const { tab } = await startedTab();
        assert.isTrue((await tab.service.restartWithBackup(1)).ok);
        await assertStillLive(tab);
        assert.isTrue((await tab.service.restoreFromRestartBackup(2)).ok);
        await assertStillLive(tab);
    });

    suite.test('重新整理後的新分頁（含還原當下沒讀過檔）不誤判', async () => {
        const { db, tab } = await startedTab();
        assert.isTrue((await tab.service.restartWithBackup(1)).ok);
        assert.isTrue((await openTab(db).service.restoreFromRestartBackup(2)).ok);
        await assertStillLive(openTab(db));
    });

    suite.test('清檔後同一分頁重讀不誤判', async () => {
        const { tab } = await startedTab();
        await tab.service.clear();
        await assertStillLive(tab);
    });

    return suite;
}

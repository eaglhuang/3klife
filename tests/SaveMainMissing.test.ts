/**
 * SaveMainMissing.test.ts - 主檔不見、只剩備份：讀備份，不可當成新玩家把備份蓋掉。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PrefixedStorageAdapter } from '../assets/scripts/core/storage/QaSaveSlot';

async function backupOnly() {
    const db = new MemoryStorageAdapter();
    const writer = new GameSession(1);
    writer.setSaveService(new PlayerSaveService(db));
    await writer.save();
    await writer.save();
    await db.delete('player.save');
    const service = new PlayerSaveService(db);
    const session = new GameSession(2);
    session.setSaveService(service);
    return { db, service, session };
}

const rejects = async (job: () => Promise<unknown>): Promise<boolean> => {
    try { await job(); return false; } catch { return true; }
};

export function createSaveMainMissingSuite(): TestSuite {
    const suite = new TestSuite('SaveMainMissing');

    suite.test('主檔不見：讀回備份並標記，之後存檔補回主檔、備份不受損', async () => {
        const { db, service, session } = await backupOnly();
        const backup = JSON.stringify(await db.get('player.save.bak'));
        assert.isTrue(await session.load());
        assert.isTrue(service.lastLoadRecoveredFromBackup());
        await session.save();
        assert.isTrue((await db.get('player.save')) !== null);
        assert.equals(backup, JSON.stringify(await db.get('player.save.bak')));
    });

    suite.test('主檔不見且備份壞掉：讀檔丟錯、禁止存檔、備份原樣保留', async () => {
        const { db, service, session } = await backupOnly();
        await db.set('player.save.bak', { broken: true });
        assert.isTrue(await rejects(() => session.load()));
        assert.isTrue(service.saveBlocked);
        assert.isTrue(await rejects(() => session.save()));
        assert.equals(null, await db.get('player.save'));
        assert.equals('{"broken":true}', JSON.stringify(await db.get('player.save.bak')));
    });

    for (const failKey of ['player.save.bak', 'player.save']) {
        suite.test(`清檔刪到 ${failKey} 失敗：讀得到的只會是最新主檔，舊備份不復活`, async () => {
            const db = new (class extends MemoryStorageAdapter {
                public failDelete = '';
                public override async delete(key: string): Promise<void> {
                    if (key === this.failDelete) throw new Error('io');
                    return super.delete(key);
                }
            })();
            await db.set('player.save', { n: 'newest' });
            await db.set('player.save.bak', { n: 'older' });
            db.failDelete = failKey;
            assert.isTrue(await rejects(() => new PlayerSaveService(db).clear()));
            assert.equals('{"n":"newest"}', JSON.stringify(await db.get('player.save')));
        });
    }

    suite.test('QA 全新槽：清主檔時備份一起清，仍從新手局開始', async () => {
        const db = new MemoryStorageAdapter();
        await db.set('qa.player.save', { old: 1 });
        await db.set('qa.player.save.bak', { old: 2 });
        await db.set('player.save.bak', { real: true });
        await new PrefixedStorageAdapter(db, 'qa.').init();
        assert.equals(null, await db.get('qa.player.save.bak'));
        assert.isTrue((await db.get('player.save.bak')) !== null);
    });

    return suite;
}

/**
 * SaveAbandonFailure.test.ts - 放棄壞檔時清到一半失敗：不可卡在不能存檔，也不可讓玩家進新局。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

const KEYS = ['player.save', 'player.save.bak', 'rollup_history', 'sync.meta'];

class BrokenAdapter extends MemoryStorageAdapter {
    public failDelete: string | null = null;
    /** 刪除失敗之後連寫回也失敗 */
    public writesDie = false;
    private _dead = false;
    public override async delete(key: string): Promise<void> {
        if (key === this.failDelete) { this._dead = this.writesDie; throw new Error('io'); }
        return super.delete(key);
    }
    public override async set<T>(key: string, value: T): Promise<void> {
        if (this._dead && KEYS.indexOf(key) >= 0) throw new Error('io');
        return super.set(key, value);
    }
    public heal(): void { this.failDelete = null; this._dead = false; }
}

async function setup() {
    const db = new BrokenAdapter();
    const writer = new GameSession(1);
    writer.setSaveService(new PlayerSaveService(db));
    await writer.save();
    await writer.save();
    await db.set('rollup_history', { n: 1 });
    await db.set('sync.meta', { seq: 2 });
    const service = new PlayerSaveService(db);
    const session = new GameSession(2);
    session.setSaveService(service);
    const disk = async (): Promise<string> => JSON.stringify(await Promise.all(KEYS.map((key) => db.get(key))));
    return { db, service, session, disk, original: await disk() };
}

const rejects = async (job: () => Promise<unknown>): Promise<boolean> => {
    try { await job(); return false; } catch { return true; }
};

export function createSaveAbandonFailureSuite(): TestSuite {
    const suite = new TestSuite('SaveAbandonFailure');

    for (const key of KEYS) {
        suite.test(`清到 ${key} 失敗：資料放回原樣、讀檔後可以正常存檔`, async () => {
            const { db, service, session, disk, original } = await setup();
            await service.reportSessionLoad(false);
            db.failDelete = key;
            assert.isFalse(await service.abandonUnreadableSave());
            assert.equals(original, await disk());
            db.heal();
            assert.isTrue(await session.load());
            assert.isFalse(service.saveBlocked);
            await session.save();
        });
    }

    suite.test('放不回去：讀檔丟錯不進新局、禁止存檔；再放棄一次成功才解除', async () => {
        const { db, service, session } = await setup();
        await service.reportSessionLoad(false);
        db.writesDie = true;
        db.failDelete = 'player.save.bak';
        assert.isFalse(await service.abandonUnreadableSave());
        assert.isTrue(await rejects(() => session.load()));
        assert.isTrue(await rejects(() => session.save()));
        db.heal();
        assert.isTrue(await service.abandonUnreadableSave());
        assert.equals(null, await db.get('player.save'));
    });

    return suite;
}

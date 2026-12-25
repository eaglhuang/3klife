/**
 * SaveLoadfailCopies.test.ts - 讀檔失敗的原樣副本：保留最近兩份＋進度最多的一份；空局不可擠掉舊進度。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';

const COPIES = ['player.save.loadfail', 'player.save.loadfail.prev', 'player.save.loadfail.best'];

class QuotaAdapter extends MemoryStorageAdapter {
    public full: (() => Promise<boolean>) | null = null;
    public noRoomFor: string | null = null;
    public override async set<T>(key: string, value: T): Promise<void> {
        if (key === this.noRoomFor || (key === 'player.save' && this.full && await this.full())) {
            throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
        }
        return super.set(key, value);
    }
}

const game = (seasons: number, tag = '') => ({ tag, gameTime: { totalSeasonsElapsed: seasons } });

/** 目前留著的各份副本的季數 */
async function kept(db: MemoryStorageAdapter): Promise<number[]> {
    const out: number[] = [];
    for (const key of COPIES) {
        const copy = await db.get<{ entries: Record<string, { gameTime: { totalSeasonsElapsed: number } }> }>(key);
        if (copy) out.push(copy.entries['player.save'].gameTime.totalSeasonsElapsed);
    }
    return out;
}

async function failWith(db: MemoryStorageAdapter, main: unknown): Promise<void> {
    await db.set('player.save', main);
    await new PlayerSaveService(db).reportSessionLoad(false);
}

export function createSaveLoadfailCopiesSuite(): TestSuite {
    const suite = new TestSuite('SaveLoadfailCopies');

    suite.test('重新開始後新局連續讀檔失敗：進度最多的舊副本一直留著', async () => {
        const db = new MemoryStorageAdapter();
        await failWith(db, game(31));
        await failWith(db, game(0, 'a'));
        assert.equals('0,31', (await kept(db)).join(','));
        for (const [n, tag] of [[0, 'b'], [1, 'c'], [2, 'd'], [2, 'd']] as const) await failWith(db, game(n, tag));
        assert.equals('2,1,31', (await kept(db)).join(','));
    });

    suite.test('舊副本搬不過去（空間不足）：不覆蓋，放棄舊檔回 false', async () => {
        const db = new QuotaAdapter();
        await failWith(db, game(31));
        await db.set('player.save', game(0));
        db.noRoomFor = COPIES[1];
        assert.isFalse(await new PlayerSaveService(db).abandonUnreadableSave());
        assert.equals('31', (await kept(db)).join(','));
        assert.isTrue((await db.get('player.save')) !== null);
    });

    suite.test('正常存檔空間不足：先清進度少的副本，進度最多的最後才清', async () => {
        const db = new QuotaAdapter();
        await failWith(db, game(31));
        await failWith(db, game(0, 'a'));
        await failWith(db, game(1, 'b'));
        await db.delete('player.save');
        const session = new GameSession(1);
        session.setSaveService(new PlayerSaveService(db));
        db.full = async () => (await kept(db)).length > 1;
        await session.save();
        assert.equals('31', (await kept(db)).join(','));
        db.full = async () => (await kept(db)).length > 0;
        await session.save();
        assert.equals(0, (await kept(db)).length);
    });

    return suite;
}

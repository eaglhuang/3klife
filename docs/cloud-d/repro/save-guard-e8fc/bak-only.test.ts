// 要在只剩備份改讀備份的程式上跑（ecd7486305 之後）。紅＝沒守住。
import { TestSuite, assert } from '../../../../tests/TestRunner';
import { prodWiring } from '../prod-wiring';
import { CloudSaveSync } from '../../../../assets/scripts/core/managers/CloudSaveSync';
import { GameSession } from '../../../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../../../assets/scripts/core/storage/MemoryStorageAdapter';
import { generals, data, InMemoryRosterStore } from '../life-save/common';

const MAIN = 'player.save', BAK = 'player.save.bak', COPY = 'player.save.loadfail', REV = 'player.save.rev';

class Flaky extends MemoryStorageAdapter {
    public failGets = 0;
    public failSets = new Set<string>();
    public failDeletes = new Set<string>();
    public override async delete(key: string): Promise<void> {
        if (this.failDeletes.delete(key)) throw new Error('delete blocked');
        return super.delete(key);
    }
    public override async get<T>(key: string): Promise<T | null> {
        if (this.failGets > 0 && key === MAIN) { this.failGets--; throw new Error('read blocked'); }
        return super.get<T>(key);
    }
    public override async set<T>(key: string, value: T): Promise<void> {
        if (this.failSets.has(key)) throw new Error('QuotaExceededError');
        return super.set(key, value);
    }
}

/** 一次「開遊戲」：接法照 ServiceLoader（見 ../prod-wiring.ts） */
function boot(db: Flaky) {
    const service = new PlayerSaveService(db);
    const { gateway, api } = prodWiring(service);
    const session = new GameSession(5);
    const roster = new InMemoryRosterStore();
    session.setRosterStore(roster);
    session.setSaveService(gateway);
    session.setAutoSave(false);
    session.setRandomSource(() => 0.5);
    session.setGeneralTemplates(generals);
    session.configureFamily(data('family-config'));
    session.configureOccupancyMatrix(data('occupancy-matrix'));
    return { service, session, roster, api };
}

async function played(seasons: number): Promise<Flaky> {
    const db = new Flaky();
    const g = boot(db);
    await g.session.startNewGameWithStarters(5, generals, {});
    for (let i = 0; i < seasons; i++) await g.session.advanceSeason();
    await g.session.save();
    await g.session.save();
    return db;
}

const seasonOf = (snap: any): number | null => snap?.gameTime?.totalSeasonsElapsed ?? null;
const disk = async (db: Flaky) => ({
    main: seasonOf(await db.get(MAIN)), bak: seasonOf(await db.get(BAK)),
    copy: seasonOf((await db.get<any>(COPY))?.entries?.[MAIN]), rev: await db.get(REV),
});
const raw = async (db: Flaky) => JSON.stringify([await db.get(MAIN), await db.get(BAK), await db.get(REV)]);
const fails = async (job: () => Promise<unknown>) => { try { await job(); return false; } catch { return true; } };
const tryDo = (job: () => Promise<unknown>) => job().catch(() => undefined);
const note = (label: string, v: unknown) => (globalThis as any).process.stdout.write(`  [${label}] ${JSON.stringify(v)}\n`);

export function createBakOnlySuite(): TestSuite {
    const suite = new TestSuite('只剩備份');

    /** 主檔第 4 季、備份第 3 季 */
    async function twoVersions() {
        const db = await played(3);
        const g = boot(db);
        await g.session.load();
        await g.session.advanceSeason();
        await g.session.save();
        const d = await disk(db);
        assert.isTrue(d.main === 4 && d.bak === 3, '前提');
        return db;
    }

    suite.test('只剩好的備份：讀得回、讀回後第一次存檔不被自己擋下', async () => {
        const db = await twoVersions();
        await db.delete(MAIN);
        const g = boot(db);
        assert.isTrue(await g.session.load());
        assert.equals(3, g.session.gameTime.totalSeasonsElapsed);
        const rev = await db.get<number>(REV);
        await g.session.save();
        await g.session.advanceSeason();
        await g.session.save();
        const d = await disk(db);
        note('讀回備份後存檔', { revBefore: rev, ...d });
        assert.equals(4, d.main);
        assert.isFalse(g.service.saveBlocked);
    });

    suite.test('只剩壞的備份：讀檔丟錯、不可存、原樣另存；重新開始後能開新局', async () => {
        const db = await twoVersions();
        await db.delete(MAIN);
        await db.set(BAK, { broken: true });
        const g = boot(db);
        assert.isTrue(await fails(() => g.session.load()));
        assert.isTrue(await fails(() => g.session.save()));
        assert.isTrue((await db.get<any>(COPY))?.entries?.[BAK]?.broken === true, '壞備份要另存');
        assert.isTrue(await g.service.abandonUnreadableSave());
        const n = boot(db);
        assert.isFalse(await n.session.load());
        await n.session.startNewGameWithStarters(7, generals, {});
        await n.session.save();
        assert.equals(0, (await disk(db)).main);
    });

    suite.test('兩者都沒有：當新玩家，可開局存檔', async () => {
        const db = await twoVersions();
        await db.delete(MAIN);
        await db.delete(BAK);
        const n = boot(db);
        assert.isFalse(await n.session.load());
        await n.session.startNewGameWithStarters(7, generals, {});
        await n.session.save();
        assert.equals(0, (await disk(db)).main);
    });

    suite.test('重新開始清檔中斷在主檔與備份之間：重開不可讀到落後一版的舊局', async () => {
        const db = await twoVersions();
        const real = db.delete.bind(db);
        let seen = 0;
        (db as any).delete = async (key: string) => {
            if ((key === MAIN || key === BAK) && ++seen === 2) throw new Error('interrupted');
            return real(key);
        };
        const r = await boot(db).service.restartWithBackup(1);
        (db as any).delete = real;
        const n = boot(db);
        const loaded = await n.session.load();
        const got = loaded ? n.session.gameTime.totalSeasonsElapsed : null;
        note('中斷後重開', { restart: r, loaded: got, ...(await disk(db)) });
        assert.isTrue(got === null || got === 4, `讀到落後的第 ${got} 季`);
    });

    return suite;
}

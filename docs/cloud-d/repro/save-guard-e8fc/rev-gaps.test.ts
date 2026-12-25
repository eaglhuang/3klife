// 要在含兩分頁防護的程式上跑（99f420a4f6 之後）。紅＝沒守住。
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

export function createRevGapSuite(): TestSuite {
    const suite = new TestSuite('版本戳空隙');

    /** 分頁 B 停在版本 n；回傳 A 重新開始後、新局存到同一個版本 n 的狀態 */
    async function reachSameRev(restoreInstead: boolean) {
        const db = await played(3);
        const b = boot(db);
        await b.session.load();
        await b.session.save();
        const n = (await db.get<number>(REV)) as number;
        assert.isTrue((await boot(db).service.restartWithBackup(1)).ok);
        const a = boot(db);
        if (restoreInstead) {
            await a.session.startNewGameWithStarters(9, generals, {});
            await a.session.save();
            assert.isTrue((await boot(db).service.restoreFromRestartBackup(2)).ok);
        } else {
            await a.session.startNewGameWithStarters(9, generals, {});
            await a.session.save();
        }
        const c = boot(db);
        await c.session.load();
        for (let i = 0; i < 40 && ((await db.get<number>(REV)) ?? 0) < n; i++) await c.session.save();
        note('版本號（目標, 實際）', [n, await db.get(REV)]);
        return { db, b, n };
    }

    suite.test('(a) 重新開始後新局剛好數到舊分頁的版本號：舊分頁不可寫回舊局', async () => {
        const { db, b, n } = await reachSameRev(false);
        await tryDo(() => b.session.save());
        const d = await disk(db);
        note('重號後舊分頁存檔', { n, ...d });
        assert.equals(0, d.main, '新局被舊分頁的第 3 季蓋回');
    });

    suite.test('(a2) 重新開始→還原之後版本號再數到舊分頁的號：舊分頁不可蓋掉之後的進度', async () => {
        const db = await played(3);
        const b = boot(db);
        await b.session.load();
        await b.session.save();
        const n = (await db.get<number>(REV)) as number;
        assert.isTrue((await boot(db).service.restartWithBackup(1)).ok);
        const fresh = boot(db);
        await fresh.session.startNewGameWithStarters(9, generals, {});
        await fresh.session.save();
        assert.isTrue((await boot(db).service.restoreFromRestartBackup(2)).ok);
        const c = boot(db);
        await c.session.load();
        await c.session.advanceSeason();
        for (let i = 0; i < 40 && ((await db.get<number>(REV)) ?? 0) < n; i++) await c.session.save();
        const at = await disk(db);
        await tryDo(() => b.session.save());
        const d = await disk(db);
        note('還原後重號', { n, before: at, after: d });
        assert.equals(at.main, d.main, '舊分頁蓋掉還原後又玩出的進度');
    });

    suite.test('(b) 沒有版本戳的舊存檔：一分頁還原後，另一分頁不可蓋掉', async () => {
        const db = await played(3);
        assert.isTrue((await boot(db).service.restartWithBackup(1)).ok);
        const fresh = boot(db);
        await fresh.session.startNewGameWithStarters(9, generals, {});
        await fresh.session.save();
        await db.delete(REV); // 版本戳出現以前寫下的存檔
        const a = boot(db), b = boot(db);
        await a.session.load();
        await b.session.load();
        await b.api.cmd('save.restore', {});
        assert.equals(3, (await disk(db)).main);
        await tryDo(() => a.session.save());
        const d = await disk(db);
        note('舊分頁存檔後', d);
        assert.equals(3, d.main, '還原回來的第 3 季被舊分頁蓋掉');
    });

    suite.test('(b2) 沒有版本戳的舊存檔：一分頁重新開始後，另一分頁不可把舊局寫回', async () => {
        const db = await played(3);
        await db.delete(REV);
        const a = boot(db);
        await a.session.load();
        assert.isTrue((await boot(db).service.restartWithBackup(1)).ok);
        await tryDo(() => a.session.save());
        const d = await disk(db);
        note('舊分頁存檔後', d);
        assert.equals(null, d.main, '清掉的舊局被寫回');
    });

    return suite;
}

// 要在含 e8fc3001e1（讀檔保護）的程式上跑。案例描述的是「應該守住」的行為：紅＝沒守住。
import { TestSuite, assert } from '../../../../tests/TestRunner';
import { createLocalApi } from '../../../../assets/scripts/core/api/localserver/createLocalApi';
import { ApiSaveGateway } from '../../../../assets/scripts/core/api/localserver/ApiSaveGateway';
import { CloudSaveSync } from '../../../../assets/scripts/core/managers/CloudSaveSync';
import { GameSession } from '../../../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../../../assets/scripts/core/storage/MemoryStorageAdapter';
import { generals, data, InMemoryRosterStore } from '../life-save/common';

const MAIN = 'player.save', BAK = 'player.save.bak', COPY = 'player.save.loadfail', REV = 'player.save.rev';

class Flaky extends MemoryStorageAdapter {
    public failGets = 0;
    public failSets = new Set<string>();
    public override async get<T>(key: string): Promise<T | null> {
        if (this.failGets > 0 && key === MAIN) { this.failGets--; throw new Error('read blocked'); }
        return super.get<T>(key);
    }
    public override async set<T>(key: string, value: T): Promise<void> {
        if (this.failSets.has(key)) throw new Error('QuotaExceededError');
        return super.set(key, value);
    }
}

/** 一次「開遊戲」：和 ServiceLoader 一樣，讀寫走本機 API，保護旗標掛在同一個存檔服務 */
function boot(db: Flaky) {
    const service = new PlayerSaveService(db);
    const bundle = createLocalApi(service);
    const session = new GameSession(5);
    const roster = new InMemoryRosterStore();
    session.setRosterStore(roster);
    session.setSaveService(new ApiSaveGateway(bundle.api, service));
    session.setAutoSave(false);
    session.setRandomSource(() => 0.5);
    session.setGeneralTemplates(generals);
    session.configureFamily(data('family-config'));
    session.configureOccupancyMatrix(data('occupancy-matrix'));
    return { service, session, roster };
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
const note = (label: string, v: unknown) => (globalThis as any).process.stdout.write(`  [${label}] ${JSON.stringify(v)}\n`);

export function createSaveGuardBreakSuite(): TestSuite {
    const suite = new TestSuite('存檔保護破壞測試 e8fc3001e1');

    suite.test('連續失敗兩次：主檔／備份／版本戳不動，原始副本留著；第三次成功後可以存檔', async () => {
        const db = await played(3);
        const before = await raw(db);
        const g = boot(db);
        for (let i = 0; i < 2; i++) {
            db.failGets = 1;
            assert.isTrue(await fails(() => g.session.load()));
            assert.isTrue(await fails(() => g.session.save()), '失敗期間不可存檔');
        }
        assert.equals(before, await raw(db));
        assert.equals(3, (await disk(db)).copy);
        assert.isTrue(await g.session.load());
        const rev = (await disk(db)).rev as number;
        await g.session.advanceSeason();
        g.session.setAutoSave(true);
        await g.session.setOpeningPhase('intro');
        const d = await disk(db);
        note('重試成功後', d);
        assert.equals(4, d.main, '自動存檔要恢復');
        assert.isTrue((d.rev as number) > rev, '版本戳要遞增');
    });

    suite.test('失敗當下關分頁，重開再失敗、再重開：檔案不動', async () => {
        const db = await played(3);
        const before = await raw(db);
        for (let i = 0; i < 2; i++) { db.failGets = 1; assert.isTrue(await fails(() => boot(db).session.load())); }
        assert.equals(before, await raw(db));
        const g = boot(db);
        assert.isTrue(await g.session.load());
        assert.equals(3, g.session.gameTime.totalSeasonsElapsed);
    });

    suite.test('套用到一半丟錯（名冊寫入爆掉）：主檔／備份不動、不可存檔', async () => {
        const db = await played(3);
        const before = await raw(db);
        const g = boot(db);
        (g.roster as any).replaceAll = () => { throw new Error('quota'); };
        (g.roster as any).save = (g.roster as any).replaceAll;
        const threw = await fails(() => g.session.load());
        note('套用丟錯', threw);
        if (threw) assert.isTrue(await fails(() => g.session.save()));
        assert.equals(before, await raw(db));
    });

    suite.test('失敗後雲端衝突套回較舊的伺服器檔：本機較新的進度應仍在某處', async () => {
        const old = await played(1);
        const serverSnap = await old.get<any>(MAIN);
        const db = await played(3);
        const g = boot(db);
        db.failGets = 1;
        assert.isTrue(await fails(() => g.session.load()));
        const cloud = new CloudSaveSync({ isServerConfigured: () => true, syncDelta: async () => ({ status: 'skipped' }) } as any, g.session as any, () => undefined);
        await cloud.onConflictResolved({ status: 'server-wins', snapshot: serverSnap } as any);
        await g.session.save();
        await g.session.save();
        const d = await disk(db);
        note('雲端套用後存兩次', d);
        assert.isTrue(d.main === 3 || d.bak === 3 || d.copy === 3, '第 3 季進度完全不見');
    });

    suite.test('兩個分頁：A 讀檔失敗被擋，B 正常玩；A 重試成功拿到 B 的最新進度', async () => {
        const db = await played(3);
        const a = boot(db), b = boot(db);
        db.failGets = 1;
        assert.isTrue(await fails(() => a.session.load()));
        await b.session.load();
        await b.session.advanceSeason();
        await b.session.save();
        assert.isTrue(await fails(() => a.session.save()));
        assert.equals(4, (await disk(db)).main);
        await a.session.load();
        assert.equals(4, a.session.gameTime.totalSeasonsElapsed);
    });

    suite.test('兩個分頁都讀成功：舊分頁存檔不應蓋掉另一分頁較新的進度', async () => {
        const db = await played(3);
        const a = boot(db), b = boot(db);
        await a.session.load();
        await b.session.load();
        for (let i = 0; i < 2; i++) await b.session.advanceSeason();
        await b.session.save();
        await a.session.save();
        await a.session.save();
        const d = await disk(db);
        note('舊分頁存兩次後', d);
        assert.isTrue(d.main === 5 || d.bak === 5 || d.copy === 5, '第 5 季進度完全不見');
    });

    suite.test('玩家選重新開始：舊檔進副本、重新載入後能開新局存檔', async () => {
        const db = await played(3);
        const g = boot(db);
        db.failGets = 1;
        assert.isTrue(await fails(() => g.session.load()));
        assert.isTrue(await g.service.abandonUnreadableSave());
        assert.isTrue(await fails(() => g.session.save()), '放棄後舊記憶體不可存');
        const n = boot(db);
        assert.isFalse(await n.session.load());
        await n.session.startNewGameWithStarters(7, generals, {});
        await n.session.save();
        const d = await disk(db);
        note('重開新局', d);
        assert.equals(0, d.main);
        assert.equals(3, d.copy);
    });

    suite.test('重新開始時副本寫不進去：舊檔不可清', async () => {
        const db = await played(3);
        const before = await raw(db);
        const g = boot(db);
        db.failGets = 1;
        assert.isTrue(await fails(() => g.session.load()));
        db.failSets.add(COPY);
        assert.isFalse(await g.service.abandonUnreadableSave());
        assert.equals(before, await raw(db));
    });

    suite.test('先後兩次重新開始：第一次的舊進度應仍找得回', async () => {
        const db = await played(3);
        for (let round = 0; round < 2; round++) {
            const g = boot(db);
            db.failGets = 1;
            assert.isTrue(await fails(() => g.session.load()));
            assert.isTrue(await g.service.abandonUnreadableSave());
            const n = boot(db);
            await n.session.load();
            await n.session.startNewGameWithStarters(7 + round, generals, {});
            await n.session.save();
        }
        const d = await disk(db);
        note('兩次重新開始後', d);
        assert.equals(3, d.copy, '第一份舊進度被第二次的副本蓋掉');
    });

    suite.test('還原上一局按兩次（兩回對調）：兩份進度都還在', async () => {
        const db = await played(3);
        const s = boot(db).service;
        assert.isTrue((await s.restartWithBackup(1)).ok);
        const n = boot(db);
        await n.session.startNewGameWithStarters(9, generals, {});
        await n.session.save();
        assert.isTrue((await boot(db).service.restoreFromRestartBackup(2)).ok);
        assert.equals(3, (await disk(db)).main);
        assert.isTrue((await boot(db).service.restoreFromRestartBackup(3)).ok);
        const d = await disk(db);
        const other = seasonOf((await db.get<any>('player.save.restart'))?.snapshot);
        note('兩次還原後', { ...d, restart: other });
        assert.isTrue([d.main, other].indexOf(3) >= 0 && [d.main, other].indexOf(0) >= 0);
    });

    suite.test('主檔不見、只剩備份：不可當新玩家把備份蓋掉', async () => {
        const db = await played(3);
        await db.delete(MAIN);
        const g = boot(db);
        const loaded = await g.session.load();
        note('主檔缺、load 回傳', loaded);
        if (!loaded) {
            await g.session.startNewGameWithStarters(7, generals, {});
            await g.session.save();
            await g.session.save();
        }
        const d = await disk(db);
        note('之後', d);
        assert.isTrue(d.main === 3 || d.bak === 3 || d.copy === 3, '備份裡的第 3 季被新局蓋掉');
    });

    return suite;
}

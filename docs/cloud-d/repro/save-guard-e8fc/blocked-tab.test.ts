// 要在版本戳防護之後的程式上跑。紅＝舊分頁還在寫。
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

import { PlayerRosterService } from '../../../../assets/scripts/core/services/PlayerRosterService';
import { LegacyService } from '../../../../assets/scripts/core/services/LegacyService';
import * as storage from '../../../../assets/scripts/core/storage/DataStorageAdapter';

/** 同一個儲存後端、記下這個分頁真的寫了哪些鍵 */
function tab(db: Flaky, log: string[]) {
    const spy: any = Object.create(db);
    spy.set = async (k: string, v: unknown) => { log.push(`set ${k}`); return db.set(k, v); };
    spy.delete = async (k: string) => { log.push(`delete ${k}`); return db.delete(k); };
    spy.clear = async () => { log.push('clear'); return db.clear(); };
    spy.setIfMatches = async (g: string, m: (c: unknown) => boolean, entries: ReadonlyArray<readonly [string, unknown]>) => {
        if (!m(await db.get(g))) return false;
        for (const [k, v] of entries) await spy.set(k, v);
        return true;
    };
    const t = boot(spy);
    // ServiceLoader.bindSaveStorage 的閘門接法（舊版沒有就照舊版直接用後端）
    const Guarded = (storage as any).GuardedStorageAdapter;
    t.session.setLifecycle(new LegacyService(Guarded ? new Guarded(spy, () => (t.service as any).writable()) : spy) as any);
    (PlayerRosterService as any).setWriteBlock?.(() => (t.service as any).rosterBlocked);
    return t;
}

export function createBlockedTabSuite(): TestSuite {
    const suite = new TestSuite('被封鎖的分頁');

    async function stale() {
        const db = await played(3);
        const log: string[] = [];
        const a = tab(db, log);
        await a.session.load();
        const b = boot(db);
        await b.session.load();
        await b.session.advanceSeason();
        await b.session.save();
        log.length = 0;
        return { db, a, log };
    }

    suite.test('舊分頁繼續玩（換季、自動存檔、手動存檔）：一個鍵都不寫', async () => {
        const { db, a, log } = await stale();
        const before = await raw(db);
        a.session.setAutoSave(true);
        for (let i = 0; i < 6; i++) await tryDo(() => a.session.advanceSeason());
        await tryDo(() => a.session.setOpeningPhase('intro'));
        await tryDo(() => a.session.save());
        note('寫入', log);
        assert.equals(0, log.length, log.join('、'));
        assert.equals(before, await raw(db));
    });

    suite.test('舊分頁先換季（還沒嘗試存檔）：附屬鍵也不寫', async () => {
        const { a, log } = await stale();
        for (let i = 0; i < 6; i++) await tryDo(() => a.session.advanceSeason());
        note('寫入', log);
        assert.equals(0, log.length, log.join('、'));
    });

    for (const cmd of ['save.restart', 'save.restore']) {
        suite.test(`舊分頁按${cmd === 'save.restart' ? '重新開始' : '還原上一局'}（玩家明確操作）：不可蓋掉較新的進度`, async () => {
            const { db, a, log } = await stale();
            if (cmd === 'save.restore') {
                assert.isTrue((await boot(db).service.restartWithBackup(1)).ok);
                const f = boot(db);
                await f.session.startNewGameWithStarters(9, generals, {});
                await f.session.save();
                log.length = 0;
            }
            const before = await disk(db);
            await tryDo(() => a.api.cmd(cmd as any, {}));
            const d = await disk(db);
            const slot = seasonOf((await db.get<any>('player.save.restart'))?.snapshot);
            note('寫入', { log, before, after: d, restart: slot });
            assert.isTrue([d.main, d.bak, slot].indexOf(before.main) >= 0, `原本的第 ${before.main} 季不見了`);
        });
    }

    return suite;
}

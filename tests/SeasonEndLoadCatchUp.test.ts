// @spec-source → 換季後被關掉：讀檔進大廳就補跑季末步驟
import { readFileSync } from 'fs';
import { TestSuite, assert } from './TestRunner';
import { readJson } from './FirstYearSpringStreet.test';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { parseSeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';

const config = async () => parseSeasonPayrollConfig(readJson('season-payroll.provisional'));

async function setup() {
    services().initialize();
    const session = services().session as any;
    session.setGeneralTemplates(readJson('generals'));
    session.configureFamily(readJson('family-config'));
    await session.startNewGameWithStarters(5, readJson('generals'));
    const previous = session._save;
    const adapter = new MemoryStorageAdapter() as any;
    session.setSaveService(new PlayerSaveService(adapter));
    session.setAutoSave(true);
    await session.save();
    let writes = 0;
    const set = adapter.set.bind(adapter);
    adapter.set = async (key: string, value: any) => { if (key === 'player.save') writes += 1; return set(key, value); };
    return { session, writes: () => writes, restore: () => { adapter.set = set; session.setAutoSave(false); session._save = previous; } };
}

/** 發薪、收成、府庫、成交 */
const books = (s: any): string => {
    const snap = s.createSnapshot();
    return JSON.stringify([snap.military?.food, snap.economy, snap.salaryLedger, (snap.marketListings ?? []).filter((l: any) => l.settledAt !== null).map((l: any) => l.id)]);
};
const ceremony = (s: any): string => JSON.stringify([s.gameTime, s.lastCeremonyRecord, s.lastCeremonyYear, s.honorWallSlice()]);

/** 換季落盤後被關掉，市集上有玩家這邊的貨可讓 NPC 買 */
async function cutAfterAdvance(session: any): Promise<string> {
    await session.advanceSeason();
    await session.planSeasonEndListings();
    const seller = session.roster[1].id;
    const base = session._marketListings[0];
    session._marketListings = [...session._marketListings, ...Array.from({ length: 30 }, (_, i) => (
        { ...base, id: `probe-${i}`, sellerId: seller, count: 1, unitPriceGold: 5, settledAt: null }))];
    await session.save();
    return seller;
}

export function createSeasonEndLoadCatchUpSuite(): TestSuite {
    const suite = new TestSuite('SeasonEndLoadCatchUp 讀檔進大廳補跑季末');

    suite.test('補一次就落盤；重開兩次、之後按換季都不重複發薪或重複買賣；典禮資料不動', async () => {
        const t = await setup();
        try {
            const seller = await cutAfterAdvance(t.session);
            await t.session.load();
            assert.isTrue(t.session.seasonEndUnsettled());
            const before = ceremony(t.session);
            await t.session.catchUpSeasonEndOnLoad(services().api, config);
            assert.isFalse(t.session.seasonEndUnsettled());
            assert.equals(before, ceremony(t.session));
            const paid = books(t.session);
            assert.isTrue(t.session.createSnapshot().marketListings.some((l: any) => l.sellerId === seller && l.settledAt !== null), '有買到');
            for (let i = 0; i < 2; i += 1) {
                await t.session.load();
                assert.isFalse(t.session.seasonEndUnsettled(), '補的結果有寫進磁碟');
                await t.session.catchUpSeasonEndOnLoad(services().api, config);
                assert.equals(paid, books(t.session));
            }
            // 大廳按換季時同一道補跑
            if (t.session.seasonEndUnsettled()) await t.session.settleMissedSeasonEnd(services().api, await config());
            await t.session.settleMissedSeasonEnd(services().api, await config());
            assert.equals(paid, books(t.session));
        } finally { t.restore(); }
    });

    suite.test('沒漏的一般讀檔：不讀設定、不寫檔、不動帳', async () => {
        const t = await setup();
        try {
            await t.session.load();
            const paid = books(t.session);
            const writes = t.writes();
            let asked = 0;
            await t.session.catchUpSeasonEndOnLoad(services().api, async () => { asked += 1; return config(); });
            assert.equals(0, asked);
            assert.equals(writes, t.writes());
            assert.equals(paid, books(t.session));
        } finally { t.restore(); }
    });

    suite.test('補跑丟例外：不往外丟、存檔沒被壓住，下次仍會補', async () => {
        const t = await setup();
        try {
            await t.session.advanceSeason();
            await t.session.catchUpSeasonEndOnLoad(services().api, async () => { throw new Error('設定讀不到'); });
            const original = t.session.settleSeasonPayroll;
            t.session.settleSeasonPayroll = async () => { throw new Error('boom'); };
            try { await t.session.catchUpSeasonEndOnLoad(services().api, config); } finally { t.session.settleSeasonPayroll = original; }
            assert.isTrue(t.session.seasonEndUnsettled());
            const writes = t.writes();
            await t.session.save();
            assert.equals(writes + 1, t.writes());
            await t.session.settleMissedSeasonEnd(services().api, await config());
            assert.isFalse(t.session.seasonEndUnsettled());
        } finally { t.restore(); }
    });

    suite.test('大廳接線（原始碼）：讀檔後、大廳打開與典禮補看之前', () => {
        const lobby = readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        const start = lobby.slice(lobby.indexOf('    async start()'), lobby.indexOf('private async _runDeferredMounts()'));
        const load = start.indexOf('await this._loadPlayerSave()');
        const catchUp = start.indexOf('await this._catchUpSeasonEnd()');
        assert.isTrue(load > 0 && catchUp > load);
        assert.isTrue(catchUp < start.indexOf('await mount()') && catchUp < start.indexOf('this._openLobbyHall()') && catchUp < start.indexOf('void this._runDeferredMounts()'));
        assert.isTrue(lobby.indexOf('catchUpSeasonEndOnLoad(services().api') > 0);
    });

    return suite;
}

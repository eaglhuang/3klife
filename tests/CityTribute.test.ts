import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { CITY_TRIBUTE_TUNING, cityTributeFlagged, cityTributeReportLines, cityTributeOf, preemptedLords } from '../assets/scripts/core/systems/CityTribute';
import type { SeasonPayrollConfig } from '../assets/scripts/core/economy/SeasonPayrollRule';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { playerPowerOf } from '../assets/scripts/ui/scenes/lobby/LobbyRivalModel';
import payroll from '../assets/resources/data/season-payroll.provisional.json';
import type { WorldWar } from '../assets/scripts/shared/lords/WorldTruth';
import { assert, TestSuite } from './TestRunner';

const tr = (_k: string, zh: string, ...a: string[]) => a.reduce((s, v, i) => s.replace(`{${i}}`, v), zh);
const config = payroll as unknown as SeasonPayrollConfig;
const war = (over: Partial<WorldWar>): WorldWar => ({ warId: 'w', attackerId: 'wei', defenderId: 'player', cityId: 'henei', startSeason: 1, attackerTroops: 1, officerIds: [], allies: [], rounds: [], ...over });

async function withFlag<T>(on: boolean, run: () => Promise<T> | T): Promise<T> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search: on ? '?cityTribute=1' : '' };
    setPreviewUrlSwitches(true);
    setWorldTableOnForTest(true);
    try { return await run(); } finally { g.location = was; setPreviewUrlSwitches(false); setWorldTableOnForTest(null); }
}

/** 給玩家 n 座城（直接寫城表；只為了測上繳） */
async function sessionWithCities(n: number): Promise<GameSession> {
    const session = new GameSession();
    session.setAutoSave(false);
    await session.setRivals(createRivalWorld());
    session.setRandomSource(() => 0.5);
    await session.advanceSeason();
    const save = (session as unknown as { _worldSave: { worldCities: Record<string, { ownerId: string; garrison: number }>; worldWars?: unknown } })._worldSave;
    const ids = Object.keys(save.worldCities);
    const cities = Object.fromEntries(ids.map((id, i) => [id, { ...save.worldCities[id], ownerId: i < n ? 'player' : 'wei' }]));
    (session as unknown as { _worldSave: unknown })._worldSave = { ...save, worldCities: cities, worldWars: [] };
    return session;
}

export function createCityTributeSuite(): TestSuite {
    const suite = new TestSuite('CityTribute');

    suite.test('每城固定量、有上限；被圍的城不算', () => {
        const ids = Array.from({ length: 34 }, (_v, i) => `c${i}`);
        const t = CITY_TRIBUTE_TUNING;
        assert.equals(`${t.grainCap}|${t.goldCap}`, `${cityTributeOf(ids, []).food}|${cityTributeOf(ids, []).gold}`);
        const three = cityTributeOf(['a', 'henei', 'c'], [war({})]);
        assert.equals(`2|1|${2 * t.grainPerCity}|${2 * t.goldPerCity}`, `${three.cities}|${three.besieged}|${three.food}|${three.gold}`);
        assert.equals(3, cityTributeOf(['a', 'henei', 'c'], [war({ outcome: 'withdrawn' })]).cities);
        assert.isTrue(t.grainCap < 120, '低於食物換糧的每季上限');
    });

    suite.test('開關關著：不上繳、領地數照舊、季報沒有那一行', () => withFlag(false, async () => {
        assert.isTrue(!cityTributeFlagged());
        const session = await sessionWithCities(10);
        assert.equals(session.territories.length, session.playerDomainCount);
        const report = (await session.settleSeasonPayroll(config))!;
        assert.isTrue(report.cityTribute === undefined);
        assert.equals(0, cityTributeReportLines(report.cityTribute, tr).length);
    }));

    suite.test('開著：季末入糧與府庫金各一次，重跑不重複', () => withFlag(true, async () => {
        const session = await sessionWithCities(10);
        const food = session.military.food;
        const report = (await session.settleSeasonPayroll(config))!;
        assert.equals(`10|${10 * CITY_TRIBUTE_TUNING.goldPerCity}`, `${report.cityTribute!.cities}|${report.cityTribute!.gold}`);
        assert.isTrue(session.military.food >= food + report.cityTribute!.food - report.paidGrain);
        const after = JSON.stringify([session.military.food, report.treasuryGold]);
        assert.equals(null, await session.settleSeasonPayroll(config));
        assert.equals(after, JSON.stringify([session.military.food, report.treasuryGold]));
        assert.isTrue(cityTributeReportLines(report.cityTribute, tr)[0].startsWith('各城上繳（10 城）'));
    }));

    suite.test('開著：國力與霸權看城數', () => withFlag(true, async () => {
        const session = await sessionWithCities(10);
        assert.equals(10, session.playerDomainCount);
        const few = await sessionWithCities(1);
        assert.isTrue(playerPowerOf(session) > playerPowerOf(few));
    }));

    suite.test('搶先打下他的城：本季名單有他；別季、沒打下不算', () => {
        const won = war({ attackerId: 'player', defenderId: 'wei', outcome: 'captured', startSeason: 4 });
        assert.equals('wei', preemptedLords([won], 4).join());
        assert.equals('', preemptedLords([won], 5).join());
        assert.equals('', preemptedLords([war({ attackerId: 'player', defenderId: 'wei', outcome: 'withdrawn', startSeason: 4 })], 4).join());
    });

    suite.test('搶先打下他的城：預演和換季都不再向您宣戰', () => withFlag(true, async () => {
        const session = new GameSession();
        session.setAutoSave(false);
        await session.setRivals(createRivalWorld());
        Object.assign(session as unknown as { _playerSeatId: string; _npcPlayerId: string }, { _playerSeatId: 'sili', _npcPlayerId: 'npc-intel-a' });
        session.setRandomSource(() => 0.5);
        let raider: string | undefined;
        for (let n = 0; n < 120 && !raider; n++) { [raider] = Array.from(session.previewLordRaiders()); if (!raider) await session.advanceSeason(); }
        assert.isTrue(!!raider, '前提：有人要宣戰');
        const inner = session as unknown as { _worldSave: { worldWars?: WorldWar[] } };
        const elapsed = session.gameTime.totalSeasonsElapsed;
        inner._worldSave = { ...inner._worldSave, worldWars: [...(inner._worldSave.worldWars ?? []), war({ warId: `p${elapsed}-x`, attackerId: 'player', defenderId: raider!, cityId: 'xuchang', startSeason: elapsed, endSeason: elapsed, outcome: 'captured' })] };
        assert.isTrue(!session.previewLordRaiders().has(raider!), '預演');
        await session.advanceSeason();
        assert.isTrue(!session.peekLordWorldEvents().some((e) => e.kind === 'warDeclared' && e.lordId === raider && e.targetLordId === 'player'), '換季');
    }));

    return suite;
}

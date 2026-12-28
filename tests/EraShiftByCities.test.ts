import { GameSession, GAME_SESSION_EVENTS } from '../assets/scripts/core/managers/GameSession';
import { setV66Switch } from '../assets/scripts/core/systems/V66Switches';
import { activeEraShiftTuning, applyEraShiftByCities, setEraChaos, strongestLordCityRatio } from '../assets/scripts/core/systems/EraShiftByCities';
import { applyEraShift, createRivalWorld, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { backfillWorldCities } from '../assets/scripts/core/world/WorldLordSeason';
import type { WorldCity, WorldWar } from '../assets/scripts/shared/lords/WorldTruth';
import { assert, TestSuite } from './TestRunner';

const SEASON = 32;
const nations = (lands: Record<string, number>): RivalWorld => ({ nations: createRivalWorld().nations.map((n) => ({ ...n, territories: lands[n.id] ?? 0 })) });
const base = (): Record<string, WorldCity> => backfillWorldCities('sili', createRivalWorld().nations);
/** 城表裡前 n 座歸指定勢力，其餘歸 rest */
const table = (first: string, n: number, rest: string): Record<string, WorldCity> =>
    Object.fromEntries(Object.keys(base()).sort().map((id, i) => [id, { ownerId: i < n ? first : rest, garrison: 7 }]));

export function createEraShiftByCitiesSuite(): TestSuite {
    const suite = new TestSuite('EraShiftByCities');

    suite.test('玩家 50 城、吳 11 城：舊算法會重置，看城數不重置', () => {
        const world = nations({ wu: 11 });
        const cities = table('player', 50, 'wu');
        assert.isTrue(applyEraShift(world, SEASON, 1) !== world, '舊算法：吳 11／(11+1)');
        assert.isTrue(!applyEraShiftByCities(world, SEASON, 1, cities, 'sili').reshuffled);
        assert.isTrue(strongestLordCityRatio(cities) < 0.2);
    });

    suite.test('玩家打下全部或占九成都不重置', () => {
        const total = Object.keys(base()).length;
        for (const n of [total, total - 2]) assert.isTrue(!applyEraShiftByCities(nations({}), SEASON, 1, table('player', n, 'wu'), 'sili').reshuffled);
    });

    suite.test('諸侯占九成才重置（年度季）；玩家的城與守軍原封不動，各家都有城', () => {
        const cities = table('player', 4, 'wu');
        assert.isTrue(!applyEraShiftByCities(nations({ wu: 57 }), SEASON + 1, 1, cities, 'sili').reshuffled);
        const out = applyEraShiftByCities(nations({ wu: 57 }), SEASON, 1, cities, 'sili');
        assert.isTrue(out.reshuffled);
        for (const [id, c] of Object.entries(cities)) if (c.ownerId === 'player') assert.equals(c, out.cities![id]);
        for (const n of out.world.nations) assert.isTrue(Object.values(out.cities!).some((c) => c.ownerId === n.id), n.id);
        assert.isTrue(strongestLordCityRatio(out.cities!) < 0.9);
    });

    suite.test('門檻參數：占比與連續季數', () => {
        const cities = table('player', 4, 'wu');
        const two = { domainRatio: 0.9, consecutiveSeasons: 2 };
        const first = applyEraShiftByCities(nations({}), SEASON - 1, 1, cities, 'sili', 0, two);
        assert.isTrue(!first.reshuffled && first.streak === 1);
        assert.isTrue(!applyEraShiftByCities(nations({}), SEASON, 1, cities, 'sili', 0, two).reshuffled);
        assert.isTrue(applyEraShiftByCities(nations({}), SEASON, 1, cities, 'sili', first.streak, two).reshuffled);
        assert.isTrue(!applyEraShiftByCities(nations({}), SEASON, 1, cities, 'sili', 0, { domainRatio: 0.99, consecutiveSeasons: 1 }).reshuffled);
    });

    suite.test('天下大亂開關：預設關照舊九成；開了六成且只在年底大亂', () => {
        const total = Object.keys(base()).length;
        const six = table('wu', Math.ceil(total * 0.6), 'shu');
        const under = table('wu', Math.ceil(total * 0.6) - 1, 'player');
        assert.equals(0.9, activeEraShiftTuning().domainRatio);
        assert.isTrue(!applyEraShiftByCities(nations({}), SEASON, 1, six, 'sili').reshuffled);
        try {
            setEraChaos(true);
            assert.equals(0.6, activeEraShiftTuning().domainRatio);
            for (let q = 1; q < 4; q++) assert.isTrue(!applyEraShiftByCities(nations({}), SEASON + q, 1, six, 'sili').reshuffled, `第 ${q} 季`);
            assert.isTrue(applyEraShiftByCities(nations({}), SEASON, 1, six, 'sili').reshuffled);
            assert.isTrue(!applyEraShiftByCities(nations({}), SEASON, 1, under, 'sili').reshuffled);
        } finally { setEraChaos(null); }
        assert.isTrue(!applyEraShiftByCities(nations({}), SEASON, 1, six, 'sili').reshuffled);
    });

    suite.test('沒有城表：照舊規則', () => {
        for (const lands of [{}, { wu: 11 }, { wu: 56 }] as Record<string, number>[]) {
            const world = nations(lands);
            for (const cities of [undefined, {}]) {
                const out = applyEraShiftByCities(world, SEASON, 1, cities, 'sili');
                assert.equals(applyEraShift(world, SEASON, 1) !== world, out.reshuffled);
                assert.isTrue(out.cities === undefined);
            }
        }
    });

    suite.test('換季：諸侯九成大亂後玩家的城仍在，戰事盟約清乾淨', async () => {
        setV66Switch('eraCities', true);
        try {
            setWorldTableOnForTest(true);
            try {
                const session = new GameSession();
                session.setAutoSave(false);
                await session.setRivals(createRivalWorld());
                session.setRandomSource(() => 0.5);
                for (let q = 0; q < 3; q++) await session.advanceSeason();
                type Save = { worldCities: Record<string, WorldCity>; worldWars?: WorldWar[]; worldPacts?: unknown[] };
                const inner = session as unknown as { _worldSave: Save };
                const cities = table('player', 5, 'wu');
                const mine = Object.keys(cities).filter((id) => cities[id].ownerId === 'player');
                inner._worldSave = { ...inner._worldSave, worldCities: cities, worldWars: [], worldPacts: [{ a: 'shu', b: 'wu', relation: 5, alliedUntil: 99, truceUntil: 99, grudgeA: 0, grudgeB: 0 }] };
                let told = 0;
                const emit = (session as unknown as { _emit(n: string, p: unknown): void })._emit.bind(session);
                (session as unknown as { _emit(n: string, p: unknown): void })._emit = (n, p) => { if (n === GAME_SESSION_EVENTS.EraReshuffled) told++; emit(n, p); };
                await session.advanceSeason();
                assert.equals(1, told, '真的重排才提示');
                const after = inner._worldSave;
                for (const id of mine) assert.equals('player', after.worldCities[id].ownerId, id);
                assert.equals(0, (after.worldWars ?? []).length + (after.worldPacts ?? []).length);
                assert.isTrue(strongestLordCityRatio(after.worldCities) < 0.9);
                assert.isTrue(session.pendingLordDefense() === null);
                assert.isTrue(session.rivals.nations.every((n) => !n.allied && !n.atWar));
                // 之後沒重排：跨過第 20 季（五年週期事件照發）也不再提示
                for (let q = 0; q < 17; q++) await session.advanceSeason();
                assert.equals(1, told);
            } finally { setWorldTableOnForTest(null); }
        } finally { setV66Switch('eraCities', null); }
    });

    return suite;
}

import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { applyRivalSurge, hegemonCandidate, rivalGrowthFlagged, RIVAL_GROWTH_TUNING } from '../assets/scripts/core/systems/RivalGrowth';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { ERA_SHIFT_DOMAIN_RATIO } from '../assets/scripts/core/systems/RivalRiseFall';
import { cityCanFall, lostCitiesTo, seasonsUntilFall } from '../assets/scripts/core/systems/PlayerSiegeLoss';
import { cityTributeCityOf, cityTributeSeasonOf } from '../assets/scripts/core/systems/CityTribute';
import { homeCityId, playerCityIds } from '../assets/scripts/core/world/CityStartOwners';
import { siegeCardLines, siegeMapTitle, siegeReportLines } from '../assets/scripts/core/systems/SiegeText';
import { hegemonNews, hegemonNewsLines } from '../assets/scripts/core/systems/HegemonNews';
import { assert, TestSuite } from './TestRunner';

async function withSearch<T>(search: string, run: () => Promise<T>): Promise<T> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search };
    setPreviewUrlSwitches(true);
    setWorldTableOnForTest(true);
    try { return await run(); } finally { g.location = was; setPreviewUrlSwitches(false); setWorldTableOnForTest(null); }
}

async function play(seasons: number): Promise<{ top: number; mine: number; surge: unknown }> {
    const session = new GameSession();
    session.setAutoSave(false);
    await session.setRivals(createRivalWorld());
    Object.assign(session as unknown as { _playerSeatId: string; _npcPlayerId: string }, { _playerSeatId: 'sili', _npcPlayerId: 'npc-table-0' });
    session.setRandomSource(() => 0.5);
    let top = 0;
    for (let q = 0; q < seasons; q++) {
        await session.advanceSeason();
        const cities = Object.values((session as unknown as { _worldSave: { worldCities?: Record<string, { ownerId: string }> } })._worldSave.worldCities ?? {});
        const count = new Map<string, number>();
        for (const c of cities) if (c.ownerId && c.ownerId !== 'player') count.set(c.ownerId, (count.get(c.ownerId) ?? 0) + 1);
        top = Math.max(top, Math.max(0, ...Array.from(count.values())) / Math.max(1, cities.length));
    }
    const mine = Object.values((session as unknown as { _worldSave: { worldCities: Record<string, { ownerId: string }> } })._worldSave.worldCities).filter((c) => c.ownerId === 'player').length;
    return { top, mine, surge: (session as unknown as { _rivalSurge(): unknown })._rivalSurge() };
}

export function createRivalGrowthSuite(): TestSuite {
    const suite = new TestSuite('RivalGrowth');

    suite.test('網址沒帶或公開版：掛勾不存在，沒有霸主', () => withSearch('', async () => {
        assert.isFalse(rivalGrowthFlagged());
        const off = await play(32);
        assert.isTrue(off.surge === undefined);
        assert.isTrue(off.top < 0.5, String(off.top));
        setPreviewUrlSwitches(false);
        assert.isFalse(rivalGrowthFlagged());
    }));

    suite.test('開著並指定霸主：8 年內占過半，仍低於大亂線，玩家的城沒被年底清掉', () => withSearch('?rivalGrowth=1', async () => {
        const tendency = RIVAL_GROWTH_TUNING.tendency as unknown as { candidates: string[] };
        const was = tendency.candidates;
        tendency.candidates = ['wei'];
        let on: Awaited<ReturnType<typeof play>>;
        try { on = await play(32); } finally { tendency.candidates = was; }
        assert.isTrue(on.top >= 0.5, String(on.top));
        assert.isTrue(on.top < ERA_SHIFT_DOMAIN_RATIO);
        assert.isTrue(on.mine >= 1);
    }));

    const lord = (id: string, fallen = false) => ({ id, fallen, troops: 100, food: 0, warAnyway: false });
    const stateOf = (season: number, owners: Record<string, number>, fallen: string[] = []) => {
        const cities: Record<string, { ownerId: string; garrison: number }> = {};
        let n = 0;
        for (const [ownerId, count] of Object.entries(owners)) for (let i = 0; i < count; i++) cities[`c${n++}`] = { ownerId, garrison: 0 };
        return { season, worldCities: cities, lords: Object.fromEntries(['wei', 'yuan', 'dongzhuo'].map((id) => [id, lord(id, fallen.includes(id))])) } as never;
    };
    const fixed = { ...RIVAL_GROWTH_TUNING, tendency: { ...RIVAL_GROWTH_TUNING.tendency, candidates: ['yuan', 'wei', 'dongzhuo'] } };

    suite.test('城越多長越快；到上限就停', () => {
        const out = applyRivalSurge(stateOf(0, { wei: 4, yuan: 2, other: 14 }), 'key').state.lords;
        const per = RIVAL_GROWTH_TUNING.growth.troopsPerCity;
        assert.equals(`${100 + 4 * per},${100 + 2 * per},100`, ['wei', 'yuan', 'dongzhuo'].map((id) => out[id].troops).join());
        assert.equals(100, applyRivalSurge(stateOf(0, { wei: 14, other: 6 }), 'key').state.lords.wei.troops);
    });

    suite.test('霸主傾向預設空白：誰都不指定', () => {
        assert.equals(0, RIVAL_GROWTH_TUNING.tendency.candidates.length);
        const out = applyRivalSurge(stateOf(30, { wei: 4, yuan: 2, other: 14 }), 'key');
        assert.isTrue(out.hegemonId === undefined && out.warsPerSeason === 1);
    });

    suite.test('指定後：起始季以前不加成；固定挑、滅了換下一家；可改看開局兵力', () => {
        const owners = { wei: 2, yuan: 2, dongzhuo: 2, other: 14 };
        const start = fixed.tendency.startSeason;
        assert.isTrue(applyRivalSurge(stateOf(start - 1, owners), 'key', fixed).hegemonId === undefined);
        const id = applyRivalSurge(stateOf(start, owners), 'key', fixed).hegemonId!;
        assert.equals(id, applyRivalSurge(stateOf(start + 9, owners), 'key', fixed).hegemonId);
        assert.isTrue(applyRivalSurge(stateOf(start, owners, [id]), 'key', fixed).hegemonId !== id);
        assert.equals('wei', hegemonCandidate(stateOf(start, owners), 'key', { ...fixed.tendency, pick: 'troops' }));
    });

    const war = (cityId: string, over = {}) => ({ warId: `w-${cityId}`, attackerId: 'wei', defenderId: 'player', cityId, startSeason: 10, attackerTroops: 500, officerIds: [], allies: [], rounds: [] as never[], ...over });
    const table = { home: { ownerId: 'player' }, a: { ownerId: 'player' }, b: { ownerId: 'wei' } };

    suite.test('丟城判定：沒親守才丟；主城、最後一城預設不丟', () => {
        assert.isTrue(cityCanFall(war('a'), table, 'home'));
        assert.isFalse(cityCanFall(war('a', { rounds: [{ season: 11, attackerLoss: 1, defenderLoss: 1 }] }), table, 'home'));
        assert.isFalse(cityCanFall(war('home'), table, 'home'));
        assert.isFalse(cityCanFall(war('a'), { a: { ownerId: 'player' } }, 'home'));
        assert.isTrue(cityCanFall(war('a'), { a: { ownerId: 'player' } }, 'home', { keepLastCity: false, keepHomeCity: false }));
        assert.equals('6,1,1', [10, 15, 30].map((s) => seasonsUntilFall(war('a'), s, 6)).join());
    });

    for (const [label, search, defended, falls] of [
        ['開著、放著不守：期滿丟城，收益、城數跟著走，奪回打的是那一座', '?rivalGrowth=1', false, true],
        ['開著、親自守輸：照舊保城', '?rivalGrowth=1', true, false],
        ['關著、放著不守：照舊收兵不丟城', '', false, false],
    ] as const) {
        suite.test(label, () => withSearch(search, async () => {
            const session = new GameSession();
            session.setAutoSave(false);
            await session.setRivals(createRivalWorld());
            session.setRandomSource(() => 0.5);
            await session.advanceSeason();
            type Save = { worldCities: Record<string, { ownerId: string; garrison: number }>; worldWars?: unknown[] };
            const inner = session as unknown as { _worldSave: Save; _siegeLoss(): unknown; _playerCityList(): string[] };
            const home = homeCityId(session.playerHallMapSeat);
            const target = inner._playerCityList().find((id) => id !== home)!;
            const elapsed = session.gameTime.totalSeasonsElapsed;
            inner._worldSave = { ...inner._worldSave, worldWars: [war(target, { startSeason: elapsed, attackerTroops: 3000 })] };
            if (defended) session.recordLordWorldDefense(`w-${target}`, false, 0, 0, true);
            const before = inner._playerCityList().length;
            for (let q = 0; q < 6; q++) await session.advanceSeason();
            const owner = inner._worldSave.worldCities[target].ownerId;
            assert.equals(falls ? 'wei' : 'player', owner);
            assert.isTrue(!session.peekLordWorldWars().some((w) => w.warId === `w-${target}` && w.outcome === undefined), '戰事收掉');
            if (!falls) return;
            assert.isTrue(!inner._playerCityList().includes(target), '城單不含它');
            assert.equals(before - 1, inner._playerCityList().length);
            assert.isTrue(!playerCityIds(session.playerHallMapSeat).includes(target), '大廳城主表');
            const income = cityTributeSeasonOf(inner._playerCityList().map((id) => cityTributeCityOf(id)), [], 0);
            assert.isTrue([income.gold, income.grain, income.soldiers].every((n) => Number.isFinite(n)));
            assert.equals(target, lostCitiesTo(session.peekLordWorldWars(), inner._worldSave.worldCities, 'wei')[0]);
            assert.isTrue(session.pendingLordDefense()?.cityId !== target);
            session.recordRivalCampaign([], 'wei', { win: true, world: session.rivals, playerStrength: 1, enemyStrength: 0, enemyLosses: 0, goldReward: 0, territoryGained: true, lines: [] });
            assert.equals('player', inner._worldSave.worldCities[target].ownerId, '奪回同一座');
            await session.advanceSeason();
        }));
    }

    suite.test('看得到：倒數逐季減、丟城後列出並可奪回；關著什麼都沒有', async () => {
        for (const search of ['?rivalGrowth=1', '']) {
            await withSearch(search, async () => {
                const session = new GameSession();
                session.setAutoSave(false);
                await session.setRivals(createRivalWorld());
                session.setRandomSource(() => 0.5);
                await session.advanceSeason();
                type Save = { worldCities: Record<string, { ownerId: string; garrison: number }>; worldWars?: unknown[] };
                const inner = session as unknown as { _worldSave: Save; _playerCityList(): string[] };
                const target = inner._playerCityList().find((id) => id !== homeCityId(session.playerHallMapSeat))!;
                inner._worldSave = { ...inner._worldSave, worldWars: [war(target, { startSeason: session.gameTime.totalSeasonsElapsed, attackerTroops: 3000 })] };
                const tr = (_k: string, zh: string, ...a: string[]) => a.reduce((s, v, i) => s.replace(`{${i}}`, v), zh);
                if (!search) {
                    assert.equals(0, session.peekPlayerSieges().length + session.peekCitiesLost().length);
                    assert.equals('', siegeMapTitle(session.peekPlayerSieges(), tr));
                    return;
                }
                const left: number[] = [];
                for (let q = 0; q < 6; q++) {
                    left.push(session.peekPlayerSieges().find((s) => s.cityId === target)!.seasonsLeft);
                    assert.isTrue(siegeCardLines(session.peekPlayerSieges(), [], tr)[target][0].includes('不應戰會丟城'));
                    assert.isTrue(siegeReportLines(session.peekPlayerSieges(), [], tr).some((l) => l.includes(`還剩 ${left[q]} 季`)));
                    await session.advanceSeason();
                }
                assert.equals('6,5,4,3,2,1', left.join());
                const lost = session.peekCitiesLost();
                assert.equals(target, lost[0]?.cityId);
                assert.isTrue(siegeReportLines([], lost, tr)[0].includes('可到征伐奪回'));
                assert.isTrue(!session.peekPlayerSieges().some((s) => s.cityId === target));
            });
        }
    });

    suite.test('天下大事：跨門檻只報一次、接壤提醒一次、滅國寫兇手', () => {
        const map = { roads: [{ from: 'p', to: 'a' }, { from: 'a', to: 'b' }, { from: 'b', to: 'c' }] };
        const own = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([id, ownerId]) => [id, { ownerId, garrison: 0 }]));
        const far = own({ p: 'player', a: 'yuan', b: 'wei', c: 'yuan' });
        const near = own({ p: 'player', a: 'wei', b: 'wei', c: 'yuan' });
        const events = [{ season: 1, kind: 'cityCaptured', lordId: 'wei', targetLordId: 'dongzhuo', cityId: 'a' }, { season: 1, kind: 'lordFell', lordId: 'dongzhuo' }] as never;
        const first = hegemonNews(far, near, events, map, 'player', [0.25, 0.4, 0.5, 0.6]);
        assert.equals('wei:50:a', first.rises.map((r) => `${r.lordId}:${r.percent}:${r.nearestCityId}`).join());
        assert.equals('wei', first.border);
        assert.equals('dongzhuo<wei', first.destroyed.map((d) => `${d.victimId}<${d.killerId}`).join());
        const again = hegemonNews(near, near, [], map, 'player', [0.25, 0.4, 0.5, 0.6]);
        assert.isTrue(again.rises.length === 0 && again.border === undefined && again.destroyed.length === 0);
        const lines = hegemonNewsLines(first, 'player', (_k, zh, ...a) => a.reduce((s, v, i) => s.replace(`{${i}}`, v), zh));
        assert.equals(3, lines.length);
        assert.isTrue(lines[1].includes('下一個可能就是你'));
    });

    suite.test('天下大事接進換季：開關關著一直是空的', async () => {
        // 換季裡有用到 Math.random 的地方：固定種子，結果才穩定
        const random = Math.random;
        let seed = 7;
        Math.random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
        const was = (RIVAL_GROWTH_TUNING.tendency as unknown as { candidates: string[] }).candidates;
        (RIVAL_GROWTH_TUNING.tendency as unknown as { candidates: string[] }).candidates = ['wei'];
        try {
            for (const search of ['?rivalGrowth=1', '']) {
                await withSearch(search, async () => {
                    const session = new GameSession();
                    session.setAutoSave(false);
                    await session.setRivals(createRivalWorld());
                    Object.assign(session as unknown as { _playerSeatId: string; _npcPlayerId: string }, { _playerSeatId: 'sili', _npcPlayerId: 'npc-table-0' });
                    session.setRandomSource(() => 0.5);
                    let rises = 0;
                    for (let q = 0; q < 32; q++) { await session.advanceSeason(); rises += session.peekHegemonNews().rises.length; }
                    assert.isTrue(search ? rises > 0 : rises === 0, `${search} ${rises}`);
                });
            }
        } finally { (RIVAL_GROWTH_TUNING.tendency as unknown as { candidates: string[] }).candidates = was; Math.random = random; }
    });

    return suite;
}

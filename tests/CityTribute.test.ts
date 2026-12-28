import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { cityTributeCatalog, cityTributeCityOf, cityTributeFlagged, cityTributeForecastLine, cityTributeLineOf, cityTributeOutlookOf, cityTributeReasonLine, cityTributeReportLines, cityTributeSeasonOf, preemptedLords, defaultSeasonOfYear, nextSeasonOfYear, previousSeasonOfYear, cityTributeExpansionOrder, cityTributeTierOf, CITY_TRIBUTE_TUNING } from '../assets/scripts/core/systems/CityTribute';
import attributes from '../assets/resources/data/city-attributes.provisional.json';
import seats from '../assets/resources/data/hall-map/player-origin-seats.json';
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

    suite.test('每城各算各的；被圍的城不算；工具量與城數無上限', () => {
        const catalog = cityTributeCatalog();
        const ids = Array.from(catalog.keys()).slice(0, 34);
        const cities = ids.map((id) => cityTributeCityOf(id, catalog));
        const p = CITY_TRIBUTE_TUNING;
        const all = cityTributeSeasonOf(cities, [], 5, p);
        const rowGold = all.rows.reduce((s, r) => s + r.gold, 0);
        assert.equals(`34|${rowGold}`, `${all.cities}|${all.gold}`);
        assert.isTrue(new Set(all.rows.map((r) => r.gold)).size > 3, '各城不一樣');
        const ten = cityTributeSeasonOf(cities.slice(0, 10), [], 5, p).gold;
        const twenty = cityTributeSeasonOf(cities.slice(0, 20), [], 5, p).gold;
        assert.isTrue(ten < twenty && twenty < all.gold, '20 城到 34 城還會長');
        const under = cityTributeSeasonOf(cities.slice(0, 3), [war({ cityId: cities[1].cityId })], 5, p);
        assert.equals(`2|1|0`, `${under.cities}|${under.besieged}|${under.rows[1].gold + under.rows[1].grain + under.rows[1].soldiers}`);
        assert.equals('besieged', under.rows[1].reasons.join());
    });

    suite.test('減免各有一行原因；兩季內易主只收一半；沒有太守少收', () => {
        const luoyang = cityTributeCityOf('luoyang');
        const p = CITY_TRIBUTE_TUNING;
        const full = cityTributeSeasonOf([luoyang], [], 5, p).gold;
        const recent = cityTributeSeasonOf([luoyang], [war({ attackerId: 'player', defenderId: 'wei', cityId: 'luoyang', startSeason: 4, endSeason: 4, outcome: 'captured' })], 5, p);
        assert.equals(`recentCapture|${Math.floor(full * p.recentCaptureMul)}`, `${recent.rows[0].reasons[0]}|${recent.rows[0].gold}`);
        const old = cityTributeSeasonOf([luoyang], [war({ attackerId: 'player', defenderId: 'wei', cityId: 'luoyang', startSeason: 2, endSeason: 2, outcome: 'captured' })], 5, p);
        assert.equals(full, old.rows[0].gold);
        const noGov = cityTributeSeasonOf([{ ...luoyang, hasGovernor: false }], [], 5, p);
        assert.equals(`noGovernor|${Math.floor(full * p.noGovernorMul)}`, `${noGov.rows[0].reasons[0]}|${noGov.rows[0].gold}`);
        const tr2 = (_k: string, zh: string) => zh;
        assert.equals(2, cityTributeReportLines({ cities: 0, besieged: 1, food: 0, gold: 0 }, tr2).length);
    });

    suite.test('實收、上季、下季預估：沒有意外時預估等於下一季實收', () => {
        const catalog = cityTributeCatalog();
        const cities = Array.from(catalog.keys()).slice(0, 12).map((id) => cityTributeCityOf(id, catalog));
        const wars = [war({ cityId: cities[2].cityId, startSeason: 3 })];
        const outlook = cityTributeOutlookOf(cities, wars, 5);
        const nextActual = cityTributeSeasonOf(cities, wars, 6);
        assert.equals(JSON.stringify(outlook.forecast.rows), JSON.stringify(nextActual.rows));
        assert.equals(`${outlook.forecast.gold}|${outlook.forecast.grain}`, `${nextActual.gold}|${nextActual.grain}`);
    });

    suite.test('上季比較：本季才打下的城上季不算；本季才失守的城上季算', () => {
        const catalog = cityTributeCatalog();
        const base = Array.from(catalog.keys()).slice(0, 4).map((id) => cityTributeCityOf(id, catalog));
        const lost = cityTributeCityOf('chen', catalog);
        const won = base[3];
        const wars = [
            war({ attackerId: 'player', defenderId: 'wei', cityId: won.cityId, startSeason: 5, endSeason: 5, outcome: 'captured' }),
            war({ attackerId: 'wei', defenderId: 'player', cityId: lost.cityId, startSeason: 5, endSeason: 5, outcome: 'captured' }),
        ];
        const now = base.concat([]);
        const outlook = cityTributeOutlookOf(now, wars, 5, CITY_TRIBUTE_TUNING, catalog);
        const lastIds = outlook.lastSeason.rows.map((r) => r.cityId);
        assert.isTrue(lastIds.indexOf(won.cityId) < 0, '本季才打下的不在上季');
        assert.isTrue(lastIds.indexOf(lost.cityId) >= 0, '本季才失守的在上季');
    });

    suite.test('糧倉滿：溢出的糧不入庫，但仍列出；入庫＋溢出＝各城加總', () => {
        const catalog = cityTributeCatalog();
        const cities = Array.from(catalog.keys()).slice(0, 10).map((id) => cityTributeCityOf(id, catalog));
        const season = cityTributeSeasonOf(cities, [], 0);
        const line = cityTributeLineOf(season, 100, 100 + 5);
        assert.equals(`5|${season.grain - 5}|${season.gold}`, `${line.food}|${line.grainOverflow}|${line.gold}`);
        assert.equals(season.grain, line.food + (line.grainOverflow ?? 0));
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
        const catalog = cityTributeCatalog(session.cityTributeHome());
        const worldCities = (session as unknown as { _worldSave: { worldCities: Record<string, { ownerId: string }> } })._worldSave.worldCities;
        const mine = Object.keys(worldCities).filter((id) => worldCities[id].ownerId === 'player').map((id) => cityTributeCityOf(id, catalog));
        const expect = cityTributeSeasonOf(mine, [], 0);
        assert.equals(`10|${expect.gold}`, `${report.cityTribute!.cities}|${report.cityTribute!.gold}`);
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


    suite.test('季序：1 春、2 夏、3 秋、4 冬；跨年回到春', () => {
        assert.equals('1,2,3,4,1', [0, 1, 2, 3, 4].map((k) => defaultSeasonOfYear(k)).join());
        assert.equals('2,3,4,1', [1, 2, 3, 4].map((s) => nextSeasonOfYear(s)).join());
        assert.equals('4,1,2,3', [1, 2, 3, 4].map((s) => previousSeasonOfYear(s)).join());
    });

    suite.test('預估＝下一季實收（四季邊界與跨年都對）；上季用上一季的權重', () => {
        const catalog = cityTributeCatalog();
        const cities = Array.from(catalog.keys()).slice(0, 14).map((id) => cityTributeCityOf(id, catalog));
        const wars = [war({ cityId: cities[2].cityId, startSeason: 3 })];
        const p = CITY_TRIBUTE_TUNING;
        for (let s = 1; s <= 4; s++) {
            const k = 6 + s;
            const outlook = cityTributeOutlookOf(cities, wars, k, p, catalog, s);
            const nextActual = cityTributeSeasonOf(cities, wars, k + 1, p, nextSeasonOfYear(s));
            assert.equals(JSON.stringify(nextActual.rows), JSON.stringify(outlook.forecast.rows));
            assert.equals(nextSeasonOfYear(s), outlook.forecast.seasonOfYear);
            assert.equals(previousSeasonOfYear(s), outlook.lastSeason.seasonOfYear);
            const prevActual = cityTributeSeasonOf(cities, wars, k - 1, p, previousSeasonOfYear(s));
            assert.equals(`${prevActual.gold}|${prevActual.grain}`, `${outlook.lastSeason.gold}|${outlook.lastSeason.grain}`);
        }
    });

    suite.test('季別權重：春收黃金稅最多、秋收軍糧最多；夏冬只有小額', () => {
        const catalog = cityTributeCatalog();
        const cities = Array.from(catalog.keys()).slice(0, 34).map((id) => cityTributeCityOf(id, catalog));
        const p = CITY_TRIBUTE_TUNING;
        const by = (s: number) => cityTributeSeasonOf(cities, [], 0, p, s);
        const [spring, summer, autumn, winter] = [1, 2, 3, 4].map(by);
        assert.isTrue(spring.gold > autumn.gold && autumn.gold > summer.gold && summer.gold === winter.gold, '黃金：春 > 秋 > 夏＝冬');
        assert.isTrue(autumn.grain > spring.grain && spring.grain > summer.grain && summer.grain === winter.grain, '軍糧：秋 > 春 > 夏＝冬');
    });

    suite.test('每個起始州：總數每多一城都上升，下季預估＝實收（四季）', () => {
        const catalog = cityTributeCatalog();
        for (const seat of Array.from(new Set<string>(Object.values(seats.origins)))) {
            const order = cityTributeExpansionOrder(seat).map((id) => cityTributeCityOf(id, catalog));
            for (let s = 1; s <= 4; s++) {
                let gold = 0; let grain = 0;
                for (let n = 1; n <= 34; n++) {
                    const row = cityTributeSeasonOf(order.slice(0, n), [], 100, CITY_TRIBUTE_TUNING, s);
                    assert.isTrue(row.gold > gold && row.grain > grain, `${seat} 季${s} 第${n}城總數沒有上升`);
                    gold = row.gold; grain = row.grain;
                }
                const outlook = cityTributeOutlookOf(order.slice(0, 10), [], 100, CITY_TRIBUTE_TUNING, catalog, s);
                const next = cityTributeSeasonOf(order.slice(0, 10), [], 101, CITY_TRIBUTE_TUNING, nextSeasonOfYear(s));
                assert.equals(`${next.gold}|${next.grain}`, `${outlook.forecast.gold}|${outlook.forecast.grain}`);
            }
        }
    });

    suite.test('夏冬黃金只看各城商業值；人口、建設不影響', () => {
        const city = cityTributeCityOf('luoyang');
        const summer = (c: typeof city) => cityTributeSeasonOf([c], [], 1, CITY_TRIBUTE_TUNING, 2).gold;
        assert.equals(summer(city), summer({ ...city, population: city.population * 3, construction: 0 }));
        assert.isTrue(summer({ ...city, commerce: 40 }) < summer(city));
    });

    suite.test('投資治所：太守府升級、人口成長、商業任務都讓治所收入上升；別的城不變；任務加成只算本季', () => {
        const base = { cityId: 'luoyang', territoryLevel: 1, population: 80000, basePopulation: 80000, commerceDone: false };
        const year = (home: typeof base, id = 'luoyang') => [1, 2, 3, 4].reduce((a, s) => {
            const r = cityTributeSeasonOf([cityTributeCityOf(id, cityTributeCatalog(home))], [], 100, CITY_TRIBUTE_TUNING, s);
            return { gold: a.gold + r.gold, grain: a.grain + r.grain };
        }, { gold: 0, grain: 0 });
        const plain = year(base);
        const hall = year({ ...base, territoryLevel: 3 });
        const grown = year({ ...base, population: 120000 });
        const trade = year({ ...base, commerceDone: true });
        assert.isTrue(hall.gold > plain.gold && hall.grain > plain.grain, '建設');
        assert.isTrue(grown.gold > plain.gold && grown.grain > plain.grain, '人口');
        assert.isTrue(trade.gold > plain.gold, '商業');
        assert.equals(JSON.stringify(year(base, 'xuchang')), JSON.stringify(year({ ...base, territoryLevel: 5, commerceDone: true }, 'xuchang')));
        const catalog = cityTributeCatalog({ ...base, commerceDone: true });
        const outlook = cityTributeOutlookOf([cityTributeCityOf('luoyang', catalog)], [], 100, CITY_TRIBUTE_TUNING, catalog, 1);
        const without = cityTributeSeasonOf([cityTributeCityOf('luoyang', cityTributeCatalog(base))], [], 101, CITY_TRIBUTE_TUNING, 2);
        assert.equals(without.gold, outlook.forecast.gold);
    });

    suite.test('原因句看城的特色，最多兩句；沒有太守改為乘數 1，不再是懲罰', () => {
        const rich = cityTributeSeasonOf([cityTributeCityOf('luoyang')], [], 100, CITY_TRIBUTE_TUNING, 1).rows[0];
        assert.isTrue(rich.reasons.length > 0 && rich.reasons.length <= 2, rich.reasons.join());
        assert.equals('商業興盛', cityTributeReasonLine('commerce', (_k: string, zh: string) => zh));
        assert.equals(1, CITY_TRIBUTE_TUNING.noGovernorMul);
        assert.equals('由當地官吏代管，收成普通', cityTributeReasonLine('noGovernor', (_k: string, zh: string) => zh));
    });

    suite.test('起始值表：61 城都有、十項都在 0～100、有理由；等階 1～5', () => {
        const rows = attributes.cities as unknown as Record<string, Record<string, number | string>>;
        assert.equals(Array.from(cityTributeCatalog().keys()).sort().join(), Object.keys(rows).sort().join());
        for (const id of Object.keys(rows)) {
            const values = Object.keys(rows[id]).filter((k) => k !== 'reason' && k !== 'basis').map((k) => rows[id][k] as number);
            assert.isTrue(values.length === 10 && values.every((v) => v >= 0 && v <= 100) && String(rows[id].reason).length > 0, id);
            const tier = cityTributeTierOf(cityTributeCityOf(id));
            assert.isTrue(tier >= 1 && tier <= 5, `${id} ${tier}`);
        }
    });

    suite.test('治安低收入打折；漁牧進糧、餐飲工具進金', () => {
        const city = cityTributeCityOf('xuchang');
        const spring = (c: typeof city) => cityTributeSeasonOf([c], [], 0, CITY_TRIBUTE_TUNING, 1);
        const base = spring({ ...city, security: 60 });
        assert.equals(base.gold, spring({ ...city, security: 100 }).gold);
        assert.isTrue(spring({ ...city, security: 30 }).gold < base.gold);
        assert.isTrue(spring({ ...city, security: 60, fishing: 100, herding: 100 }).grain > base.grain);
        assert.isTrue(spring({ ...city, security: 60, catering: 100, tool: 100 }).gold > base.gold);
    });

    suite.test('下季預估那一行帶季名與「若無天災」', () => {
        const catalog = cityTributeCatalog();
        const cities = Array.from(catalog.keys()).slice(0, 5).map((id) => cityTributeCityOf(id, catalog));
        const outlook = cityTributeOutlookOf(cities, [], 7, undefined, catalog, 3);
        const text = cityTributeForecastLine(outlook.forecast, (key: string, zh: string, ...a: string[]) => `${key}|${a.reduce((x, v, i) => x.replace(`{${i}}`, v), zh)}`);
        assert.isTrue(text.startsWith('ui.payroll.city_forecast|下季（冬）若無天災'), text);
    });

    return suite;
}

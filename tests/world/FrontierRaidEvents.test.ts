/**
 * 邊疆部族季末事件（PROG-2-12335）：只用於演出，不改城池；全年約 2～3 起、秋冬較多、第一年保底、不蓋過大事。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { DEFAULT_RAID_PARAMS, generateFrontierRaids, normalizeRaidParams, type FrontierRaidParams } from '../../assets/scripts/core/world/FrontierRaidEvents';
import { normalizeSwayParams } from '../../assets/scripts/core/world/FrontierSway';
import { createSeasonCycle } from '../../assets/scripts/core/world/SeasonShowCycle';
import { normalizeGenParams } from '../../assets/scripts/core/world/SeasonEventGenerator';
import { buildShowScript, type ShowScriptInput } from '../../assets/scripts/core/world/SeasonShowStage';
import type { GradedEvent } from '../../assets/scripts/core/world/SeasonShowTypes';

const DATA = path.join(__dirname, '..', '..', 'assets', 'resources', 'data');
const readJson = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(DATA, rel), 'utf8'));

interface GeoCity { id: string; province: string; tier?: string; capital?: boolean }
const geo = readJson('world-geo.v1.json') as { cities: GeoCity[]; roads: Array<{ from: string; to: string }> };

function realWorld() {
    const seats = (readJson('hall-map/hall-map-events.json') as { nationSeats: Record<string, string> }).nationSeats;
    const overrides = (readJson('world-city-owner.v1.json') as { overrides: Record<string, string> }).overrides;
    const pn: Record<string, string> = {};
    Object.keys(seats).forEach((n) => { if (!pn[seats[n]]) pn[seats[n]] = n; });
    const startOwners: Record<string, string> = {};
    geo.cities.forEach((c) => { const n = overrides[c.id] ?? pn[c.province]; if (n) startOwners[c.id] = n; });
    return { cities: geo.cities, roads: geo.roads, startOwners };
}

const raidParams = normalizeRaidParams(readJson('frontier-raids.provisional.json'));
const genParams = normalizeGenParams(readJson('season-event-gen.provisional.json'));
const tuning = readJson('season-show-tuning.json') as ShowScriptInput['tuning'];
const isRaid = (g: GradedEvent): boolean => g.event.id.startsWith('frontier:');

function runYears(seed: number, seasons: number, frontier: FrontierRaidParams | undefined) {
    const cycle = createSeasonCycle({ world: realWorld(), params: genParams, seed, frontier });
    const steps = [];
    for (let s = 0; s < seasons; s++) steps.push(cycle.step(s));
    return steps;
}

export function createFrontierRaidEventsSuite(): TestSuite {
    const suite = new TestSuite('FrontierRaidEvents');

    suite.test('參數檔：六族都有鄰近州，缺欄位／壞值回預設不丟例外', () => {
        assert.equals(6, Object.keys(raidParams.tribes).length);
        assert.isTrue(raidParams.tribes.xiongnu.provinces.indexOf('bing') >= 0);
        const bad = normalizeRaidParams({ pBase: 'x', seasonMult: [1], tribes: { a: { provinces: 3 } }, grade: 'Z' });
        assert.equals(DEFAULT_RAID_PARAMS.pBase, bad.pBase);
        assert.equals(4, bad.seasonMult.length);
        assert.equals('B', bad.grade);
        assert.equals(0, Object.keys(bad.tribes).length);
        assert.equals(0, generateFrontierRaids({ season: 2, seed: 1, cities: [], cityOwner: {}, strength: {}, otherEventCount: 0, params: bad }).length);
    });

    suite.test('不改城池：有無部族事件，逐季的城歸屬／同盟／冷卻狀態完全一致，其他事件也不變', () => {
        for (const seed of [1, 7, 42]) {
            const a = runYears(seed, 12, undefined);
            const b = runYears(seed, 12, raidParams);
            for (let i = 0; i < a.length; i++) {
                assert.equals(JSON.stringify(a[i].state), JSON.stringify(b[i].state), `seed ${seed} 季 ${i} 狀態被部族事件改動`);
                assert.equals(JSON.stringify(a[i].graded), JSON.stringify(b[i].graded.filter((g) => !isRaid(g))), `seed ${seed} 季 ${i} 其他事件被改動`);
            }
        }
    });

    suite.test('全年約 2～3 起、秋冬多於春夏', () => {
        const byQ = [0, 0, 0, 0];
        let total = 0;
        const years = 6;
        const seeds = 60;
        for (let seed = 1; seed <= seeds; seed++) {
            runYears(seed, years * 4, raidParams).forEach((st) => {
                const n = st.graded.filter(isRaid).length;
                total += n;
                byQ[st.seasonIndex % 4] += n;
            });
        }
        const perYear = total / (seeds * years);
        assert.isTrue(perYear >= 1.6 && perYear <= 3.4, `全年平均 ${perYear.toFixed(2)} 起，應在 1.6～3.4`);
        assert.isTrue(byQ[2] + byQ[3] > (byQ[0] + byQ[1]) * 1.5, `秋冬 ${byQ[2] + byQ[3]} 應明顯多於春夏 ${byQ[0] + byQ[1]}`);
    });

    suite.test('第一年保底：每個種子第一年（季 0～3）至少一起部族事件', () => {
        for (let seed = 1; seed <= 80; seed++) {
            const n = runYears(seed, 4, raidParams).reduce((s, st) => s + st.graded.filter(isRaid).length, 0);
            assert.isTrue(n >= 1, `seed ${seed} 第一年沒有部族事件`);
        }
    });

    suite.test('事件內容：分級 B、量級小、部族在鄰近州城、非自家城、勝負依持有者強度；同輸入同結果', () => {
        const world = realWorld();
        const owners = world.startOwners;
        const strong: Record<string, number> = {};
        Object.values(owners).forEach((n) => { strong[n] = 40; });
        const weak: Record<string, number> = {};
        Object.values(owners).forEach((n) => { weak[n] = 2; });
        const base = { season: 2, seed: 5, cities: world.cities, cityOwner: owners, otherEventCount: 0, params: raidParams };
        const win = generateFrontierRaids({ ...base, strength: weak });
        const lose = generateFrontierRaids({ ...base, strength: strong });
        assert.equals(1, win.length);
        assert.equals('win', win[0].event.outcome ?? '');
        assert.equals('lose', lose[0].event.outcome ?? '');
        assert.equals(JSON.stringify(win), JSON.stringify(generateFrontierRaids({ ...base, strength: weak })));
        const e = win[0].event;
        const tribe = (e.subjectIds ?? [])[0];
        const def = raidParams.tribes[tribe];
        const city = world.cities.find((c) => c.id === e.cityId) as GeoCity;
        assert.isTrue(def.provinces.indexOf(city.province) >= 0, '事發城要在部族鄰近州');
        assert.isTrue(def.homeCities.indexOf(city.id) < 0, '不劫部族自家城');
        assert.equals('B', win[0].grade);
        assert.equals('raid', e.kind);
        assert.isTrue((e.magnitude ?? 1) <= 0.2);
        assert.equals(tribe, (e.actorIds ?? [])[0]);
    });

    suite.test('讓位：本季其他事件很多時不補部族事件（保底季除外）', () => {
        const world = realWorld();
        const strength: Record<string, number> = {};
        Object.values(world.startOwners).forEach((n) => { strength[n] = 10; });
        const p: FrontierRaidParams = { ...raidParams, pBase: 1, seasonMult: [1, 1, 1, 1] };
        const input = { seed: 3, cities: world.cities, cityOwner: world.startOwners, strength, params: p };
        assert.equals(0, generateFrontierRaids({ ...input, season: 7, otherEventCount: p.yieldWhenEventsAtLeast }).length);
        assert.equals(1, generateFrontierRaids({ ...input, season: 7, otherEventCount: 0 }).length);
        assert.equals(1, generateFrontierRaids({ ...input, season: 2, otherEventCount: 99 }).length, '第一年秋季保底不讓位');
    });

    suite.test('不蓋過大事：同季有 A 級大事時，演出隊伍與頭條都排在部族事件之前', () => {
        const world = realWorld();
        const strength: Record<string, number> = {};
        Object.values(world.startOwners).forEach((n) => { strength[n] = 4; });
        const raid = generateFrontierRaids({ season: 2, seed: 9, cities: world.cities, cityOwner: world.startOwners, strength, otherEventCount: 0, params: raidParams })[0];
        const big: GradedEvent = { event: { id: 'gen:2:city_captured:0', kind: 'city_captured', cityId: 'luoyang', actorIds: ['wei', 'han'], magnitude: 0.6 }, grade: 'A', ruleId: 'season-event-gen' };
        const script = buildShowScript({ tuning, graded: [raid, big], seasonIndex: 2 } as ShowScriptInput);
        assert.equals('gen:2:city_captured:0', script.groups[0].eventId);
        assert.equals('city_captured', script.headlines[0].kind);
        assert.isTrue(script.groups.some((g) => g.eventId === raid.event.id), '部族事件仍在演出裡');
    });

    suite.test('畫面參數：放大 1.5 倍、退走距離、標記大小有預設且被夾在合理範圍', () => {
        const d = normalizeSwayParams({});
        assert.equals(1.5, d.iconScale);
        assert.isTrue(d.retreatPx > 0);
        const sway = normalizeSwayParams(readJson('frontier-sway.provisional.json'));
        assert.equals(1.5, sway.iconScale);
        const wild = normalizeSwayParams({ iconScale: 99, retreatPx: -5, markScale: 'x' });
        assert.equals(3, wild.iconScale);
        assert.equals(0, wild.retreatPx);
        assert.equals(1.6, wild.markScale);
        assert.isTrue(d.retreatPx >= 40, '退走位移要夠大，手機上才看得出');
        assert.isTrue(d.retreatSec >= 2 && d.edgeInsetPx >= d.retreatPx * 0.9, '退走要多停一下，貼邊部族要往內縮到退走不出框');
        assert.equals(3, normalizeSwayParams({ retreatSec: 99 }).retreatSec === 8 ? 3 : 0);
    });

    suite.test('部族平常位置拉開、名字字級比照城名、來犯箭頭淡淡的（資料檔）', () => {
        const sway = normalizeSwayParams(readJson('frontier-sway.provisional.json'));
        const x = sway.tribeOffsets.xiongnu;
        const b = sway.tribeOffsets.xianbei;
        assert.isTrue(!!x && !!b, '匈奴與鮮卑都有位置微調');
        assert.isTrue(Math.abs(b.dx - x.dx) >= 0.12, '上緣兩族至少拉開地圖寬的 12%，不再疊在一起');
        assert.equals(15, sway.nameFontPx);
        assert.isTrue(sway.arrowAlpha > 0 && sway.arrowAlpha < 0.7, '箭頭是淡的');
        const wild = normalizeSwayParams({ tribeOffsets: { a: { dx: 9, dy: 'x' }, b: 5 }, nameFontPx: 1, arrowAlpha: 5 });
        assert.equals(0.25, wild.tribeOffsets.a.dx);
        assert.equals(0, wild.tribeOffsets.a.dy);
        assert.equals(0, wild.tribeOffsets.b.dx);
        assert.equals(8, wild.nameFontPx);
        assert.equals(1, wild.arrowAlpha);
    });

    return suite;
}

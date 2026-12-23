/**
 * 季末事件產生器測試：不跨不相鄰城、同季同城不重複易主、固定種子決定性、同盟不互攻、參數壞值不丟例外。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import {
    computeStrength, generateSeasonEvents, initialGenState, normalizeGenParams, SeasonEventGenState,
} from '../../assets/scripts/core/world/SeasonEventGenerator';

const DATA = path.join(__dirname, '..', '..', 'assets', 'resources', 'data');
const readJson = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(DATA, rel), 'utf8'));
const params = normalizeGenParams(readJson('season-event-gen.provisional.json'));

// 線形小圖：a1-a2-a3-b1-b2，另有孤立城 z（沒有道路）
const cities = [
    { id: 'a1', province: 'pa', tier: 'small' }, { id: 'a2', province: 'pa', tier: 'mid' }, { id: 'a3', province: 'pa', tier: 'small' },
    { id: 'b1', province: 'pb', tier: 'small' }, { id: 'b2', province: 'pb', tier: 'small' }, { id: 'z', province: 'pz', tier: 'small' },
];
const roads = [{ from: 'a1', to: 'a2' }, { from: 'a2', to: 'a3' }, { from: 'a3', to: 'b1' }, { from: 'b1', to: 'b2' }];
const hot = normalizeGenParams({ attack: { pBase: 50, maxPerSeason: 99, maxPerNationPerSeason: 99, minRatio: 0, lastStandMult: 1 } });

function realWorld(): { cities: Array<{ id: string; province: string; tier?: string; capital?: boolean }>; roads: Array<{ from: string; to: string }>; state: SeasonEventGenState } {
    const geo = readJson('world-geo.v1.json') as { cities: Array<{ id: string; province: string; tier?: string; capital?: boolean }>; roads: Array<{ from: string; to: string }> };
    const seats = (readJson('hall-map/hall-map-events.json') as { nationSeats: Record<string, string> }).nationSeats;
    const pn: Record<string, string> = {};
    Object.keys(seats).forEach((n) => { if (!pn[seats[n]]) pn[seats[n]] = n; });
    const owner: Record<string, string> = {};
    geo.cities.forEach((c) => { if (pn[c.province]) owner[c.id] = pn[c.province]; });
    return { cities: geo.cities, roads: geo.roads, state: initialGenState(owner) };
}

export function createSeasonEventGeneratorSuite(): TestSuite {
    const suite = new TestSuite('SeasonEventGenerator');

    suite.test('易主只發生在與攻方相鄰的城；孤立城永不易主', () => {
        for (let seed = 1; seed <= 20; seed++) {
            const st = initialGenState({ a1: 'x', a2: 'x', a3: 'x', b1: 'y', b2: 'y', z: 'y' });
            const r = generateSeasonEvents({ season: 2, seed, cities, roads, state: st, params: hot });
            r.events.forEach((g) => {
                if (g.event.kind !== 'city_captured') return;
                const [att] = g.event.actorIds ?? [];
                const target = g.event.cityId as string;
                assert.isTrue(target !== 'z', '孤立城不能被攻');
                const nb = roads.filter((rd) => rd.from === target || rd.to === target).map((rd) => (rd.from === target ? rd.to : rd.from));
                assert.isTrue(nb.some((c) => st.cityNation[c] === att), `${target} 必須與 ${att} 的城相鄰`);
            });
        }
    });

    suite.test('同季同城不重複易主；剛易主的城冷卻', () => {
        const w = realWorld();
        for (let seed = 1; seed <= 5; seed++) {
            let st = w.state;
            for (let s = 0; s < 12; s++) {
                const r = generateSeasonEvents({ season: s, seed, cities: w.cities, roads: w.roads, state: st, params: hot });
                const seen: Record<string, number> = {};
                r.events.forEach((g) => {
                    if (g.event.kind === 'alliance') return;
                    seen[g.event.cityId as string] = (seen[g.event.cityId as string] ?? 0) + 1;
                });
                Object.keys(seen).forEach((c) => assert.equals(1, seen[c], `第 ${s} 季城 ${c} 只能易主一次`));
                st = r.state;
            }
        }
    });

    suite.test('固定種子決定性；不同種子結果不同', () => {
        const w = realWorld();
        const run = (seed: number): string => {
            let st = w.state;
            const log: string[] = [];
            for (let s = 0; s < 16; s++) {
                const r = generateSeasonEvents({ season: s, seed, cities: w.cities, roads: w.roads, state: st, params });
                r.events.forEach((g) => log.push(`${g.event.id}|${g.event.kind}|${g.event.cityId}|${(g.event.actorIds ?? []).join('>')}|${g.grade}`));
                st = r.state;
            }
            return log.join('\n');
        };
        assert.equals(run(7), run(7));
        assert.isTrue(run(7) !== run(8), '不同種子應有不同事件');
        assert.isTrue(run(7).length > 0, '16 季內應有事件');
    });

    suite.test('不改輸入狀態；事件格式含 kind／cityId／actorIds／分級', () => {
        const w = realWorld();
        const snap = JSON.stringify(w.state);
        let st = w.state, all = 0;
        for (let s = 0; s < 8; s++) {
            const r = generateSeasonEvents({ season: s, seed: 3, cities: w.cities, roads: w.roads, state: st, params });
            r.events.forEach((g) => {
                all++;
                assert.isTrue(['S', 'A', 'B', 'C', 'D'].indexOf(g.grade) >= 0);
                assert.equals(2, (g.event.actorIds ?? []).length);
                assert.isTrue(!!g.event.cityId && !!g.event.kind && !!g.event.id);
            });
            st = r.state;
        }
        assert.isTrue(all > 0);
        assert.equals(snap, JSON.stringify(w.state));
    });

    suite.test('同盟之間不互攻', () => {
        const st: SeasonEventGenState = { ...initialGenState({ a1: 'x', a2: 'x', a3: 'x', b1: 'y', b2: 'y', z: 'y' }), alliances: [{ a: 'x', b: 'y', untilSeason: 99 }] };
        const noAlly = normalizeGenParams({ attack: { pBase: 50, maxPerSeason: 99, minRatio: 0 }, alliance: { pBase: 0, pThreatened: 0 }, defection: { pBase: 0, pPerOwnerLossThisSeason: 0, pWeakOwner: 0 } });
        for (let seed = 1; seed <= 10; seed++) {
            const r = generateSeasonEvents({ season: 1, seed, cities, roads, state: st, params: noAlly });
            assert.equals(0, r.events.filter((g) => g.event.kind === 'city_captured').length, '同盟期間不得攻城');
        }
    });

    suite.test('強度與參數：首都加成；壞參數回預設不丟例外', () => {
        const s = computeStrength([{ id: 'c', province: 'p', tier: 'famous', capital: true }], { c: 'n' }, params);
        assert.equals(params.strength.tierWeight.famous + params.strength.capitalBonus, s.n);
        assert.doesNotThrow(() => normalizeGenParams(null));
        assert.doesNotThrow(() => normalizeGenParams({ attack: 'x', grade: { capture: 'Z' } }));
        assert.equals('B', normalizeGenParams({ grade: { capture: 'Z' } }).grade.capture);
    });

    suite.test('真實資料 10 年模擬：不會全圖被一國吞併、也不是沒有事件', () => {
        const w = realWorld();
        [1, 2, 3].forEach((seed) => {
            let st = w.state, events = 0;
            for (let s = 0; s < 40; s++) {
                const r = generateSeasonEvents({ season: s, seed, cities: w.cities, roads: w.roads, state: st, params });
                events += r.events.length; st = r.state;
            }
            const cnt: Record<string, number> = {};
            Object.keys(st.cityNation).forEach((c) => { cnt[st.cityNation[c]] = (cnt[st.cityNation[c]] ?? 0) + 1; });
            const nations = Object.keys(cnt);
            assert.isTrue(events > 20, `種子 ${seed} 事件數 ${events}`);
            assert.isTrue(nations.length >= 3, `種子 ${seed} 存活勢力 ${nations.length}`);
            assert.isTrue(Math.max(...nations.map((n) => cnt[n])) < w.cities.length * 0.7, `種子 ${seed} 最大勢力不得超過 7 成城`);
        });
    });

    suite.test('新手保護：前 3 年持城 ≤ minCities 的勢力不被滅；protection.years=0 關閉後可被滅', () => {
        const guarded = normalizeGenParams({ attack: { pBase: 50, maxPerSeason: 99, maxPerNationPerSeason: 99, minRatio: 0, lastStandMult: 1 }, protection: { years: 3, minCities: 1 } });
        const open = normalizeGenParams({ attack: { pBase: 50, maxPerSeason: 99, maxPerNationPerSeason: 99, minRatio: 0, lastStandMult: 1 }, protection: { years: 0, minCities: 1 } });
        const start = initialGenState({ a1: 'x', a2: 'x', a3: 'x', b1: 'y', b2: 'y', z: 'y' });
        let diedOpen = false;
        for (let seed = 1; seed <= 10; seed++) {
            let st = start;
            for (let s = 0; s < 12; s++) {
                const r = generateSeasonEvents({ season: s, seed, cities, roads, state: st, params: guarded });
                st = r.state;
                assert.equals(r.exiled.length, 0, `保護期內不得流亡（種子 ${seed} 季 ${s}）`);
            }
            let st2 = start;
            for (let s = 0; s < 12; s++) {
                const r = generateSeasonEvents({ season: s, seed, cities, roads, state: st2, params: open });
                st2 = r.state;
                if (r.exiled.length > 0) diedOpen = true;
            }
        }
        assert.isTrue(diedOpen, '關閉保護後（極端參數）應有勢力被滅，證明保護是這個參數造成的');
        assert.equals(params.protection.years, 3, 'provisional JSON 預設保護 3 年');
    });

    suite.test('開局資料：劉備（shu）與陶謙（taoqian）不同城、各持至少 2 城，且 shu 不是只剩小城', () => {
        const geo = readJson('world-geo.v1.json') as { cities: Array<{ id: string; province: string; tier?: string; capital?: boolean }> };
        const seats = (readJson('hall-map/hall-map-events.json') as { nationSeats: Record<string, string> }).nationSeats;
        const overrides = (readJson('world-city-owner.v1.json') as { overrides: Record<string, string> }).overrides;
        const pn: Record<string, string> = {};
        Object.keys(seats).forEach((n) => { if (!pn[seats[n]]) pn[seats[n]] = n; });
        const owner: Record<string, string> = {};
        geo.cities.forEach((c) => { const n = overrides[c.id] ?? pn[c.province]; if (n) owner[c.id] = n; });
        const st = computeStrength(geo.cities, owner, params);
        const count = (n: string): number => Object.keys(owner).filter((c) => owner[c] === n).length;
        assert.isTrue(count('shu') >= 2 && count('taoqian') >= 2, 'shu／taoqian 各至少 2 城');
        assert.isTrue(st.shu >= 5 && st.taoqian >= 3, `強度 shu ${st.shu} taoqian ${st.taoqian}`);
    });

    suite.test('玩家根據地州的城不會被攻下或倒戈；其他州照常易主', () => {
        const w = realWorld();
        const restless = normalizeGenParams({ attack: { pBase: 50, maxPerSeason: 99, maxPerNationPerSeason: 99, minRatio: 0, lastStandMult: 1 }, defection: { pBase: 1, maxPerSeason: 99 } });
        const lostBy = (province: string, shield: boolean): { home: number; other: number } => {
            const home = w.cities.filter((c) => c.province === province).map((c) => c.id);
            assert.isTrue(home.length > 0, `${province} 要有城`);
            const out = { home: 0, other: 0 };
            let st = w.state;
            for (let s = 0; s < 12; s++) {
                const r = generateSeasonEvents({ season: s, seed: 3, cities: w.cities, roads: w.roads, state: st, params: restless, ...(shield ? { shieldedCityIds: home } : {}) });
                r.events.forEach((g) => {
                    if (g.event.kind === 'alliance') return;
                    if (home.indexOf(g.event.cityId as string) >= 0) out.home++; else out.other++;
                });
                st = r.state;
            }
            if (shield) home.forEach((c) => assert.equals(w.state.cityNation[c], st.cityNation[c], `${c} 不該換主`));
            return out;
        };
        let lostWithout = 0;
        for (const province of ['yu', 'yan', 'ji', 'jing']) {
            lostWithout += lostBy(province, false).home;
            const kept = lostBy(province, true);
            assert.equals(0, kept.home, `${province} 的城不該易主`);
            assert.isTrue(kept.other > 0, '其他州仍要有易主');
        }
        assert.isTrue(lostWithout > 0, '沒擋時這些城真的會易主，測試才有意義');
    });

    return suite;
}

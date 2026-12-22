/**
 * CityEventMarks.test.ts — 季度事件標到哪幾座城（PROG-2-12487）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { cityEventIdsOf, withBattleTargetCity } from '../assets/scripts/core/world/CityEventMarks';
import type { HallMapEvent } from '../assets/scripts/core/systems/HallMapFocusPlanner';

const capitals: Record<string, string> = { sili: 'luoyang', yuzhou: 'xuchang', jingzhou: 'xiangyang' };
const capitalOf = (p: string): string | null => capitals[p] ?? null;

function ev(over: Partial<HallMapEvent>): HallMapEvent {
    return { provinceId: 'sili', label: 'x', glyph: 'x', ...over };
}

export function createCityEventMarksSuite(): TestSuite {
    const suite = new TestSuite('CityEventMarks');

    suite.test('事件有指定城就標指定的城，不標州首府', () => {
        const ids = cityEventIdsOf([ev({ fromProvinceId: 'sili', fromCityId: 'hulao', toProvinceId: 'yuzhou', toCityId: 'chenliu' })], capitalOf);
        assert.equals(ids.join(','), 'hulao,chenliu');
    });

    suite.test('沒指定城就退回州首府', () => {
        const ids = cityEventIdsOf([ev({ fromProvinceId: 'sili', toProvinceId: 'yuzhou' })], capitalOf);
        assert.equals(ids.join(','), 'luoyang,xuchang');
    });

    suite.test('查不到州首府就略過；同一城只標一次', () => {
        const ids = cityEventIdsOf(
            [ev({ fromProvinceId: 'sili', toProvinceId: 'nowhere' }), ev({ fromProvinceId: 'sili', toProvinceId: 'sili' })],
            capitalOf,
        );
        assert.equals(ids.join(','), 'luoyang');
    });

    // 用正式地圖資料驗：每一對相鄰的州，被攻的城都要真的和攻方州有路相連，而且守軍最少
    suite.test('交戰事件沒指定城：挑與攻方州有路相連、守軍最少的守方城', () => {
        const read = (f: string): unknown => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', f), 'utf8'));
        const raw = read('world-geo.v1.json') as { cities: { id: string; province: string; capital?: boolean }[]; roads: { from: string; to: string }[] };
        const troops = new Map((read('city-garrison-grain.provisional.json') as { cities: { cityId: string; troops: number }[] }).cities.map((c) => [c.cityId, c.troops]));
        const geo = { cities: raw.cities, roads: raw.roads, capitalOf: (p: string) => raw.cities.find((c) => c.province === p && c.capital)?.id ?? null };
        const provinceOf = new Map(raw.cities.map((c) => [c.id, c.province]));
        const seats = Array.from(new Set(raw.cities.map((c) => c.province)));
        let linkedPairs = 0;
        let notCapital = 0;
        for (const from of seats) for (const to of seats) {
            if (from === to) continue;
            const [e] = withBattleTargetCity([ev({ fromProvinceId: from, toProvinceId: to, battle: true })], geo, (id) => troops.get(id));
            const border = raw.roads.flatMap((r) => [[r.from, r.to], [r.to, r.from]])
                .filter(([a, b]) => provinceOf.get(a) === from && provinceOf.get(b) === to).map(([, b]) => b);
            if (border.length === 0) {
                assert.equals(geo.capitalOf(to) ?? '', e.toCityId ?? '', `${from}→${to} 沒有路相連要落首府`);
                continue;
            }
            linkedPairs++;
            assert.isTrue(border.includes(e.toCityId!), `${from}→${to} 的 ${e.toCityId} 不在邊界上`);
            assert.equals(Math.min(...border.map((b) => troops.get(b) ?? Infinity)), troops.get(e.toCityId!) ?? Infinity);
            if (e.toCityId !== geo.capitalOf(to)) notCapital++;
        }
        assert.isTrue(linkedPairs > 20 && notCapital > 0, `相鄰 ${linkedPairs}、非首府 ${notCapital}`);
    });

    suite.test('非交戰、已指定城、同一州的事件原樣不動', () => {
        const geo = { cities: [{ id: 'a', province: 'p' }, { id: 'b', province: 'q' }], roads: [{ from: 'a', to: 'b' }], capitalOf: () => 'cap' };
        const list = [
            ev({ fromProvinceId: 'p', toProvinceId: 'q' }),
            ev({ fromProvinceId: 'p', toProvinceId: 'q', toCityId: 'x', battle: true }),
            ev({ fromProvinceId: 'p', toProvinceId: 'p', battle: true }),
        ];
        withBattleTargetCity(list, geo, () => 1).forEach((e, i) => assert.isTrue(e === list[i]));
    });

    return suite;
}

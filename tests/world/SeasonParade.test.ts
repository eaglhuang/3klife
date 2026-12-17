/** 季末天下「一起演」的清單整理（PROG-2-12403）。 */
import { assert, TestSuite } from '../TestRunner';
import { buildParade, PARADE_TEXTS, MAX_SINGLE_STEPS, STEP_MIN_SEC, STEP_MAX_SEC, type ParadeInput } from '../../assets/scripts/core/world/SeasonParade';
import type { GradedEvent } from '../../assets/scripts/core/world/SeasonShowTypes';
import { CITY_ZH, cityZhFallback } from '../../assets/scripts/core/world/CityZhNames';
import * as fs from 'fs';
import * as path from 'path';

const POS: Record<string, { x: number; y: number }> = {
    xuchang: { x: 0, y: 0 }, xiapi: { x: 100, y: 0 }, chenliu: { x: 10, y: 10 }, chengdu: { x: -500, y: -200 }, nanzhai: { x: -480, y: -400 },
};

function ev(id: string, kind: string, cityId: string, actors: string[], grade: GradedEvent['grade'] = 'B', extra: Partial<GradedEvent['event']> = {}): GradedEvent {
    return { event: { id, kind, cityId, actorIds: actors, magnitude: 1, ...extra }, grade, ruleId: 't' };
}

function input(events: GradedEvent[]): ParadeInput {
    return {
        events,
        pos: (id) => POS[id] ?? null,
        cityOwner: new Map([['xuchang', 'wei'], ['chenliu', 'wei'], ['chengdu', 'shu'], ['xiapi', 'lvbu']]),
        cityName: (id) => id,
        lordName: (l) => l,
        text: (k) => PARADE_TEXTS[k] ?? k,
    };
}

export function createSeasonParadeSuite(): TestSuite {
    const suite = new TestSuite('SeasonParade');

    suite.test('攻打：起點是該諸侯離目標最近的城，句子帶結果', () => {
        const p = buildParade(input([ev('a', 'city_captured', 'xiapi', ['wei', 'lvbu'])]), {});
        assert.equals('chenliu', p.items[0].from);
        assert.equals('xiapi', p.items[0].to);
        assert.equals('wei攻打xiapi，拿下了', p.items[0].text);
    });

    suite.test('部族來犯：起點是寨城', () => {
        const p = buildParade(input([ev('r', 'raid', 'chengdu', ['nanman', 'shu'])]), { nanman: 'nanzhai' });
        assert.equals('nanzhai', p.items[0].from);
        assert.isTrue(p.items[0].tribe);
    });

    suite.test('同一諸侯排在一起，和玩家有關的排最前；背景事件不演', () => {
        const p = buildParade(input([
            ev('1', 'war', 'xiapi', ['wei']),
            ev('2', 'war', 'chenliu', ['shu'], 'S', { involvesPlayer: true }),
            ev('3', 'alliance', 'chenliu', ['wei', 'shu']),
            ev('4', 'festival', 'chengdu', ['shu'], 'D'),
        ]), {});
        assert.equals(3, p.items.length);
        assert.equals('shu', p.groups[0].lord);
        assert.isTrue(p.items[0].mine);
        assert.equals(2, p.groups[1].indexes.length);
        assert.equals(p.groups[1].indexes[0] + 1, p.groups[1].indexes[1]);
    });

    suite.test('事件多時同一諸侯合併成一步，每步秒數在範圍內', () => {
        const many = Array.from({ length: MAX_SINGLE_STEPS + 4 }, (_v, i) => ev(`e${i}`, 'war', 'xiapi', [i % 2 ? 'wei' : 'shu']));
        const p = buildParade(input(many), {});
        assert.equals(2, p.steps.length);
        assert.equals(many.length, p.steps.reduce((n, s) => n + s.length, 0));
        assert.isTrue(p.stepSec >= STEP_MIN_SEC && p.stepSec <= STEP_MAX_SEC);
    });

    suite.test('傳聞標示與沒有事件', () => {
        const rumored = buildParade({ ...input([ev('c', 'war', 'xiapi', ['wei'], 'C')]), rumors: [{ sourceEventId: 'c' } as never] }, {});
        assert.isTrue(rumored.items[0].rumor);
        assert.isTrue(rumored.items[0].text.indexOf('（傳聞）') === 0);
        assert.equals(0, buildParade(input([]), {}).steps.length);
    });

    suite.test('地圖上每座城都有中文保底名，不露拼音 id（longbian／pingyang／zhuo 等）', () => {
        const geo = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'resources', 'data', 'world-geo.v1.json'), 'utf8')) as { cities: Array<{ id: string }> };
        assert.isTrue(geo.cities.length > 0);
        for (const c of geo.cities) {
            const zh = CITY_ZH[c.id];
            assert.isTrue(typeof zh === 'string' && zh.length > 0, `缺中文名：${c.id}`);
            assert.isTrue(zh !== c.id, `中文名不可是拼音 id：${c.id}`);
        }
        assert.equals('龍編', cityZhFallback('longbian'));
        assert.equals('平陽', cityZhFallback('pingyang'));
        assert.equals('涿', cityZhFallback('zhuo'));
        assert.equals('安定', cityZhFallback('anding'));
    });

    return suite;
}

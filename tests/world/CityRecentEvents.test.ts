/** 資訊卡近三季大事：只收已知事件、傳聞不收、外交看旗標、去重、上限 5 行、截短、可由季事件重算。 */
import { assert, TestSuite } from '../TestRunner';
import {
    EVENT_LINE_UNITS, RECENT_EVENT_MAX, eventLine, fitLine, recentEventLines, recentEventsOf, recordsFromGraded, type CityEventRecord,
} from '../../assets/scripts/core/world/CityRecentEvents';
import { recordOwnerChange } from '../../assets/scripts/core/world/CityOwnerHistory';
import type { GradedEvent } from '../../assets/scripts/core/world/SeasonShowTypes';

const t = (_k: string, zh: string): string => zh;
const names: Record<string, string> = { yuan: '袁紹軍', wei: '曹操軍', shu: '劉備軍' };
const nameOf = (id: string): string | undefined => names[id];

function ev(id: string, kind: string, cityId: string, actorIds: string[], grade: GradedEvent['grade'] = 'B'): GradedEvent {
    return { event: { id, kind, cityId, actorIds, magnitude: 1 }, grade, ruleId: 't' };
}
function rec(id: string, season: number, kind: CityEventRecord['kind'] = 'alliance', cityId = 'ye'): CityEventRecord {
    return { id, season, kind, cityId, actor: 'wei', target: 'shu' };
}

export function createCityRecentEventsSuite(): TestSuite {
    const suite = new TestSuite('CityRecentEvents');

    suite.test('C／D 級（可能是傳聞）與不認得的種類不收；S／A／B 收', () => {
        const r = recordsFromGraded([
            ev('a', 'city_captured', 'ye', ['wei', 'yuan'], 'A'),
            ev('b', 'alliance', 'ye', ['wei', 'shu'], 'B'),
            ev('c', 'city_captured', 'ye', ['wei', 'yuan'], 'C'),
            ev('d', 'city_captured', 'ye', ['wei', 'yuan'], 'D'),
            ev('e', 'frontier_raid', 'ye', ['x'], 'B'),
        ], 5, true);
        assert.equals(2, r.length);
        assert.equals('a', r[0].id);
    });

    suite.test('外交類只在旗標開時收', () => {
        const g = [ev('w1', 'gift', 'ye', ['wei', 'shu']), ev('w2', 'summit', 'ye', ['wei', 'shu']), ev('a', 'alliance', 'ye', ['wei', 'shu'])];
        assert.equals(1, recordsFromGraded(g, 3, false).length);
        assert.equals(3, recordsFromGraded(g, 3, true).length);
    });

    suite.test('只列近三季，新的在前，每城最多 5 筆', () => {
        const rs = [rec('s2', 2), rec('s3', 3), rec('s4', 4), rec('s5', 5), rec('s5b', 5), rec('s5c', 5), rec('s5d', 5), rec('s5e', 5)];
        const out = recentEventsOf(rs, 'ye', 5, {});
        assert.equals(RECENT_EVENT_MAX, out.length);
        assert.equals(5, out[0].season);
        assert.equals('s5e', out[0].id);
        assert.equals(0, recentEventsOf([rec('old', 2)], 'ye', 5, {}).length);
        assert.equals(1, recentEventsOf([rec('x', 3)], 'ye', 5, {}).length);
        assert.equals(0, recentEventsOf(rs, 'other', 5, {}).length);
        assert.equals(0, recentEventsOf(rs, 'ye', null, {}).length);
    });

    suite.test('同一次易主已在易主紀錄裡就不再列；沒紀錄才列；同 id 不重複', () => {
        const cap: CityEventRecord = { id: 'c1', season: 6, kind: 'captured', cityId: 'ye', actor: 'wei', target: 'yuan' };
        const h = recordOwnerChange({}, 'ye', { season: 6, fromNation: 'yuan', toNation: 'wei' });
        assert.equals(0, recentEventsOf([cap], 'ye', 6, h).length);
        assert.equals(1, recentEventsOf([cap, cap], 'ye', 6, {}).length);
        // 不同季的易主不算同一次
        assert.equals(1, recentEventsOf([cap], 'ye', 6, recordOwnerChange({}, 'ye', { season: 5, fromNation: 'yuan', toNation: 'wei' })).length);
    });

    suite.test('沒有大事回空陣列；有大事有標題與季別文字', () => {
        assert.equals(0, recentEventLines([], 'ye', 6, {}, nameOf, t).length);
        const lines = recentEventLines([{ id: 'c1', season: 6, kind: 'captured', cityId: 'ye', actor: 'wei', target: 'yuan' }], 'ye', 7, {}, nameOf, t);
        assert.equals(2, lines.length);
        assert.equals('近三季大事', lines[0]);
        assert.equals('今年秋：曹操軍自袁紹軍手中奪得', lines[1]);
    });

    suite.test('各種事件文字；對象是玩家寫「你」；不認得的勢力寫「有主」', () => {
        const mk = (kind: CityEventRecord['kind'], target: string | null): CityEventRecord => ({ id: 'k', season: 8, kind, cityId: 'ye', actor: 'wei', target });
        assert.equals('今年春：曹操軍贈禮予你', eventLine(mk('gift', 'player'), 8, nameOf, t));
        assert.equals('今年春：曹操軍與劉備軍會盟', eventLine(mk('summit', 'shu'), 8, nameOf, t));
        assert.equals('今年春：曹操軍與有主結盟', eventLine(mk('alliance', 'zzz'), 8, nameOf, t));
        assert.equals('今年春：倒向曹操軍（原屬劉備軍）', eventLine(mk('defection', 'shu'), 8, nameOf, t));
    });

    suite.test('過長的行截短加「…」，不超過寬度', () => {
        const long = '去年秋：曹操軍自袁紹軍手中奪得這座非常非常長的城池名稱';
        const f = fitLine(long);
        assert.equals(true, f.endsWith('…'));
        assert.equals(true, Array.from(f).length <= EVENT_LINE_UNITS + 1);
        assert.equals('短句', fitLine('短句'));
    });

    suite.test('同樣的季事件重算得到同樣的紀錄（重開可還原）', () => {
        const g = [ev('gen:3:city_captured:0', 'city_captured', 'ye', ['wei', 'yuan'], 'B')];
        const a = recordsFromGraded(g, 3, false);
        const b = recordsFromGraded(g, 3, false);
        assert.equals(JSON.stringify(a), JSON.stringify(b));
    });

    return suite;
}

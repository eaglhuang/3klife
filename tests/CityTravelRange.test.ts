/**
 * CityTravelRange — 通勤範圍純函式（包23 P23-C02；PROG-2-10623）
 *
 * 驗證：相鄰一跳；有驛站兩跳；無驛站兩跳被拒；敵對城（目的地與途經）回傳 blocked；未知城與同城。
 */
import { assert, TestSuite } from './TestRunner';
import { resolveCityTravel, TravelCityNode } from '../assets/scripts/core/city/CityTravelRange';

// 線狀鄰接：A — B — C — D
const LINE: TravelCityNode[] = [
    { cityId: 'A', adjacency: ['B'] },
    { cityId: 'B', adjacency: ['A', 'C'] },
    { cityId: 'C', adjacency: ['B', 'D'] },
    { cityId: 'D', adjacency: ['C'] },
];

export function createCityTravelRangeSuite(): TestSuite {
    const suite = new TestSuite('CityTravelRange (通勤範圍純函式 PROG-2-10623)');

    suite.test('相鄰城市一跳可達', () => {
        const r = resolveCityTravel(LINE, 'A', 'B');
        assert.equals('ok', r.status);
        if (r.status === 'ok') {
            assert.equals(1, r.hops);
            assert.equals('A>B', r.path.join('>'));
        }
    });

    suite.test('無驛站時非相鄰（兩跳）被拒；有驛站時可經 B 兩跳到 C', () => {
        const no = resolveCityTravel(LINE, 'A', 'C');
        assert.equals('outOfRange', no.status);
        const yes = resolveCityTravel(LINE, 'A', 'C', { stationCityIds: new Set(['A']) });
        assert.equals('ok', yes.status);
        if (yes.status === 'ok') {
            assert.equals(2, yes.hops);
            assert.equals('A>B>C', yes.path.join('>'));
        }
    });

    suite.test('三跳以上不可達（即使有驛站）', () => {
        const r = resolveCityTravel(LINE, 'A', 'D', { stationCityIds: new Set(['A']) });
        assert.equals('outOfRange', r.status);
    });

    suite.test('敵對城為目的地時 blocked（一跳）', () => {
        const r = resolveCityTravel(LINE, 'A', 'B', { hostileCityIds: new Set(['B']) });
        assert.equals('blocked', r.status);
    });

    suite.test('兩跳途經敵對城時 blocked；途經城非敵對則可通過', () => {
        const blocked = resolveCityTravel(LINE, 'A', 'C', {
            stationCityIds: new Set(['A']),
            hostileCityIds: new Set(['B']),
        });
        assert.equals('blocked', blocked.status);
        // 目的地為敵對城（兩跳）也 blocked
        const dest = resolveCityTravel(LINE, 'A', 'C', {
            stationCityIds: new Set(['A']),
            hostileCityIds: new Set(['C']),
        });
        assert.equals('blocked', dest.status);
    });

    suite.test('未知城與同城回傳 invalid；輸入不被修改', () => {
        assert.equals('invalid', resolveCityTravel(LINE, 'A', 'Z').status);
        assert.equals('invalid', resolveCityTravel(LINE, 'A', 'A').status);
        const snapshot = JSON.stringify(LINE);
        resolveCityTravel(LINE, 'A', 'C', { stationCityIds: new Set(['A']) });
        assert.equals(snapshot, JSON.stringify(LINE));
    });

    return suite;
}

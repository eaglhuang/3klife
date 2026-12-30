/**
 * SeatSpecialtyBonus.test.ts — 根據地特產加成查詢（純邏輯；未接既有計算）
 * 驗收：13 州與 14 國都有定義；勢力根據地與 nationSeats 一致；查不到回 1；荊州為水軍與糧產。
 */
import { assert, TestSuite } from './TestRunner';
import { SEAT_SPECIALTY_BONUS, normalizeSeatSpecialtyTable, seatBonusMultiplier, seatBonusMultipliers, nationBonusMultipliers, seatSpecialtyName } from '../assets/scripts/core/systems/SeatSpecialtyBonus';
import { NATION_DEFS } from '../assets/scripts/core/systems/RivalNations';
import { PLAYER_ORIGIN_SEATS } from '../assets/scripts/core/systems/HallMapPlayerSeat';

function readJson<T>(rel: string): T {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')) as T;
}

export function createSeatSpecialtyBonusSuite(): TestSuite {
    const suite = new TestSuite('SeatSpecialtyBonus');

    suite.test('13 州每州都有特產名與至少一項大於 1 的乘數', () => {
        const file = readJson<{ provinces: { id: string }[] }>('assets/resources/data/hall-map/han13-provinces.json');
        assert.lengthEquals(13, file.provinces);
        for (const p of file.provinces) {
            assert.isTrue(seatSpecialtyName(p.id) !== '', `${p.id} 缺特產名`);
            assert.isTrue(Object.values(seatBonusMultipliers(p.id)).some((m) => m > 1), `${p.id} 沒有加成`);
        }
    });

    suite.test('14 國都有根據地，且與 hall-map-events 的 nationSeats 一致', () => {
        const seats = readJson<{ nationSeats: Record<string, string> }>('assets/resources/data/hall-map/hall-map-events.json').nationSeats;
        assert.lengthEquals(14, NATION_DEFS);
        for (const n of NATION_DEFS) {
            assert.equals(seats[n.id], SEAT_SPECIALTY_BONUS.nations[n.id], `${n.id} 根據地不一致`);
            assert.isTrue(Object.keys(nationBonusMultipliers(n.id)).length > 0, `${n.id} 沒有加成`);
        }
    });

    suite.test('所有出身對到的州都有加成；乘數都是正數且資源在 resources 清單內', () => {
        for (const seat of Object.values(PLAYER_ORIGIN_SEATS.origins)) {
            assert.isTrue(Object.keys(seatBonusMultipliers(seat)).length > 0, `${seat} 沒有加成`);
        }
        const raw = readJson<{ resources: string[] }>('assets/resources/data/hall-map/seat-specialty-bonus.json');
        for (const [id, e] of Object.entries(SEAT_SPECIALTY_BONUS.provinces)) {
            for (const [res, m] of Object.entries(e.multipliers)) {
                assert.isTrue(m > 0, `${id}.${res} 乘數需為正`);
                assert.isTrue(raw.resources.includes(res), `${id}.${res} 不在 resources`);
            }
        }
    });

    suite.test('荊州（預設根據地）給水軍與糧產；其他資源回 1', () => {
        assert.isTrue(seatBonusMultiplier('jing', 'navy') > 1);
        assert.isTrue(seatBonusMultiplier('jing', 'food') > 1);
        assert.equals(1, seatBonusMultiplier('jing', 'silk'));
    });

    suite.test('查不到州或沒給州回 1／空；壞資料被忽略', () => {
        assert.equals(1, seatBonusMultiplier(undefined, 'food'));
        assert.equals(1, seatBonusMultiplier('nowhere', 'food'));
        assert.equals('', seatSpecialtyName(null));
        const t = normalizeSeatSpecialtyTable({ provinces: { a: { specialty: 'x', multipliers: { food: -1, gold: 1.5, bad: 'z' } } }, nations: { n: 'a', m: 3 } });
        assert.equals(1, seatBonusMultiplier('a', 'food', t));
        assert.equals(1.5, seatBonusMultiplier('a', 'gold', t));
        assert.equals(1.5, nationBonusMultipliers('n', t).gold);
        assert.equals(undefined, t.nations.m);
        assert.equals(0, Object.keys(normalizeSeatSpecialtyTable(null).provinces).length);
    });

    return suite;
}

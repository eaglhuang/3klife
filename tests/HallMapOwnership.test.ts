/**
 * HallMapOwnership.test.ts — 天下勢力圖州歸屬由最新領地數推算（PROG-2-10479，provisional）
 */
import { assert, TestSuite } from './TestRunner';
import { allocateHallMapOwnership, buildHallMapOwnerMarks, normalizeHallMapOwnership, PLAYER_OWNER_ID, HallMapGeometry, HallMapOwnerHolder } from '../assets/scripts/core/systems/HallMapOwnership';
import { NATION_DEFS } from '../assets/scripts/core/systems/RivalNations';

function loadJson<T>(rel: string): T {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')) as T;
}

function realGeometry(): HallMapGeometry {
    const file = loadJson<{ provinces: { id: string; centroid?: number[] }[] }>('assets/resources/data/hall-map/han13-provinces.json');
    const events = loadJson<{ nationSeats: Record<string, string> }>('assets/resources/data/hall-map/hall-map-events.json');
    return {
        provinces: file.provinces.filter((p) => Array.isArray(p.centroid)).map((p) => ({ id: p.id, centroid: p.centroid! })),
        seats: events.nationSeats,
    };
}

function countBy(owners: Record<string, string>): Record<string, number> {
    const out: Record<string, number> = {};
    for (const owner of Object.values(owners)) out[owner] = (out[owner] ?? 0) + 1;
    return out;
}

export function createHallMapOwnershipSuite(): TestSuite {
    const suite = new TestSuite('HallMapOwnership');
    const geometry = realGeometry();
    const provinceCount = geometry.provinces.length;

    suite.test('所有州都歸屬於某勢力，且州數守恆', () => {
        const holders: HallMapOwnerHolder[] = [
            { id: 'wei', territories: 5 }, { id: 'shu', territories: 3 }, { id: 'wu', territories: 4 },
            { id: 'lvbu', territories: 1 }, { id: PLAYER_OWNER_ID, territories: 6 },
        ];
        const owners = allocateHallMapOwnership(holders, geometry);
        assert.equals(Object.keys(owners).length, provinceCount);
        const counts = countBy(owners);
        assert.equals(Object.values(counts).reduce((a, b) => a + b, 0), provinceCount);
    });

    suite.test('根據地州歸該勢力（有領地時）', () => {
        const holders: HallMapOwnerHolder[] = [{ id: 'wei', territories: 5 }, { id: 'shu', territories: 3 }];
        const owners = allocateHallMapOwnership(holders, geometry);
        assert.equals(owners[geometry.seats.wei], 'wei');
        assert.equals(owners[geometry.seats.shu], 'shu');
    });

    suite.test('領地為 0 的勢力不持有任何州', () => {
        const holders: HallMapOwnerHolder[] = [{ id: 'wei', territories: 4 }, { id: 'yuan', territories: 0 }];
        const owners = allocateHallMapOwnership(holders, geometry);
        assert.equals(countBy(owners).yuan, undefined);
    });

    suite.test('領地增加時持有州數不減少（換季後跟上最新勢力）', () => {
        const before = allocateHallMapOwnership([{ id: 'wei', territories: 2 }, { id: 'wu', territories: 6 }], geometry);
        const after = allocateHallMapOwnership([{ id: 'wei', territories: 6 }, { id: 'wu', territories: 2 }], geometry);
        assert.isTrue((countBy(after).wei ?? 0) > (countBy(before).wei ?? 0));
        assert.isTrue((countBy(after).wu ?? 0) < (countBy(before).wu ?? 0));
    });

    suite.test('同樣輸入結果固定（決定性）', () => {
        const holders: HallMapOwnerHolder[] = [{ id: 'wei', territories: 5 }, { id: 'nanman', territories: 2 }, { id: PLAYER_OWNER_ID, territories: 3 }];
        const a = JSON.stringify(allocateHallMapOwnership(holders, geometry));
        const b = JSON.stringify(allocateHallMapOwnership([...holders].reverse(), geometry));
        assert.equals(a, b);
    });

    suite.test('沒有州或沒有勢力時回傳空表', () => {
        assert.equals(Object.keys(allocateHallMapOwnership([{ id: 'wei', territories: 3 }], { provinces: [], seats: {} })).length, 0);
        assert.equals(Object.keys(allocateHallMapOwnership([], geometry)).length, 0);
    });

    suite.test('存檔讀回：舊檔缺漏或格式錯誤一律為空表，未知格式不丟錯', () => {
        assert.equals(Object.keys(normalizeHallMapOwnership(undefined)).length, 0);
        assert.equals(Object.keys(normalizeHallMapOwnership('bad')).length, 0);
        assert.equals(Object.keys(normalizeHallMapOwnership([1, 2])).length, 0);
        const cleaned = normalizeHallMapOwnership({ yan: 'wei', xu: '', ji: 3 });
        assert.equals(cleaned.yan, 'wei');
        assert.equals(cleaned.xu, undefined);
        assert.equals(cleaned.ji, undefined);
    });

    suite.test('州色標記：有顏色的持有者才產生，座標取州中心', () => {
        const colors = loadJson<{ worldMapColors: Record<string, string> }>('assets/resources/data/hall-map/hall-map-events.json').worldMapColors;
        const owners = { [geometry.seats.wei]: 'wei', [geometry.seats.shu]: 'ghost' };
        const marks = buildHallMapOwnerMarks(owners, geometry.provinces, colors);
        assert.equals(marks.length, 1);
        assert.equals(marks[0].color, colors.wei);
        const seat = geometry.provinces.find((p) => p.id === geometry.seats.wei)!;
        assert.equals(marks[0].x, seat.centroid[0]);
        assert.equals(marks[0].y, seat.centroid[1]);
    });

    suite.test('每個勢力與玩家都有州色', () => {
        const colors = loadJson<{ worldMapColors: Record<string, string> }>('assets/resources/data/hall-map/hall-map-events.json').worldMapColors;
        for (const def of NATION_DEFS) assert.isTrue(typeof colors[def.id] === 'string');
        assert.isTrue(typeof colors[PLAYER_OWNER_ID] === 'string');
    });

    return suite;
}

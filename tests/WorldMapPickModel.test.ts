import { assert, TestSuite } from './TestRunner';
import { citiesOfProvince, frontierCardInput, frontierCardOn, nearestFrontier, WORLD_MAP_FRONTIER_CARD_DEFAULT } from '../assets/scripts/ui/world/WorldMapPickModel';

export function createWorldMapPickModelSuite(): TestSuite {
    const suite = new TestSuite('WorldMapPickModel（邊疆點選與州→城池）');

    suite.test('邊疆說明卡開關預設開（PM 12/18 裁決）', () => {
        assert.equals(true, WORLD_MAP_FRONTIER_CARD_DEFAULT);
        assert.equals(true, frontierCardOn());
        assert.equals(false, frontierCardOn(false));
    });

    suite.test('點擊取半徑內最近的部族；半徑外回 null', () => {
        const pts = [{ id: 'xiongnu', x: 0, y: 0 }, { id: 'qiang', x: 100, y: 0 }];
        assert.equals('xiongnu', nearestFrontier(10, 0, pts, 26));
        assert.equals('qiang', nearestFrontier(95, 0, pts, 26));
        assert.equals(null, nearestFrontier(50, 0, pts, 26));
    });

    suite.test('邊疆說明卡輸入：持有為邊疆部族，州以頓號相連，根據地成一行', () => {
        const input = frontierCardInput('匈奴', ['并州', '冀州'], ['美西']);
        assert.equals('匈奴', input.name);
        assert.equals('邊疆部族', input.ownerName ?? '');
        assert.equals('并州、冀州', input.province);
        assert.equals('根據地：美西', input.lines[0]);
        assert.equals(0, frontierCardInput('羌', [], []).lines.length);
    });

    suite.test('州→城池只列該州城池，保留順序', () => {
        const cities = [{ id: 'a', province: 'yu' }, { id: 'b', province: 'ji' }, { id: 'c', province: 'yu' }];
        assert.equals('a,c', citiesOfProvince(cities, 'yu').map((c) => c.id).join(','));
        assert.equals(0, citiesOfProvince(cities, 'liang').length);
    });

    return suite;
}

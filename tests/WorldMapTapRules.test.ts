import { assert, TestSuite } from './TestRunner';
import { mapTapAccepted, PROVINCE_PICK_PX, provinceByRange, provincePickRadius, resolveMapPick, type ProvinceRangePt } from '../assets/scripts/ui/world/WorldMapTapRules';

const seeds: ProvinceRangePt[] = [
    { id: 'yu', x: 100, y: 100 },
    { id: 'yu', x: 120, y: 100 },
    { id: 'ji', x: 400, y: 100 },
];

export function createWorldMapTapRulesSuite(): TestSuite {
    const suite = new TestSuite('WorldMapTapRules（天下大地圖點擊判定）');

    suite.test('點在面板根節點或地圖內容底下才算點地圖', () => {
        assert.equals(true, mapTapAccepted(true, false));
        assert.equals(true, mapTapAccepted(false, true));
        assert.equals(false, mapTapAccepted(false, false));
    });

    suite.test('州內部：範圍內最近種子所屬的州', () => {
        assert.equals('yu', provinceByRange(seeds, 110, 130, 60));
        assert.equals('ji', provinceByRange(seeds, 380, 100, 60));
    });

    suite.test('州邊緣：距離正好等於範圍仍命中，超過就不命中', () => {
        // 最近種子是 (120,100)：離它 60 仍命中，61 就超出範圍
        assert.equals('yu', provinceByRange(seeds, 180, 100, 60));
        assert.equals(null, provinceByRange(seeds, 181, 100, 60));
    });

    suite.test('空白處（離所有種子都太遠）不命中', () => {
        assert.equals(null, provinceByRange(seeds, 800, 800, 60));
    });

    suite.test('邊疆 > 城 > 州的優先序；都沒有就是 none', () => {
        assert.equals('frontier', resolveMapPick({ frontier: true, city: true, province: true }));
        assert.equals('city', resolveMapPick({ frontier: false, city: true, province: true }));
        assert.equals('province', resolveMapPick({ frontier: false, city: false, province: true }));
        assert.equals('none', resolveMapPick({ frontier: false, city: false, province: false }));
    });

    suite.test('備援半徑依縮放比例換算，縮小時半徑變大（地圖座標）', () => {
        assert.equals(PROVINCE_PICK_PX, provincePickRadius(1));
        assert.equals(PROVINCE_PICK_PX / 2, provincePickRadius(2));
        assert.equals(true, provincePickRadius(0.5) > provincePickRadius(1));
    });

    return suite;
}

import { assert, TestSuite } from './TestRunner';
import { mapTapAccepted, PROVINCE_PICK_PX, provincePickRadius } from '../assets/scripts/ui/world/WorldMapTapRules';

export function createWorldMapTapRulesSuite(): TestSuite {
    const suite = new TestSuite('WorldMapTapRules（天下大地圖點擊判定）');

    suite.test('點在面板根節點或地圖內容底下才算點地圖', () => {
        assert.equals(true, mapTapAccepted(true, false));
        assert.equals(true, mapTapAccepted(false, true));
        assert.equals(false, mapTapAccepted(false, false));
    });

    suite.test('州的判定半徑比點城大，且縮放後換算正確', () => {
        assert.equals(true, PROVINCE_PICK_PX > 26);
        assert.equals(PROVINCE_PICK_PX, provincePickRadius(1));
        assert.equals(PROVINCE_PICK_PX / 2, provincePickRadius(2));
    });

    return suite;
}

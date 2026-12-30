/**
 * 城池易主的「從誰手上」：沒有大廳勢力圖（示範入口）時，靠逐城歸屬（forced）記住原持有者。
 */
import { assert, TestSuite } from '../TestRunner';
import { applyCityOwnerChange } from '../../assets/scripts/ui/world/anim/WorldMapCityOwners';

const CITIES = [
    { id: 'xuchang', province: 'yu' },
    { id: 'luoyang', province: 'yu' },
];
const COLORS = { wei: '#3A6EA5', shu: '#2E8B57' };

export function createCityOwnerChangeSeedSuite(): TestSuite {
    const suite = new TestSuite('CityOwnerChangeSeed');

    suite.test('無州色時，逐城歸屬（forced）仍給出原持有者 fromNation', () => {
        const change = applyCityOwnerChange(
            { cities: CITIES, provinceNation: {}, nationColors: COLORS, overrides: {}, forced: { xuchang: 'wei' } },
            'xuchang', 'shu',
        );
        assert.isTrue(change !== null, '應該換主');
        assert.equals('wei', change!.fromNation);
        assert.equals('shu', change!.toNation);
    });

    suite.test('無州色也無逐城歸屬時，fromNation 為 null（確實無主）', () => {
        const change = applyCityOwnerChange(
            { cities: CITIES, provinceNation: {}, nationColors: COLORS, overrides: {}, forced: {} },
            'xuchang', 'shu',
        );
        assert.isTrue(change !== null, '應該換主');
        assert.equals(null, change!.fromNation);
    });

    return suite;
}

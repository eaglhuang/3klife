/**
 * 流亡君主呈現（PROG-2-12300）：失城且州座仍在的勢力標為流亡，所在州為其州座。
 */
import { assert, TestSuite } from '../TestRunner';
import { exiledLordAt, exiledLordsOf } from '../../assets/scripts/core/world/ExiledLords';

export function createExiledLordsSuite(): TestSuite {
    const suite = new TestSuite('ExiledLords');

    suite.test('失城的勢力若州座仍在地圖上，標為流亡；仍持城者不算', () => {
        const seats = { wei: 'yan', shu: 'xu', wu: 'yang' };
        const cities = [{ id: 'a', province: 'yan' }, { id: 'b', province: 'xu' }, { id: 'c', province: 'yang' }];
        const cityNation = { a: 'wei', b: 'wei', c: 'wu' };
        const lords = exiledLordsOf(seats, cities, cityNation);
        assert.equals('shu', lords[0].nationId);
        assert.equals('xu', lords[0].seatProvince);
        assert.equals(1, lords.length);
    });

    suite.test('州座沒有城的勢力不算流亡（地圖上無座可指）', () => {
        const lords = exiledLordsOf({ lvbu: 'bing' }, [{ id: 'a', province: 'yan' }], {});
        assert.equals(0, lords.length);
    });

    suite.test('所在州查詢：只有州座是該州時回傳勢力', () => {
        const lords = exiledLordsOf({ shu: 'xu' }, [{ id: 'b', province: 'xu' }], {});
        assert.equals('shu', exiledLordAt(lords, 'xu') ?? '');
        assert.isTrue(exiledLordAt(lords, 'yan') === null, '其他州不是流亡所在');
    });

    return suite;
}

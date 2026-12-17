/**
 * ShopRoster.test.ts — 「這裡有誰」清單（PROG-2-12457 第三批）：只列到達該店的人、依名字排序、開關預設關
 */
import { assert, TestSuite } from './TestRunner';
import { SHOP_ROSTER_ENABLED, shopRoster } from '../assets/scripts/ui/life/LifeShopRoster';

export function createShopRosterSuite(): TestSuite {
    const suite = new TestSuite('ShopRoster（大街店門前的武將清單；PROG-2-12457）');

    suite.test('開關預設關', () => {
        assert.isTrue(SHOP_ROSTER_ENABLED === false);
    });

    suite.test('只列已到達該店的武將，依名字排序，帶出在做的事', () => {
        const list = shopRoster([
            { id: 'g2', name: '張飛', sceneId: 'mkt_teahouse', arrived: true, activity: '喝茶' },
            { id: 'g1', name: '關羽', sceneId: 'mkt_teahouse', arrived: true, activity: null },
            { id: 'g3', name: '趙雲', sceneId: 'mkt_teahouse', arrived: false, activity: '趕路' },
            { id: 'g4', name: '呂布', sceneId: 'mkt_smithy', arrived: true, activity: '打鐵' },
        ], 'mkt_teahouse');
        assert.equals(list.length, 2);
        assert.equals(list[0].name, '張飛');
        assert.equals(list[0].activity, '喝茶');
        assert.equals(list[1].name, '關羽');
        assert.isTrue(list[1].activity === null);
    });

    suite.test('店裡沒人時回空陣列', () => {
        assert.equals(shopRoster([], 'mkt_pharmacy').length, 0);
    });

    return suite;
}

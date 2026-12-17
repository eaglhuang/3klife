/**
 * ShopRoster.test.ts — 「這裡有誰」清單（PROG-2-12457 第三批）：只列到達該店的人、依名字排序、開關預設關
 */
import { assert, TestSuite } from './TestRunner';
import { SHOP_ROSTER_ENABLED, shopRoster } from '../assets/scripts/ui/life/LifeShopRoster';
import { SHOP_KEEPER_BUSY_DEFAULT, shopKeeperBusyFallback, shopKeeperSurname } from '../assets/scripts/ui/life/cocos/LifeShopKeeperText';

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

    suite.test('店主字牌用店名第一個字；店名空回「店」', () => {
        assert.equals(shopKeeperSurname('茶館'), '茶');
        assert.equals(shopKeeperSurname('藥鋪'), '藥');
        assert.equals(shopKeeperSurname('鐵匠鋪'), '鐵');
        assert.equals(shopKeeperSurname('   '), '店');
    });

    suite.test('每間店店主在忙的句子不同（藥鋪不換茶葉）；沒列的店用通用句', () => {
        assert.isTrue(shopKeeperBusyFallback('mkt_pharmacy') !== shopKeeperBusyFallback('mkt_teahouse'));
        assert.isTrue(shopKeeperBusyFallback('mkt_pharmacy').indexOf('茶葉') < 0);
        assert.equals(shopKeeperBusyFallback('mkt_unknown'), SHOP_KEEPER_BUSY_DEFAULT);
    });

    return suite;
}

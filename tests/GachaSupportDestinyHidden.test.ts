/** 教官池天命值目前累計不到、滿 200 也換不了：使用者定案前只藏顯示（雲端抓蟲 M2） */
import { assert, TestSuite } from './TestRunner';
import { buildPoolDetailRows } from '../assets/scripts/core/gacha/GachaButtonRules';
import type { GachaPoolDto } from '../assets/scripts/core/gacha/GachaApi';
import { MENTOR_POOL_ID } from '../assets/scripts/core/systems/MentorSupportCatalog';
import { DestinyShopController } from '../assets/scripts/ui/core/DestinyShopController';

function dtoOf(key: 'support' | 'general'): GachaPoolDto {
    return {
        key, currencies: ['gems'], singleCost: 100, tenCost: 900, rates: [], brief: '說明',
        pity: { label: 'SSR 保底', current: 3, max: 90, destinyCurrent: 17, destinyMax: 200 },
    } as unknown as GachaPoolDto;
}

const pityRow = (key: 'support' | 'general'): string => buildPoolDetailRows(dtoOf(key), {}).find((r) => r.title === '保底進度')!.detail;

function openShop(poolId: string) {
    const shop = new DestinyShopController({ credits: () => 0, pullsToNext: () => 183, exchange: () => ({ reason: 'no-credit' }) });
    shop.open(poolId, '測試池', [{ id: 'a', name: '甲' }]);
    return shop;
}

export function createGachaSupportDestinyHiddenSuite(): TestSuite {
    const suite = new TestSuite('GachaSupportDestinyHidden (教官池不顯示天命值)');
    suite.test('詳情：教官池只留小保底，名將池照舊有天命值', () => {
        assert.equals('SSR 保底 3 / 90', pityRow('support'));
        assert.contains(pityRow('general'), '天命值 17 / 200');
    });
    suite.test('天命商店：教官池藏天命值文字、配額與進度條', () => {
        const shop = openShop(MENTOR_POOL_ID);
        const view = shop.getView();
        assert.isFalse(view.actives.dshopCredits, '天命值那行要藏');
        assert.equals('', view.texts.dshopCredits);
        assert.isTrue(shop.progress().hidden);
        assert.equals('', shop.progress().lines.join(''));
    });
    suite.test('天命商店：換回名將池仍顯示', () => {
        const shop = openShop('gacha-general');
        const view = shop.getView();
        assert.isTrue(view.actives.dshopCredits);
        assert.contains(view.texts.dshopCredits, '天命值：17/200');
        assert.isFalse(shop.progress().hidden);
    });
    return suite;
}

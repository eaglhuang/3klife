/** 教官池天命值目前累計不到、滿 200 也換不了：使用者定案前只藏顯示（雲端抓蟲 M2） */
import { readFileSync } from 'fs';
import { assert, TestSuite } from './TestRunner';
import { gachaApiView } from '../assets/scripts/ui/core/GachaApiTexts';
import { GACHA_NODES, GACHA_POOLS } from '../assets/scripts/ui/core/GachaScreenNodes';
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

function briefTag(key: 'support' | 'general'): string {
    const pool = GACHA_POOLS.find((p) => p.key === key)!;
    const dto = { ...dtoOf(key), name: key === 'support' ? '教官召喚' : '名將召喚', featuredGeneralIds: [], showcaseGeneralId: null, series: '常設', badge: '', sub: '' };
    return gachaApiView(pool, dto as unknown as GachaPoolDto, { gems: 0 } as any, () => '', 0).texts[GACHA_NODES.briefTag];
}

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
        assert.isFalse(view.actives.dshopRule, '「累計 200 抽可兌換」說明要藏');
        assert.equals('', view.texts.dshopRule);
        assert.equals('', view.texts.dshopCredits);
        assert.isTrue(shop.progress().hidden);
        assert.equals('', shop.progress().lines.join(''));
    });
    suite.test('教官池有兌換資格也換不了（兌換入口保持關閉）', () => {
        for (const [poolId, open] of [[MENTOR_POOL_ID, false], ['gacha-general', true]] as const) {
            let calls = 0;
            const shop = new DestinyShopController({ credits: () => 2, pullsToNext: () => 50, exchange: () => { calls += 1; return { reason: null }; } });
            shop.open(poolId, '測試池', [{ id: 'a', name: '甲' }]);
            assert.equals(open, shop.getView().enabled.btnExchangeDestiny, poolId);
            assert.isFalse(shop.exchange() as boolean);
            assert.equals(0, calls);
        }
    });
    suite.test('天命商店：換回名將池仍顯示', () => {
        const shop = openShop('gacha-general');
        const view = shop.getView();
        assert.isTrue(view.actives.dshopCredits);
        assert.isTrue(view.actives.dshopRule);
        assert.contains(view.texts.dshopRule, '200');
        assert.contains(view.texts.dshopCredits, '天命值：17/200');
        assert.isFalse(shop.progress().hidden);
    });
    suite.test('轉蛋頁：教官池左上框不提天命商店，名將池照舊', () => {
        // 1228-a：教官兌換頁上線，說明框改成兌換入口（仍不是天命商店）
        assert.equals('▸ 教官池說明 ・ 點此兌換教官卡', briefTag('support'));
        assert.contains(briefTag('general'), '點此開天命商店');
    });
    suite.test('大廳接線：教官池點左上框不開天命商店，提示不再叫玩家去教官池', () => {
        const lobby = readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        // 1228-a：改開教官兌換頁，仍不開天命商店
        assert.contains(lobby, 'if (pool.poolId === MENTOR_POOL_ID) { await this._openSupportExchange(); return; }');
        assert.isFalse(lobby.includes('名將池或教官池'));
    });
    return suite;
}

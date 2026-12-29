// @spec-source → issue 5479：正式版收起季度通行證（入口、試玩鈕皆由 SEASON_PASS_OPEN 控制，預設關）
import { assert, TestSuite } from './TestRunner';
import { SEASON_PASS_OPEN, createSeasonPassState, mockSeasonPassLevelUp } from '../assets/scripts/core/systems/SeasonPass';
import { seasonPassView } from '../assets/scripts/ui/core/SeasonPassController';
import { LOBBY_CATEGORIES, actionAt, seasonPassEntryHidden, visibleCategoryItems } from '../assets/scripts/ui/core/LobbyCityHubController';
import { shopHomeView } from '../assets/scripts/ui/coreux/ShopHomeModel';

const t = (key: string): string => key;

export function createSeasonPassPublicHideSuite(): TestSuite {
    const suite = new TestSuite('SeasonPassPublicHide (通行證正式版收起)');

    suite.test('開關常數預設關', () => {
        assert.isFalse(SEASON_PASS_OPEN);
    });

    suite.test('大廳商城類：通行證不顯示，其餘四項順序不變，第 5 格為空', () => {
        const shop = LOBBY_CATEGORIES.find((c) => c.id === 'shop');
        const ids = visibleCategoryItems(shop).map((i) => i.id);
        assert.equals('gacha,shop,warehouse,itemBag', ids.join(','));
        assert.equals(null, actionAt('shop', 4));
        assert.equals('warehouse', actionAt('shop', 2));
    });

    suite.test('入口判斷：關著時藏通行證；開著時不藏', () => {
        assert.isTrue(seasonPassEntryHidden('seasonPass'));
        assert.isTrue(seasonPassEntryHidden('seasonPass', false));
        assert.isFalse(seasonPassEntryHidden('seasonPass', true));
        assert.isFalse(seasonPassEntryHidden('shop'));
    });

    suite.test('商會首頁：通行證入口隨開關收起', () => {
        const v = shopHomeView({}, t);
        assert.equals('shop,warehouse,itemBag', v.entries.map((e) => e.id).join(','));
    });

    suite.test('面板：關著時兩顆試玩鈕與說明字不顯示；開著時照舊顯示', () => {
        const state = mockSeasonPassLevelUp(createSeasonPassState());
        const hidden = seasonPassView(state, 1).actives;
        assert.isFalse(hidden.btnMockPassLevel);
        assert.isFalse(hidden.btnMockPassPremium);
        assert.isFalse(hidden.passMockNote);
        const shown = seasonPassView(state, 1, true).actives;
        assert.isTrue(shown.btnMockPassLevel);
        assert.isTrue(shown.btnMockPassPremium);
        assert.isTrue(shown.passMockNote);
    });

    return suite;
}

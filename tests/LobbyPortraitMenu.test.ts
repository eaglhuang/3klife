import { TestSuite, assert } from './TestRunner';
import { LOBBY_PORTRAIT_MENU_GROUPS, portraitMenuText } from '../assets/scripts/ui/core/LobbyPortraitMenuData';
import { LOBBY_POPUP_HOST_ORDER } from '../assets/scripts/ui/scenes/LobbyPopupLayer';

export function createLobbyPortraitMenuSuite(): TestSuite {
    const suite = new TestSuite('LobbyPortraitMenu 直屏 ☰ 面板');
    suite.test('☰ 分組順序：內政／紀錄／設定與存檔，內政組四項', () => {
        assert.equals(LOBBY_PORTRAIT_MENU_GROUPS.map((g) => g.titleZh).join(','), '內政,紀錄,設定與存檔');
        assert.equals(LOBBY_PORTRAIT_MENU_GROUPS[0].items.map((i) => i.id).join(','), 'domestic,recruitHall,sandtable,governorHall');
        assert.equals(LOBBY_PORTRAIT_MENU_GROUPS[1].items.map((i) => i.id).join(','), 'honorWall,rankingBoard,clan,dailyReport');
    });
    suite.test('缺譯時退回中文預設', () => {
        assert.equals(portraitMenuText((k) => k, 'a.b', '中'), '中');
        assert.equals(portraitMenuText(() => 'EN', 'a.b', '中'), 'EN');
    });
    suite.test('小報與 ☰ 面板在彈窗層序中壓過首年目標卡', () => {
        const order = LOBBY_POPUP_HOST_ORDER;
        assert.isTrue(order.indexOf('SeasonNewsPopup') > order.indexOf('Year1GoalsHost'));
        assert.isTrue(order.indexOf('PortraitMenuHost') > order.indexOf('Year1GoalsHost'));
    });
    return suite;
}

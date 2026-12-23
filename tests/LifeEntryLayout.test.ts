// 大廳「生活」入口鈕避讓：直屏不壓底欄出征、橫屏不壓左下風雲榜（純函式，不載入 cc）
import { assert, TestSuite } from './TestRunner';
import { LIFE_ENTRY_SIZE, LIFE_RANKING_ENTRY_SIZE, LIFE_PORTRAIT_BOTTOM, lifeEntryAnchor, lobbyEntryRects, type LobbyRect } from '../assets/scripts/ui/core/LobbyEntryLayout';
import { PORTRAIT_ACTION_ROW_BOTTOM } from '../assets/scripts/ui/core/LobbyOverlayRules';

function rectOf(a: { left: number; bottom: number }): LobbyRect {
    return { x: a.left, y: a.bottom, w: LIFE_ENTRY_SIZE.width, h: LIFE_ENTRY_SIZE.height };
}
function apart(a: LobbyRect, b: LobbyRect): boolean {
    return a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
}

export function createLifeEntryLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeEntryLayout（大廳生活鈕避讓）');

    suite.test('直屏 1080×1920：生活鈕不壓底欄（出征，y 0～116）、榮譽牆、出去逛逛、推進一季那排的右側', () => {
        const life = rectOf(lifeEntryAnchor(true));
        const { street, honor, hint } = lobbyEntryRects(1080, 1920, 'portrait', true);
        assert.isTrue(life.y >= 116, `直屏生活鈕底緣 ${life.y} 壓到底欄`);
        assert.isTrue(apart(life, street), '直屏生活鈕與出去逛逛重疊');
        assert.isTrue(apart(life, honor), '直屏生活鈕與榮譽牆重疊');
        if (hint) assert.isTrue(apart(life, hint), '直屏生活鈕與提示重疊');
        assert.isTrue(life.x + life.w <= 1080 - 480, '直屏生活鈕右緣侵入推進一季（右 480～680）');
    });

    suite.test('橫屏 1920×1080：生活鈕不壓左下風雲榜，也不碰出去逛逛與榮譽牆', () => {
        const life = rectOf(lifeEntryAnchor(false));
        const rank: LobbyRect = { x: 24, y: LIFE_RANKING_ENTRY_SIZE.marginBottom, w: LIFE_RANKING_ENTRY_SIZE.width, h: LIFE_RANKING_ENTRY_SIZE.height };
        const { street, honor, hint } = lobbyEntryRects(1920, 1080, 'landscape', true);
        assert.isTrue(apart(life, rank), '橫屏生活鈕與風雲榜重疊');
        assert.isTrue(apart(life, street), '橫屏生活鈕與出去逛逛重疊');
        assert.isTrue(apart(life, honor), '橫屏生活鈕與榮譽牆重疊');
        if (hint) assert.isTrue(apart(life, hint), '橫屏生活鈕與提示重疊');
    });

    suite.test('直屏位置常數與 LobbyOverlayRules 的推進一季列同值（鎖住，避免日後漂移）', () => {
        assert.equals(LIFE_PORTRAIT_BOTTOM, PORTRAIT_ACTION_ROW_BOTTOM);
    });

    return suite;
}

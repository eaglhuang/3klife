import assert from 'node:assert/strict';
import { SCREEN_TIERS, findLandscapeOnlyHost, isHallIdle, parseTierTable, tierOf } from '../assets/scripts/ui/core/ScreenOrientationTier';
import { LOBBY_POPUP_HOST_ORDER } from '../assets/scripts/ui/scenes/LobbyPopupLayer';
import { TestSuite } from './TestRunner';

/** 12/16 直式大廳閒置時 Canvas 上的常駐啟用節點；這些一定要標成 portrait，否則一進大廳就被遮罩擋住 */
const IDLE_ACTIVE = ['Camera', 'SubLabel', 'Background', 'TreasuryStatusWidget', 'HonorWallEntry', '__ui-backdrop', 'LobbyMainHost', 'SeasonHudHost', 'CityHubHost', 'DeckSelectHost', 'LeadSelectHost', 'LobbyHallHost', 'StreetEntryButton', 'Year1GoalsHost', 'LordInteractionHost', 'ToastContainer'];

export function createScreenOrientationTierSuite(): TestSuite {
    const suite = new TestSuite('ScreenOrientationTier');
    suite.test('沒標級的畫面一律當需橫式', () => {
        assert.equal(tierOf('SomeNewHost'), 'landscape');
        assert.equal(tierOf('GeneralListPanel'), 'landscape');
    });
    suite.test('大廳閒置時的常駐節點都標 portrait（不誤擋大廳）', () => {
        for (const n of IDLE_ACTIVE) assert.equal(tierOf(n), 'portrait', n);
    });
    suite.test('直屏彈窗宿主與遮罩自己都標 portrait', () => {
        for (const n of LOBBY_POPUP_HOST_ORDER) assert.equal(tierOf(n), 'portrait', n);
        assert.equal(tierOf('RotateToLandscapeHost'), 'portrait');
    });
    suite.test('直拿開需橫式畫面 → 回報該宿主；可縮放不擋；橫屏永不擋', () => {
        assert.equal(findLandscapeOnlyHost([...IDLE_ACTIVE, 'GeneralListPanel'], 'portrait'), 'GeneralListPanel');
        assert.equal(findLandscapeOnlyHost([...IDLE_ACTIVE, 'WarehouseHost'], 'portrait'), null);
        assert.equal(findLandscapeOnlyHost([...IDLE_ACTIVE, 'GeneralListPanel'], 'landscape'), null);
        assert.equal(findLandscapeOnlyHost([...IDLE_ACTIVE, 'BrandNewHost'], 'portrait'), 'BrandNewHost');
    });
    suite.test('資料檔裡每一筆都是合法級別；解析會丟掉壞值', () => {
        for (const v of Object.values(SCREEN_TIERS)) assert.ok(['portrait', 'scalable', 'landscape'].includes(v));
        assert.deepEqual(parseTierTable({ tiers: { A: 'portrait', B: 'bad', C: 'landscape' } }), { A: 'portrait', C: 'landscape' });
        assert.deepEqual(parseTierTable(null), {});
    });
    suite.test('大廳殿閒置＝只有常駐節點；開著任何子畫面或彈窗就不算閒置（方向改變先不重載）', () => {
        assert.equal(isHallIdle(IDLE_ACTIVE), true);
        assert.equal(isHallIdle([...IDLE_ACTIVE, 'DailyReportHost']), false);
        assert.equal(isHallIdle([...IDLE_ACTIVE, 'GeneralListPanel']), false);
        assert.equal(isHallIdle([...IDLE_ACTIVE, 'WarehouseHost']), false);
    });
    return suite;
}

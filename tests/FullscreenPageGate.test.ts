/**
 * FullscreenPageGate.test.ts — 學府修業等全畫面頁開啟時，大廳浮層與日報／季報讓位（12/09 整合截圖事故）
 *
 * 鎖住：只有全畫面頁宿主顯示中才判定為開啟；大廳浮層名單與全畫面頁名單不重疊。
 */
import { FULLSCREEN_PAGE_NODE_NAMES, LOBBY_OVERLAY_NODE_NAMES, isFullscreenPageNode, isFullscreenPageOpen } from '../assets/scripts/ui/core/FullscreenPageGate';
import { assert, TestSuite } from './TestRunner';

export function createFullscreenPageGateSuite(): TestSuite {
    const suite = new TestSuite('FullscreenPageGate (全畫面頁讓位 12/09)');

    suite.test('學府入學與修業宿主是全畫面頁，其他宿主不是', () => {
        assert.isTrue(isFullscreenPageNode('AcademyEnrollHost'));
        assert.isTrue(isFullscreenPageNode('AcademySessionHost'));
        assert.isTrue(isFullscreenPageNode('DomesticHost'));
        assert.isTrue(isFullscreenPageNode('SortieSetupHost'));
        assert.isTrue(!isFullscreenPageNode('DailyReportHost'));
        assert.isTrue(!isFullscreenPageNode('Year1GoalsHost'));
    });

    suite.test('全畫面頁宿主都隱藏時，不算開啟', () => {
        const children = [
            { name: 'AcademySessionHost', activeInHierarchy: false },
            { name: 'AcademyEnrollHost', activeInHierarchy: false },
            { name: 'LobbyHallHost', activeInHierarchy: true },
        ];
        assert.isTrue(!isFullscreenPageOpen(children));
    });

    suite.test('修業宿主顯示中即算開啟（入口或 qa 直入都走這條）', () => {
        const children = [
            { name: 'LobbyHallHost', activeInHierarchy: true },
            { name: 'AcademySessionHost', activeInHierarchy: true },
        ];
        assert.isTrue(isFullscreenPageOpen(children));
    });

    suite.test('大廳浮層名單不含全畫面頁，兩者不重疊', () => {
        for (const name of LOBBY_OVERLAY_NODE_NAMES) {
            assert.isTrue(!FULLSCREEN_PAGE_NODE_NAMES.has(name), `${name} 不該同時是全畫面頁`);
        }
        assert.isTrue(LOBBY_OVERLAY_NODE_NAMES.includes('Year1GoalsHost'));
        assert.isTrue(LOBBY_OVERLAY_NODE_NAMES.includes('HonorWallHost'));
    });

    return suite;
}

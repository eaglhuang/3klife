/**
 * HallIdleHosts — 大廳常駐節點漏登記的話，換季排隊窗永遠不開、轉手機大廳也不重排
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { LOBBY_BASE_NODE_NAMES } from '../assets/scripts/ui/core/FullscreenPageGate';
import { canReloadHall, isHallIdle, mayApplyHallOrientation } from '../assets/scripts/ui/core/ScreenOrientationTier';
import { AutoPopupRun } from '../assets/scripts/core/systems/SeasonPopupQueue';

export function createHallIdleHostsSuite(): TestSuite {
    const suite = new TestSuite('HallIdleHosts (大廳常駐節點)');

    suite.test('守門：大廳本體與常駐元件名單裡的節點，都要算大廳閒置', () => {
        const missing = [...LOBBY_BASE_NODE_NAMES].filter((n) => !isHallIdle([n]));
        assert.equals('', missing.join(), '漏登記 ScreenOrientationTier.ts 的 HALL_IDLE_HOSTS');
    });

    suite.test('今天三件事小卡與網路狀態顯示中：可換方向、可重載；開著彈窗仍不行', () => {
        const hall = ['LobbyHallHost', 'TodayThreeHost', 'NetworkStatusHost'];
        assert.isTrue(mayApplyHallOrientation(true, hall, 'portrait'));
        assert.isTrue(mayApplyHallOrientation(true, hall, 'landscape'));
        assert.isTrue(canReloadHall(true, false, hall));
        assert.isFalse(canReloadHall(true, false, [...hall, 'MarriageProposalHost']));
    });

    suite.test('小卡顯示中：換季排隊窗會開', () => {
        let opened = false;
        const step = { id: 'proposal', decision: true, expires: true, pending: () => true, open: () => { opened = true; }, isOpen: () => opened };
        const run = new AutoPopupRun([step], 2, 0, () => undefined);
        run.pump(!isHallIdle(['LobbyHallHost', 'TodayThreeHost', 'NetworkStatusHost']));
        assert.isTrue(opened);
    });

    return suite;
}

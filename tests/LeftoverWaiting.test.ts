/** 換檔不留上一檔的他國通知；信箱待辦清掉要存檔；孩子小事的「去看看」不能按了沒反應 */
import { assert, TestSuite } from './TestRunner';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';
import { GameSession } from '../assets/scripts/core/managers/GameSession';

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

async function press(noteId: string, popup: unknown): Promise<string> {
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const log: string[] = [];
    const session = { dismissSeasonDigest: () => log.push('dismiss'), save: async () => { log.push('save'); }, pendingLineageMilestone: null };
    const scene = Object.create(LobbyScene.prototype);
    Object.assign(scene, { _childGrowthPopup: popup, _mindPanel: { refresh: () => log.push('refresh') } });
    const original = ServiceLoader.getInstance;
    ServiceLoader.getInstance = (() => ({ session })) as never;
    try { scene._openWaiting(noteId); await tick(); await tick(); } finally { ServiceLoader.getInstance = original; }
    return log.join(',');
}

export function createLeftoverWaitingSuite(): TestSuite {
    const suite = new TestSuite('LeftoverWaiting（換檔通知與信箱待辦）');

    suite.test('開新局清掉上一檔的他國通知', () => {
        const s: any = new GameSession();
        s._rivalNotices = ['上一檔的通知'];
        s.startNewGame(1);
        assert.equals(0, s.consumeRivalNotices().length);
    });

    suite.test('讀另一份存檔清掉上一檔的他國通知', async () => {
        const other: any = new GameSession();
        other.startNewGame(2);
        const s: any = new GameSession();
        s._rivalNotices = ['上一檔的通知'];
        await s.applySnapshot(other.createSnapshot(new Date(0)));
        assert.equals(0, s.consumeRivalNotices().length);
        s.startNewGame(3); // 收掉讀檔發布的全域城主表
    });

    suite.test('過期待辦清掉後要存檔', async () => {
        assert.equals('dismiss,refresh,save', await press('waiting-lineage-5', null));
    });

    suite.test('孩子小事已經沒有待決：按去看看就清掉待辦並存檔', async () => {
        const popup = { hasPending: async () => false, open: async () => false, host: {} };
        assert.equals('dismiss,refresh,save', await press('waiting-childGrowth-5', popup));
    });

    suite.test('孩子小事還有待決：開窗、待辦保留', async () => {
        let opened = 0;
        const popup = { hasPending: async () => true, open: async () => { opened++; return true; }, host: {} };
        assert.equals('', await press('waiting-childGrowth-5', popup));
        assert.equals(1, opened);
    });

    return suite;
}

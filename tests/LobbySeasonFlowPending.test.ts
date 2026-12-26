/** 換年後：成長小事還在查詢時，典禮補開不可搶在年度總結前面 */
import { assert, TestSuite } from './TestRunner';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function rig(growth: Promise<boolean>) {
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const calls: string[] = [];
    const scene = Object.create(LobbyScene.prototype);
    Object.defineProperty(scene, 'isValid', { value: true });
    Object.defineProperty(scene, 'node', { value: { isValid: true } });
    Object.assign(scene, {
        _seasonFlowPending: false, _autoPopups: null, _ceremonyHost: null, _pendingCeremonyYear: 1,
        _childGrowthPopup: { hasPending: () => growth },
        _prisonerShowing: () => false,
        _openYearEndCeremony: () => calls.push('ceremony'),
        _runAutoPopups: () => calls.push('queued'),
        // 換季流程的尾端：前段彈窗收完就開始排自動彈窗
        _onClickAdvanceSeason: async () => { scene._startAutoPopups(0, false); },
    });
    return { scene, calls };
}

export function createLobbySeasonFlowPendingSuite(): TestSuite {
    const suite = new TestSuite('LobbySeasonFlowPending（查詢期間典禮補開讓路）');
    const withSession = async (body: () => Promise<void>): Promise<void> => {
        const original = ServiceLoader.getInstance;
        ServiceLoader.getInstance = (() => ({ session: { gameTime: { currentYear: 1, currentSeason: 4 }, yearEndDefenseYear: 1 } })) as never;
        try { await body(); } finally { ServiceLoader.getInstance = original; }
    };
    suite.test('查詢還沒回來：不開典禮；回來後排隊並放掉旗標', () => withSession(async () => {
        let done: (v: boolean) => void = () => undefined;
        const { scene, calls } = rig(new Promise<boolean>((resolve) => { done = resolve; }));
        await scene._resumeYearEndRollover();
        assert.equals('', calls.join(','), '典禮不可搶在年度總結前');
        done(false);
        await tick();
        assert.equals('queued', calls.join(','));
        assert.isFalse(scene._seasonFlowPending);
    }));
    suite.test('查詢失敗：照樣排隊、旗標放掉', () => withSession(async () => {
        const failed = Promise.reject(new Error('query'));
        failed.catch(() => undefined);
        const { scene, calls } = rig(failed);
        await scene._resumeYearEndRollover();
        await tick();
        assert.equals('queued', calls.join(','));
        assert.isFalse(scene._seasonFlowPending);
    }));
    return suite;
}

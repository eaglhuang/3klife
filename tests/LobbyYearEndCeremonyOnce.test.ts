/** 換年典禮在每條路上都剛好播一次（含成長查詢失敗、自動彈窗丟錯） */
import { assert, TestSuite } from './TestRunner';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function rig(opts: { growth?: Promise<boolean>; report?: boolean; runThrows?: boolean }) {
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const log: string[] = [];
    const reportNode = { active: false };
    const scene = Object.create(LobbyScene.prototype);
    Object.defineProperty(scene, 'isValid', { value: true });
    Object.defineProperty(scene, 'node', { value: { isValid: true, scene: { getComponentInChildren: () => ({ node: { getChildByName: () => reportNode } }) } } });
    Object.assign(scene, {
        _windows: { isWaiting: () => false, blocked: () => false, hold: () => false, flush: () => {} },
        _seasonFlowPending: false, _autoPopups: null, _ceremonyHost: null, _pendingCeremonyYear: 1,
        _pendingYearReport: opts.report ? {} : null,
        _yearReport: { open: () => { reportNode.active = true; log.push('report'); } },
        _childGrowthPopup: { hasPending: () => opts.growth ?? Promise.resolve(false) },
        _eventModals: { isIdle: () => true },
        _daughterRoute: null, _marriageProposal: null,
        _prisonerShowing: () => false,
        _activeCanvasHostNames: () => [],
        _openYearEndCeremony: () => { log.push('ceremony'); scene._ceremonyHost = { node: { active: true, isValid: true } }; return true; },
        _onClickAdvanceSeason: async () => { scene._startAutoPopups(0, false); },
    });
    if (opts.runThrows) scene._runAutoPopups = () => { throw new Error('boom'); };
    /** 播完典禮、大廳再推幾次佇列：不可再開第二次 */
    const settle = async (): Promise<void> => {
        await tick();
        if (reportNode.active) { reportNode.active = false; scene._pumpAutoPopups(); }
        if (scene._ceremonyHost) scene._ceremonyHost.node.active = false;
        scene._pendingCeremonyYear = 0;
        scene._pumpAutoPopups();
        await tick();
    };
    return { scene, log, settle };
}

export function createLobbyYearEndCeremonyOnceSuite(): TestSuite {
    const suite = new TestSuite('LobbyYearEndCeremonyOnce（典禮剛好一次）');
    const run = (name: string, opts: () => Parameters<typeof rig>[0], viaRollover: boolean, expected: string): void => {
        suite.test(name, async () => {
            const original = ServiceLoader.getInstance;
            ServiceLoader.getInstance = (() => ({ session: { gameTime: { currentYear: 1, currentSeason: 4 }, yearEndDefenseYear: 1, pendingLineageMilestone: null, pendingLordDefense: () => null } })) as never;
            try {
                const { scene, log, settle } = rig(opts());
                if (viaRollover) await scene._resumeYearEndRollover(); else scene._startAutoPopups(0, false);
                await settle();
                assert.equals(expected, log.join(','));
            } finally { ServiceLoader.getInstance = original; }
        });
    };
    const rejected = (): Promise<boolean> => { const p = Promise.reject(new Error('query')); p.catch(() => undefined); return p as Promise<boolean>; };
    for (const rollover of [true, false]) {
        const way = rollover ? '守城後自動換年' : '平常換年';
        run(`${way}：年度總結之後典禮一次`, () => ({ report: true }), rollover, 'report,ceremony');
        run(`${way}：沒有年報時典禮一次`, () => ({}), rollover, 'ceremony');
        run(`${way}：成長查詢失敗仍一次`, () => ({ growth: rejected() }), rollover, 'ceremony');
        run(`${way}：自動彈窗丟錯仍一次`, () => ({ runThrows: true }), rollover, 'ceremony');
    }
    return suite;
}

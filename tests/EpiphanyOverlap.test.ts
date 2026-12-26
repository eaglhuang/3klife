/**
 * 頓悟小卡不疊窗：換年等小卡回答完才跑；換年後的自動彈窗也等小卡。
 */
import { assert, TestSuite } from './TestRunner';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function rig(state: { asking: boolean; waiting: boolean }) {
    const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
    const log: string[] = [];
    const scene = Object.create(LobbyScene.prototype);
    Object.defineProperty(scene, 'isValid', { value: true });
    Object.defineProperty(scene, 'node', { value: { isValid: true } });
    Object.assign(scene, {
        _epiphanyCard: { get asking() { return state.asking; } },
        _windows: { isWaiting: (id: string) => id === 'epiphany' && state.waiting },
        _rolloverWaitsForEpiphany: false,
        _eventModals: { isIdle: () => true },
        _prisonerShowing: () => false,
        _activeCanvasHostNames: () => [],
        _onClickAdvanceSeason: async () => { log.push('advance'); },
        _openCeremonyIfMissed: () => {},
    });
    return { scene, log };
}

export function createEpiphanyOverlapSuite(): TestSuite {
    const suite = new TestSuite('EpiphanyOverlap (頓悟小卡不疊窗)');

    suite.test('換年：小卡排隊或開著時等，回答後接著跑一次', async () => {
        const original = ServiceLoader.getInstance;
        ServiceLoader.getInstance = (() => ({ session: { gameTime: { currentYear: 1, currentSeason: 4 }, yearEndDefenseYear: 1 } })) as never;
        try {
            const state = { asking: false, waiting: true };
            const { scene, log } = rig(state);
            await scene._resumeYearEndRollover();
            scene._resumeRolloverAfterEpiphany();
            state.waiting = false; state.asking = true;
            scene._resumeRolloverAfterEpiphany();
            assert.equals('', log.join(','));
            state.asking = false;
            scene._resumeRolloverAfterEpiphany();
            scene._resumeRolloverAfterEpiphany();
            await tick();
            assert.equals('advance', log.join(','));
        } finally { ServiceLoader.getInstance = original; }
    });

    suite.test('換年後的自動彈窗：小卡開著（含延遲出現中）時擋住', () => {
        const state = { asking: true, waiting: false };
        const { scene } = rig(state);
        const blocked: boolean[] = [];
        scene._autoPopups = { pump: (b: boolean) => { blocked.push(b); }, done: false };
        scene._pumpAutoPopups();
        state.asking = false;
        scene._pumpAutoPopups();
        assert.equals('true,false', blocked.join(','));
    });

    return suite;
}

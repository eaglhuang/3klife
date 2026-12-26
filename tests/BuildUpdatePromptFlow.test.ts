/**
 * BuildUpdatePromptFlow.test.ts — 新版提示：忙的時候不跳、晚點再跳；重整前先存檔（1226-f）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { createBuildUpdatePromptFlow } from '../assets/scripts/core/services/BuildUpdatePromptFlow';

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function rig() {
    const state = { busy: false, saveOk: true, shown: 0, log: [] as string[], timers: [] as Array<() => void>, reload: () => {}, later: () => {} };
    const flow = createBuildUpdatePromptFlow({
        pendingId: async () => 'v2',
        dismiss: () => { state.log.push('dismiss'); },
        canShow: () => !state.busy,
        show: (onReload, onLater) => { state.shown++; state.reload = onReload; state.later = onLater; },
        save: async () => { state.log.push('save'); return state.saveOk; },
        reload: () => { state.log.push('reload'); },
        setTimer: (fn) => { state.timers.push(fn); return fn; },
        clearTimer: (h) => { state.timers = state.timers.filter((t) => t !== h); },
    });
    const runTimer = async (): Promise<void> => { state.timers.shift()?.(); await tick(); };
    return { state, flow, runTimer };
}

export function createBuildUpdatePromptFlowSuite(): TestSuite {
    const suite = new TestSuite('新版提示時機');

    suite.test('典禮中不跳；只排一個重試，結束後才跳', async () => {
        const { state, flow, runTimer } = rig();
        state.busy = true;
        await flow.check();
        await flow.check();
        assert.equals(0, state.shown);
        assert.equals(1, state.timers.length);
        state.busy = false;
        await runTimer();
        assert.equals(1, state.shown);
    });

    suite.test('按重新整理：先存檔再重整', async () => {
        const { state, flow } = rig();
        await flow.check();
        state.reload();
        await tick();
        assert.equals('save,reload', state.log.join(','));
    });

    suite.test('窗開著時跳出典禮：按了不重整，之後再問', async () => {
        const { state, flow, runTimer } = rig();
        await flow.check();
        state.busy = true;
        state.reload();
        await tick();
        assert.equals('', state.log.join(','));
        state.busy = false;
        await runTimer();
        assert.equals(2, state.shown);
    });

    suite.test('存檔失敗不重整', async () => {
        const { state, flow } = rig();
        state.saveOk = false;
        await flow.check();
        state.reload();
        await tick();
        assert.equals('save', state.log.join(','));
    });

    suite.test('稍後：記下不再問；關掉後不留計時器', async () => {
        const { state, flow } = rig();
        await flow.check();
        state.later();
        assert.equals('dismiss', state.log.join(','));
        state.busy = true;
        await flow.check();
        flow.dispose();
        assert.equals(0, state.timers.length);
    });

    suite.test('大廳接線：共用轉向重載的忙碌判斷、重整前走 session.save、開大堂後就安裝', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.isTrue(src.includes('this._isHallSafeToReload()'));
        assert.isTrue(src.includes('flowBusy: this._isHallFlowBusy()'));
        assert.isTrue(src.indexOf('installBuildUpdatePrompt(this.node') < src.indexOf('void this._runDeferredMounts();'));
    });

    return suite;
}

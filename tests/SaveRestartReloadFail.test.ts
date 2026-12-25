/**
 * SaveRestartReloadFail.test.ts - 換存檔後重新載入失敗：要回報失敗（讓畫面提示重開遊戲），
 * 而且舊記憶體的存檔不可覆蓋剛換入的新存檔。
 */
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import { registerSaveCommands, type LocalSaveStore } from '../assets/scripts/core/api/localserver/SaveCommands';
import { registerSaveRestartCommands } from '../assets/scripts/core/api/localserver/SaveRestartCommands';
import type { PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { planAfterReload, RELOAD_FAIL_PROMPT } from '../assets/scripts/core/services/SaveReloadFailPrompt';
import { reloadApp } from '../assets/scripts/core/services/SaveRestartRunner';
import { SAVE_RESTART_FALLBACK } from '../assets/scripts/core/services/SaveRestartText';
import { stampSnapshot } from '../assets/scripts/core/services/SnapshotOrder';
import { assert, TestSuite } from './TestRunner';

function setup() {
    const written: string[] = [];
    const store: LocalSaveStore = {
        load: async () => JSON.parse('{"tag":"disk"}'),
        save: async (snapshot) => { written.push(String(Reflect.get(snapshot, 'tag'))); },
        loadRev: async () => 0,
        lastLoadRecoveredFromBackup: () => false,
    };
    const api = new LocalApiAdapter();
    registerSaveCommands(api, store);
    registerSaveRestartCommands(api, () => ({
        describeCurrent: async () => null,
        describeRestartBackup: async () => null,
        restartWithBackup: async () => ({ ok: true }),
        restoreFromRestartBackup: async () => ({ ok: false, reason: 'NO_BACKUP' }),
    }));
    const snap = (tag: string): PlayerSaveSnapshot => stampSnapshot(JSON.parse(`{"tag":"${tag}"}`));
    const save = (snapshot: PlayerSaveSnapshot) => api.cmd('save.full', { snapshot });
    return { api, written, snap, save };
}

export function createSaveRestartReloadFailSuite(): TestSuite {
    const suite = new TestSuite('SaveRestartReloadFail');
    const boom = (): void => { throw new Error('reload blocked'); };

    suite.test('reloadApp reports true when the page reload is triggered', () => {
        let called = 0;
        assert.equals(true, reloadApp({ reload: () => { called++; } }, () => {}));
        assert.equals(1, called);
    });

    suite.test('reloadApp reports false when the page reload throws', () => {
        assert.equals(false, reloadApp({ reload: boom }, () => {}));
    });

    suite.test('reloadApp reports false when there is no page and the engine restart throws', () => {
        assert.equals(false, reloadApp(null, boom));
    });

    suite.test('reloadApp reports true when the engine restart succeeds', () => {
        let restarted = 0;
        assert.equals(true, reloadApp(null, () => { restarted++; }));
        assert.equals(1, restarted);
    });

    suite.test('the reopen prompt says to close and reopen, and that progress since then is not saved', () => {
        const text = SAVE_RESTART_FALLBACK['save.reload.fail'];
        assert.isTrue(text.includes('請關掉再重新打開遊戲'));
        assert.isTrue(text.includes('重開前玩的進度不會保存'));
    });

    suite.test('a failed reload shows a full-screen overlay that blocks input and cannot be dismissed', () => {
        const plan = planAfterReload(false);
        assert.isTrue(plan.showOverlay, 'overlay must appear');
        assert.equals('save.reload.fail', plan.textKey);
        assert.isTrue(RELOAD_FAIL_PROMPT.fullScreen);
        assert.isTrue(RELOAD_FAIL_PROMPT.blocksInput);
        assert.isFalse(RELOAD_FAIL_PROMPT.dismissible, 'no close button, the player must reopen the game');
    });

    suite.test('a successful reload shows no overlay', () => {
        assert.isFalse(planAfterReload(true).showOverlay);
    });

    suite.test('guard: after a failed reload the old memory still cannot overwrite the swapped save', async () => {
        const { api, written, snap, save } = setup();
        await api.cmd('save.restart', {});
        reloadApp({ reload: boom }, boom);
        await save(snap('stale-old-game'));
        assert.equals('', written.join(','));
    });

    return suite;
}

/** 按「重新整理」的當下確認窗還掛在畫布上：要等它銷毀後才判斷忙不忙（1227-b）。替身，不是真 Cocos。 */
import { assert, TestSuite } from './TestRunner';

type Loose = Record<string, any>;

export function createBuildUpdatePromptModalSuite(): TestSuite {
    const suite = new TestSuite('BuildUpdatePromptModal (新版提示按下重整)');

    suite.test('窗還在時不判斷；窗收掉後照常存檔重整', async () => {
        const modal = require('../assets/scripts/ui/components/ConfirmModal') as Loose;
        const check = (require('../assets/scripts/core/services/BuildUpdateCheck') as Loose).buildUpdateCheck as Loose;
        const runner = require('../assets/scripts/core/services/SaveRestartRunner') as Loose;
        const { installBuildUpdatePrompt, BUILD_UPDATE_AFTER_CLOSE_MS } = require('../assets/scripts/ui/components/BuildUpdatePrompt');
        const game = require('cc').game as Loose;
        const saved = { show: modal.showConfirmModal, pending: check.pendingId, reload: runner.reloadApp, on: game.on, off: game.off };
        let modalOpen = false;
        let reloaded = 0;
        let press: (() => void) | undefined;
        modal.showConfirmModal = (_host: unknown, spec: Loose) => { modalOpen = true; press = spec.buttons[1].onClick; };
        check.pendingId = async () => 'b2';
        runner.reloadApp = () => { reloaded++; };
        game.on = () => {};
        game.off = () => {};
        try {
            const dispose = installBuildUpdatePrompt({ isValid: true }, { t: (k: string) => k, canShow: () => !modalOpen, save: async () => true });
            await new Promise((r) => setTimeout(r, 0));
            press!();
            assert.equals(0, reloaded);
            modalOpen = false; // 幀末銷毀
            await new Promise((r) => setTimeout(r, BUILD_UPDATE_AFTER_CLOSE_MS + 30));
            assert.equals(1, reloaded);
            dispose();
        } finally {
            modal.showConfirmModal = saved.show;
            check.pendingId = saved.pending;
            runner.reloadApp = saved.reload;
            game.on = saved.on;
            game.off = saved.off;
        }
    });

    return suite;
}

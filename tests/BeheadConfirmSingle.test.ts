/**
 * 斬首確認窗：窗還開著時再按一次，不可再開第二個確認窗；第二次當沒確認（回 false）。
 * 假 uiConfirm：只數開了幾次、可控制何時回答。
 */
import { TestSuite, assert } from './TestRunner';

/* eslint-disable @typescript-eslint/no-explicit-any */

export function createBeheadConfirmSingleSuite(): TestSuite {
    const suite = new TestSuite('斬首確認窗只開一個');

    suite.test('確認窗開著時再按：只開一個窗，第二次回 false，第一次照常', async () => {
        const kit = require('../assets/scripts/ui/kit/UiPopup');
        const realConfirm = kit.uiConfirm;
        const opened: Array<(r: string) => void> = [];
        kit.uiConfirm = () => new Promise((resolve) => { opened.push((r) => resolve(r)); });
        try {
            const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene');
            const scene: any = Object.create(LobbyScene.prototype);
            scene.node = { scene: null, isValid: true };
            const view = { title: 't', body: 'b', confirm: 'y', cancel: 'n' };
            const first = scene._confirmBehead(view);
            const second = scene._confirmBehead(view);
            assert.equals(1, opened.length, '連按時應只開一個確認窗');
            assert.isTrue((await second) === false, '窗開著時的第二次呼叫應回 false');
            opened[0]('confirm');
            assert.isTrue((await first) === true, '第一次應照常收到「是」');
            // 窗關了之後，新的一次要能正常再開
            const third = scene._confirmBehead(view);
            assert.equals(2, opened.length, '關窗後再按應能再開');
            opened[1]('cancel');
            assert.isTrue((await third) === false);
        } finally {
            kit.uiConfirm = realConfirm;
        }
    });

    return suite;
}

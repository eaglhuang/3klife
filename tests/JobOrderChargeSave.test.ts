/**
 * JobOrderChargeSave.test.ts — 任一筆寫檔都當「就在這裡被關掉」：不可只有扣款或只有效果。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { allOrNothing, rig, tick } from './SaveHoldRig';
import { withSavesHeld } from '../assets/scripts/core/systems/SavesHeld';
export function createJobOrderChargeSaveSuite(): TestSuite {
    const suite = new TestSuite('JobOrderChargeSave');

    suite.test('靈玉扣款走指令（要等），再拿轉職令：同一筆', async () => {
        const t = await rig();
        await withSavesHeld(t.session, async () => { t.wallet.spendGold(50); await tick(); await t.effect(); });
        await tick();
        allOrNothing(t.written, t.before, t.point());
    });

    suite.test('大廳轉職令有接上', () => {
        assert.isTrue(fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8').includes('buyOrder: async () => withSavesHeld('));
    });

    return suite;
}

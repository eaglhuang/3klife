/**
 * ExtremeClaimSave.test.ts — 任一筆寫檔都當「就在這裡被關掉」：不可只有扣款或只有效果。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { allOrNothing, rig, tick } from './SaveHoldRig';
import { itemCount, ITEM_JOB_CHANGE_ORDER, ITEM_TRIAL_TICKET } from '../assets/scripts/core/systems/PlayerInventory';
export function createExtremeClaimSaveSuite(): TestSuite {
    const suite = new TestSuite('ExtremeClaimSave');

    suite.test('領多件道具：不是全領到就是整筆沒領', async () => {
        const t = await rig();
        const s = t.session as any;
        s._extremeTask = { ...s._extremeTask, rewards: [
            { kind: 'item', itemId: ITEM_JOB_CHANGE_ORDER, count: 1 }, { kind: 'item', itemId: ITEM_TRIAL_TICKET, count: 1 },
        ] };
        const trial = itemCount(t.session.inventory, ITEM_TRIAL_TICKET);
        const seen: string[] = [];
        const save = s._save.save.bind(s._save);
        s._save.save = async (snap: any, rev?: number) => { seen.push(`${itemCount(t.session.inventory, ITEM_TRIAL_TICKET)}`); await save(snap, rev); };
        await t.session.claimExtremeTaskRewards(() => undefined);
        await tick();
        assert.equals(`${trial + 1}`, seen.join(','));
    });

    return suite;
}

/**
 * EpiphanyChargeSave.test.ts — 任一筆寫檔都當「就在這裡被關掉」：不可只有扣款或只有效果。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { allOrNothing, rig, tick } from './SaveHoldRig';
import { settleEpiphanyOffer } from '../assets/scripts/ui/core/PrisonerEpiphanyAsk';
export function createEpiphanyChargeSaveSuite(): TestSuite {
    const suite = new TestSuite('EpiphanyChargeSave');

    suite.test('學到和扣款同一筆；問玩家時照常存', async () => {
        const t = await rig();
        await settleEpiphanyOffer({
            session: { holdActionSaves: t.hold, acceptReleaseEpiphany: async () => { await t.effect(); return { suppliesSpent: 500 }; } } as any,
            wallet: t.wallet,
            askEpiphany: async () => { await t.session.save(); assert.equals(1, t.written.length); t.written.length = 0; return true; },
        }, { cost: 500 });
        await tick();
        allOrNothing(t.written, t.before, t.point());
    });

    return suite;
}

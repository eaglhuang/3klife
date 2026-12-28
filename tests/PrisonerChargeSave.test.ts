/**
 * PrisonerChargeSave.test.ts — 任一筆寫檔都當「就在這裡被關掉」：不可只有扣款或只有效果。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { allOrNothing, rig, tick } from './SaveHoldRig';
import { PrisonerDisposalController } from '../assets/scripts/ui/core/PrisonerDisposalController';
import { PrisonerPopupController } from '../assets/scripts/ui/core/PrisonerPopupController';
const prison = (t: Awaited<ReturnType<typeof rig>>, spent: number) => ({
    holdActionSaves: t.hold,
    prison: { pending: [], prisoners: [], released: [] },
    military: { food: 0 },
    resolvePrisoner: async () => { await t.effect(); return { ok: true, goldSpent: spent, reasons: [], record: { targetUid: 'u', targetName: 'n' }, targetName: 'n' }; },
    giftPrisoner: async () => { await t.effect(); return { ok: true, goldSpent: spent, affectionGained: 1 }; },
    acceptReleaseEpiphany: async () => { await t.effect(); return { suppliesSpent: spent }; },
});

export function createPrisonerChargeSaveSuite(): TestSuite {
    const suite = new TestSuite('PrisonerChargeSave');

    for (const [name, run] of [
        ['處置頁：處置', async (c: any) => { c._phase = 'choose'; c._selected = 'RELEASE'; await c._confirm(); }],
        ['處置頁：送禮', async (c: any) => { c._phase = 'choose'; await c._gift(); }],
    ] as const) {
        suite.test(name, async () => {
            const t = await rig();
            const c = new PrisonerDisposalController({ session: prison(t, 30), wallet: t.wallet } as any) as any;
            c._resolve = () => ({ record: { targetUid: 'u', targetName: 'n' } });
            c._optionState = () => ({ enabled: true });
            await run(c);
            await tick();
            allOrNothing(t.written, t.before, t.point());
        });
    }

    for (const [name, run] of [
        ['彈窗：處置', (c: any) => c.decide('RELEASE')],
        ['彈窗：送禮', (c: any) => c.gift()],
    ] as const) {
        suite.test(name, async () => {
            const t = await rig();
            const c = new PrisonerPopupController({ session: prison(t, 30), wallet: t.wallet } as any) as any;
            c._resolve = () => ({ record: { targetUid: 'u', targetName: 'n' } });
            await run(c);
            await tick();
            allOrNothing(t.written, t.before, t.point());
        });
    }

    return suite;
}

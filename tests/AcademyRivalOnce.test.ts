/** 勁敵比試：考試回合只在回合結束那一步比一次；外出、療養收尾也要顯示 */
import { assert, TestSuite } from './TestRunner';
import { academyFlowBugRig, clearAcademyBlocks } from './AcademyFlowBugRig';
import { applyAcademyStep } from '../assets/scripts/core/systems/nurture/AcademyStepRule';
import { rivalResultOf } from '../assets/scripts/core/systems/nurture/AcademyRival';
import type { AcademyActionPayload } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const ENDINGS: AcademyActionPayload[] = [
    { actionType: 'TRAIN', targetStat: 'int' }, { actionType: 'REST' }, { actionType: 'OUTING' }, { actionType: 'RECUPERATE' },
];

async function examRecord(turn: number) {
    const h = await academyFlowBugRig();
    await h.ctrl.enroll();
    await clearAcademyBlocks(h);
    const c = h.port.record!.committed;
    c.currentTurn = turn;
    c.pendingInterrupt = null;
    for (const k of ['str', 'lea', 'int', 'pol', 'cha'] as const) c.stats[k] = 900;
    const g = c.gimmickStatePayload as { eventPending?: string | null; debatePending?: boolean };
    g.eventPending = null;
    g.debatePending = false;
    c.negativeStatuses = ['INJURY' as never];
    h.port.record!.acknowledged = true;
    (h.ctrl as unknown as { _store: { replace(r: unknown): void } })._store.replace(h.port.record);
    return h;
}

export function createAcademyRivalOnceSuite(): TestSuite {
    const suite = new TestSuite('AcademyRivalOnce（勁敵一場只比一次）');
    for (const turn of [18, 36]) {
        suite.test(`第 ${turn} 回合：相遇不比，四種收尾各比一次，重播一致`, async () => {
            const h = await examRecord(turn);
            const record = h.port.record!;
            (record.committed.gimmickStatePayload as { eventPending: string | null }).eventPending = 'x';
            const mid = { ...record.committed, stats: { ...record.committed.stats } };
            assert.equals(null, rivalResultOf(record.committed, mid), '中途步驟不比');
            (record.committed.gimmickStatePayload as { eventPending: string | null }).eventPending = null;
            for (const action of ENDINGS) {
                const a = applyAcademyStep(record, { action });
                assert.equals(turn, a.rival?.round, action.actionType);
                assert.equals(1, (a.record.committed.rivalWinTurns ?? []).length, action.actionType);
                assert.equals(JSON.stringify(a.rival), JSON.stringify(applyAcademyStep(record, { action }).rival));
            }
        });
        suite.test(`第 ${turn} 回合：畫面四種收尾都顯示一次`, async () => {
            for (const action of ENDINGS) {
                const h = await examRecord(turn);
                let shown = 0;
                (h.ctrl as unknown as { _deps: { showRivalResult(): Promise<boolean> } })._deps.showRivalResult = () => { shown += 1; return Promise.resolve(true); };
                await h.ctrl.openSession();
                assert.isTrue(await h.ctrl.act(action), `${action.actionType} ${h.ctrl.mode} ${h.toasts.join("｜")}`);
                if (h.ctrl.mode === 'settling') await (h.ctrl as unknown as { _confirmByPlayer(): Promise<void> })._confirmByPlayer();
                await clearAcademyBlocks(h);
                assert.equals(1, shown, action.actionType);
            }
        });
    }
    return suite;
}

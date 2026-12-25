/**
 * 【量測用，全綠＝記錄現況】升學堂鈕沒有確認：隔 0.3 秒以上按兩次就升兩級。
 * 真的：AcademyFlowController.tapShop、學識點商店 view 與帳本、TapGuard。假的：學府紀錄、提示、落盤。
 */
import { assert, TestSuite } from '../TestRunner';
import { TapGuard } from '../../assets/scripts/core/systems/TapGuardCore';
import { AcademyFlowController } from '../../assets/scripts/ui/core/AcademyFlowController';
import { createKnowledgeLedger, earnKnowledge, readSnapshotKnowledgeLedger } from '../../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';

/* eslint-disable @typescript-eslint/no-explicit-any */

function run(times: number[], balance = 100, level = 0, tab: 'facility' | 'tactic' = 'facility') {
    const ledger = earnKnowledge(createKnowledgeLedger(), 'course', balance, {}).ledger;
    let record: any = { committed: { knowledgeLedger: ledger, facilityLevel: level, currentTurn: 1, learnedTactics: [], academyPointsMigrated: true } };
    const ctrl: any = Object.create(AcademyFlowController.prototype);
    Object.assign(ctrl, {
        _shop: { tab, page: 0 },
        _store: { read: () => record, replace: (r: any) => { record = r; } },
        _deps: { toast: () => undefined },
        _snapshot: () => record.committed,
        _t: (k: string) => k, _markOnboarding: () => undefined, _refreshSession: () => undefined, _persistQuiet: async () => undefined,
    });
    let t = 1_000_000;
    const guard = new TapGuard({ now: () => t });
    const node = { name: 'shopRowAct0' };
    for (const at of times) { t = 1_000_000 + at; if (guard.accept(node)) ctrl.tapShop('shopRowAct0'); }
    return { level: record.committed.facilityLevel, spent: readSnapshotKnowledgeLedger({ knowledgeLedger: ledger } as any).balance - record.committed.knowledgeLedger.balance };
}

export function createAcademyHallDoubleClickSuite(): TestSuite {
    const suite = new TestSuite('量測：升學堂連按');
    suite.test('按一次 0→1 級扣 4', () => { const r = run([0]); assert.equals(1, r.level); assert.equals(4, r.spent); });
    suite.test('150ms 連按只升一級', () => { assert.equals(4, run([0, 150]).spent); });
    suite.test('350ms 連按升兩級', () => {
        for (let level = 0; level <= 3; level++) {
            const r = run([0, 350], 100, level);
            console.log(`    ${level}→${r.level} 共扣 ${r.spent}`);
            assert.equals(level + 2, r.level);
        }
    });
    suite.test('學府內戰法列：買完該列留在原位（已學），350ms 連按不會再扣', () => {
        const one = run([0], 100, 0, 'tactic');
        const two = run([0, 350], 100, 0, 'tactic');
        console.log(`    一次扣 ${one.spent}；兩次扣 ${two.spent}`);
        assert.equals(30, one.spent);
        assert.equals(30, two.spent);
    });
    return suite;
}

if (require.main === module) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createAcademyHallDoubleClickSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}

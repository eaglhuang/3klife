/**
 * AcademySeasonEndState.test.ts — 期末加點宿主狀態轉換、舊檔相容（gradbuy）
 */
import { TestSuite, assert } from './TestRunner';
import { applySeasonEndCommit, seasonEndHostStateOf } from '../assets/scripts/ui/core/AcademySeasonEndState';
import { normalizeAcademySnapshotP2 } from '../assets/scripts/core/services/GameAcademySaveStore';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

function baseSnapshot(extra: Partial<AcademyStateSnapshot> = {}): AcademyStateSnapshot {
    return {
        schemaVersion: 1,
        childId: 'child-1',
        clanUuid: 'clan',
        academyId: 'academy',
        prngSeedHex: '00',
        currentTurn: 36,
        energy: 0,
        stepIndex: 0,
        stats: { str: 1, lea: 1, int: 1, pol: 1, cha: 1 },
        learnedTactics: ['tactic-a'],
        learnedTraits: [],
        chronicles: [],
        interruptOptions: [],
        graduated: true,
        gimmickStatePayload: {},
        ...extra,
    } as unknown as AcademyStateSnapshot;
}

export function createAcademySeasonEndStateSuite(): TestSuite {
    const suite = new TestSuite('AcademySeasonEndState');

    suite.test('舊檔缺欄位：讀為 0 點、0 次、空池', () => {
        const state = seasonEndHostStateOf(baseSnapshot());
        assert.equals(0, state.ledger.balance, '缺 academyPoints 讀為 0 點');
        assert.equals(0, state.purchasesThisSeason, '本季購買次數預設 0');
        assert.equals(0, state.spentThisSeason, '本季花費預設 0');
        assert.equals(0, state.poolIds.length, '戰法池預設空');
        assert.equals(1, state.learnedIds.length, '已學會取快照 learnedTactics');
    });

    suite.test('null 快照回空狀態，不拋錯', () => {
        const state = seasonEndHostStateOf(null);
        assert.equals(0, state.ledger.balance, 'null 快照 0 點');
        assert.equals(0, state.learnedIds.length, 'null 快照無已學會');
    });

    suite.test('commit 寫回帳本、本季計數，並記下已學會（不重複付費）', () => {
        const before = baseSnapshot({ academyPoints: { balance: 50, earned: 60, spent: 10 } });
        const after = applySeasonEndCommit(before, {
            tacticId: 'tactic-b',
            price: 30,
            ledger: { balance: 20, earned: 60, spent: 40 },
            purchasesThisSeason: 1,
            spentThisSeason: 30,
        });
        assert.equals(20, after.academyPoints!.balance, '帳本寫回');
        assert.equals(1, after.purchasesThisSeason!, '本季購買次數寫回');
        assert.equals(30, after.spentThisSeason!, '本季花費寫回');
        assert.isTrue(after.learnedTactics.includes('tactic-b'), '買到的戰法記為已學會');
        assert.equals(50, before.academyPoints!.balance, '原快照不被改動');
    });

    suite.test('normalize：壞值丟掉、合法值保留，缺欄位不補', () => {
        const raw = baseSnapshot({
            academyHintCandidates: ['a', 3 as unknown as string],
            academyHintCounts: { a: 2, b: -1, c: 1.5 } as Record<string, number>,
            purchasesThisSeason: -4,
            spentThisSeason: 12,
        });
        const n = normalizeAcademySnapshotP2(raw);
        assert.equals(1, n.academyHintCandidates!.length, '非字串候選被丟掉');
        assert.equals(2, n.academyHintCounts!.a, '合法次數保留');
        assert.isTrue(n.academyHintCounts!.b === undefined && n.academyHintCounts!.c === undefined, '負數與小數次數丟掉');
        assert.isTrue(n.purchasesThisSeason === undefined, '負數購買次數丟掉');
        assert.equals(12, n.spentThisSeason!, '合法花費保留');
        const old = normalizeAcademySnapshotP2(baseSnapshot());
        assert.isTrue(old.academyHintCounts === undefined && old.purchasesThisSeason === undefined, '舊檔不補新欄位');
    });

    return suite;
}

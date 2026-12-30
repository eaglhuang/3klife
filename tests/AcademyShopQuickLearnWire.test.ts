import { TestSuite, assert } from './TestRunner';
import { academyShopViewModel } from '../assets/scripts/ui/core/AcademyFlowView';
import { dispatchKnowledgeShopTap, type KnowledgeShopBuyPayload } from '../assets/scripts/ui/core/AcademyKnowledgeShopView';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const snap = (extra: Record<string, unknown>): AcademyStateSnapshot => ({
    currentTurn: 5, learnedTactics: [], academyHintCandidates: [], facilityLevel: 0,
    knowledgeLedger: { balance: 500, earned: 500, spent: 0, entries: [] },
    ...extra,
} as unknown as AcademyStateSnapshot);

export function createAcademyShopQuickLearnWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyShopQuickLearnWire');

    suite.test('商店 view model 帶入快照的速學／敏學狀態', () => {
        const q = { points: 3, tier: 'QUICK' as const };
        assert.equals('QUICK', academyShopViewModel(snap({ quickLearn: q }), 'tactic', 0).quickLearn?.tier);
        assert.isTrue(academyShopViewModel(snap({}), 'tactic', 0).quickLearn === undefined, '沒有速學就沒有折扣');
    });

    suite.test('買戰法的回呼帶買完後的帳本與已學戰法，供控制器寫回', () => {
        const vm = academyShopViewModel(snap({}), 'tactic', 0);
        let payload: KnowledgeShopBuyPayload | null = null;
        const row = vm.tactics.findIndex((t) => !(vm.secretIds ?? []).includes(t.id));
        assert.isTrue(row >= 0, '有可買戰法');
        const ok = dispatchKnowledgeShopTap(`shopRowAct${row}`, vm, { onBuy: (p) => { payload = p; }, onUpgrade: () => undefined });
        assert.isTrue(ok, '有處理');
        const p = payload as KnowledgeShopBuyPayload | null;
        assert.isTrue(!!p && !!p.stateAfter, '帶 stateAfter');
        assert.isTrue((p!.stateAfter!.ledger.balance) < 500, '帳本已扣點');
        assert.isTrue(p!.stateAfter!.learnedTactics.includes(p!.tacticId), '已學清單含新戰法');
    });

    return suite;
}

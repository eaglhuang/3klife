// @spec-source → 見 docs/cross-reference-index.md
/** 換法視窗：支援卡戰法 TACA_xx 只有 ui.academy.flow.tactic.* 有名字，不可露代號（總PM 1226） */
import { TestSuite, assert } from './TestRunner';
import { academyFlowBugRig } from './AcademyFlowBugRig';

export function createAcademyTacticReplaceSupportName1226Suite(): TestSuite {
    const suite = new TestSuite('AcademyTacticReplaceSupportName1226');
    suite.test('支援卡戰法在換法視窗顯示名稱，其他戰法照舊', async () => {
        const h = await academyFlowBugRig({ replace: true });
        const ctrl = h.ctrl as unknown as {
            _deps: { tacticName: (id: string) => string | undefined };
            readonly _lookup: (key: string) => string;
            _showTacticReplace(host: unknown, pending: { candidateId: string; currentTactics: string[] }, onResolve: () => void): void;
        };
        ctrl._deps.tacticName = (id) => (id === 'TAC_B' ? '名:TAC_B' : undefined);
        Object.defineProperty(h.ctrl, '_lookup', { value: (key: string) => (key === 'ui.academy.flow.tactic.TACA_01' ? '識人慧眼'
            : key === 'ui.academy.flow.tactic.TACA_02' ? '第二招' : key) });
        ctrl._showTacticReplace(h.replace, { candidateId: 'TACA_01', currentTactics: ['TACA_02', 'TAC_B'] }, () => undefined);
        const texts = h.replace.last!.texts;
        assert.equals('識人慧眼', texts.tacticReplaceNewName);
        assert.equals('第二招', texts.tacticReplaceItemName0);
        assert.equals('名:TAC_B', texts.tacticReplaceItemName1);
    });
    return suite;
}

/**
 * HallMissionActionRouter.test.ts — 任務詳情四鈕按下去的處理與牆面任務卡綁定（PROG-2-9123）
 */
import { assert, TestSuite } from './TestRunner';
import { planHallMissionAction, hallTaskDialogStateOf } from '../assets/scripts/ui/core/HallMissionActionRouter';
import { DETAIL_ACTION_BLOCKED_TEXT } from '../assets/scripts/ui/core/HallDetailActionStates';
import { loadLobbyHub } from '../assets/scripts/core/systems/HallMissionBoardPresenter';
import { readFileSync } from 'fs';
import { join } from 'path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const free = { selectedGeneralId: 'zhang-fei', alreadyAccepted: false };

export function createHallMissionActionRouterSuite(): TestSuite {
    const suite = new TestSuite('HallMissionActionRouter (大廳任務詳情四鈕與牆面任務卡，PROG-2-9123)');

    suite.test('執行：有選武將就派遣；沒選武將就提示', () => {
        assert.equals(JSON.stringify({ kind: 'dispatch', generalId: 'zhang-fei' }), JSON.stringify(planHallMissionAction('execute', free)));
        const none = planHallMissionAction('execute', { ...free, selectedGeneralId: null });
        assert.equals('notice', none.kind);
    });

    suite.test('已接取的任務按執行或委任都只提示，不重複派遣', () => {
        for (const action of ['execute', 'assign'] as const) {
            const plan = planHallMissionAction(action, { ...free, alreadyAccepted: true });
            assert.equals('notice', plan.kind);
        }
    });

    suite.test('委任走 AI 選將；再探與等待有各自的計畫（PROG-2-9128）', () => {
        assert.equals('assign-ai', planHallMissionAction('assign', free).kind);
        assert.equals('recon', planHallMissionAction('re-scout', free).kind);
        assert.equals('wait', planHallMissionAction('wait', free).kind);
    });

    suite.test('任務資料決定按鈕開放項目與迷霧；停用按鈕有原因文字', () => {
        const state = hallTaskDialogStateOf({ Intel_Reveal_Percent: 0, Available_Actions: ['ASSIGN'] });
        assert.equals('assign', state.availableActions.join(','));
        assert.isTrue(state.intelFogVisible);
        assert.isFalse(hallTaskDialogStateOf({ Intel_Reveal_Percent: 100, Available_Actions: ['EXECUTE'] }).intelFogVisible);
        for (const text of Object.values(DETAIL_ACTION_BLOCKED_TEXT)) assert.isTrue(text.length > 0);
    });

    suite.test('lobby-hub 每張任務都能算出詳情視窗 state，且四個動作都有處理結果', () => {
        const loaded = loadLobbyHub(JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/data/lobby-hub.json'), 'utf8')));
        if (!loaded.ok) throw new Error('lobby-hub.json 驗證失敗');
        let checked = 0;
        for (const board of Object.values(loaded.hub.Mission_Boards)) {
            for (const task of board?.Tasks ?? []) {
                const state = hallTaskDialogStateOf(task);
                assert.isTrue(state.intelRevealPercent >= 0 && state.intelRevealPercent <= 100);
                for (const action of ['re-scout', 'execute', 'wait', 'assign'] as const) {
                    assert.isTrue(['dispatch', 'assign-ai', 'recon', 'wait', 'notice'].includes(planHallMissionAction(action, free).kind));
                }
                checked++;
            }
        }
        assert.isTrue(checked > 0);
    });

    return suite;
}

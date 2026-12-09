/**
 * TurnBasedTempoController.test.ts — 回合制戰場的相位執行順序（PROG-2-1429 後續補測）
 *
 * 鎖住：resolveTurnPlan 依 TURN_BASED_RUNTIME_PHASE_ORDER 排序（敵方先部署、後行動），
 * 只回傳有提供執行器的相位，沒有的相位直接略過。
 *
 * Unity 對照：Tempo 控制器決定每回合跑哪些 Phase、按什麼順序跑。
 */
import { assert, TestSuite } from './TestRunner';
import { TURN_BASED_RUNTIME_PHASE_ORDER, type BattleRuntimePhaseName } from '../assets/scripts/battle/runtime/BattleRuntimeContract';
import { createBattlePhaseExecutor } from '../assets/scripts/battle/runtime/phases/BattlePhaseExecutor';
import { TurnBasedTempoController } from '../assets/scripts/battle/runtime/tempo/TurnBasedTempoController';

function executorsFor(names: BattleRuntimePhaseName[]) {
    return names.map((name) => createBattlePhaseExecutor(name, () => ({})));
}

export function createTurnBasedTempoControllerSuite(): TestSuite {
    const suite = new TestSuite('TurnBasedTempoController (回合制相位排序)');

    suite.test('執行器不論傳入順序，一律依 TURN_BASED 相位表排序', () => {
        const controller = new TurnBasedTempoController();
        const plan = controller.resolveTurnPlan(
            executorsFor(['victory-check', 'enemy-deploy', 'player-auto-move', 'special-resolve']),
        );
        assert.equals(
            'player-auto-move,enemy-deploy,special-resolve,victory-check',
            plan.map((executor) => executor.phaseName).join(','),
        );
    });

    suite.test('敵方部署排在敵方行動之前（PROG-2-9397 定案）', () => {
        const controller = new TurnBasedTempoController();
        const plan = controller.resolveTurnPlan(executorsFor(['enemy-auto-move', 'enemy-deploy']));
        assert.equals('enemy-deploy,enemy-auto-move', plan.map((executor) => executor.phaseName).join(','));
    });

    suite.test('沒有提供的相位會被略過，不產生空項', () => {
        const controller = new TurnBasedTempoController();
        const plan = controller.resolveTurnPlan(executorsFor(['combat-resolve']));
        assert.equals(1, plan.length);
        assert.equals('combat-resolve', plan[0].phaseName);
    });

    suite.test('傳入空陣列時回傳空計畫', () => {
        const controller = new TurnBasedTempoController();
        assert.equals(0, controller.resolveTurnPlan([]).length);
    });

    suite.test('相位表涵蓋全部 14 個回合制相位且無重複', () => {
        const unique = new Set(TURN_BASED_RUNTIME_PHASE_ORDER);
        assert.equals(TURN_BASED_RUNTIME_PHASE_ORDER.length, unique.size);
        assert.equals(14, TURN_BASED_RUNTIME_PHASE_ORDER.length);
    });

    return suite;
}

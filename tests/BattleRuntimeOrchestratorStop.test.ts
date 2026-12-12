/**
 * BattleRuntimeOrchestratorStop.test.ts — 回合階段中斷與勝負（doc_spec_0376 §2、§3，PROG-2-12072）
 *
 * 鎖住：
 * 1. 階段回傳 stopProcessing 時，後續階段不再執行、也不做回合收尾。
 * 2. 全殲於 victory-check 回傳勝利時，結果原樣回傳，且不做回合收尾。
 * 3. 全程無中斷時，階段依序跑完並做一次回合收尾。
 * 4. 單一階段丟錯只略過該階段，後面階段與收尾照跑。
 */
import { BattleRuntimeOrchestrator } from '../assets/scripts/battle/orchestrators/BattleRuntimeOrchestrator';
import { TurnBasedTempoController } from '../assets/scripts/battle/runtime/tempo/TurnBasedTempoController';
import { createBattlePhaseExecutor } from '../assets/scripts/battle/runtime/phases/BattlePhaseExecutor';
import type { BattleRuntimeContext } from '../assets/scripts/battle/runtime/BattleRuntimeContext';
import type { BattleRuntimePhaseName, BattleRuntimePhaseOutcome } from '../assets/scripts/battle/runtime/BattleRuntimeContract';
import { TestSuite, assert } from './TestRunner';

function run(outcomes: Partial<Record<BattleRuntimePhaseName, () => BattleRuntimePhaseOutcome>>) {
    const calls: string[] = [];
    let finalized = 0;
    const names = Object.keys(outcomes) as BattleRuntimePhaseName[];
    const executors = names.map((name) => createBattlePhaseExecutor(name, () => {
        calls.push(name);
        return outcomes[name]!();
    }));
    const context = { finalizeTurnCycle: () => { finalized += 1; } } as unknown as BattleRuntimeContext;
    const result = new BattleRuntimeOrchestrator(new TurnBasedTempoController()).executeTurnCycle(context, executors);
    return { result, calls, finalized };
}

export function createBattleRuntimeOrchestratorStopSuite(): TestSuite {
    const suite = new TestSuite('BattleRuntimeOrchestratorStop (階段中斷與勝負)');

    suite.test('stopProcessing 截斷後續階段，且不做回合收尾', () => {
        const { result, calls, finalized } = run({
            'player-auto-move': () => ({}),
            'player-combat-resolve': () => ({ stopProcessing: true }),
            'enemy-deploy': () => ({}),
            'victory-check': () => ({}),
        });
        assert.equals('ongoing', result);
        assert.equals('player-auto-move,player-combat-resolve', calls.join(','));
        assert.equals(0, finalized);
    });

    suite.test('victory-check 回傳勝利：原樣回傳並不做回合收尾', () => {
        const { result, calls, finalized } = run({
            'player-auto-move': () => ({}),
            'victory-check': () => ({ result: 'player-win' }),
        });
        assert.equals('player-win', result);
        assert.equals('player-auto-move,victory-check', calls.join(','));
        assert.equals(0, finalized);
    });

    suite.test('中途階段已分出勝負：後續階段（含 victory-check）不再執行', () => {
        const { result, calls, finalized } = run({
            'player-combat-resolve': () => ({ result: 'player-win' }),
            'enemy-deploy': () => ({}),
            'victory-check': () => ({}),
        });
        assert.equals('player-win', result);
        assert.equals('player-combat-resolve', calls.join(','));
        assert.equals(0, finalized);
    });

    suite.test('全程無中斷：依序跑完並收尾一次', () => {
        const { result, calls, finalized } = run({
            'victory-check': () => ({}),
            'enemy-deploy': () => ({}),
            'player-auto-move': () => ({}),
        });
        assert.equals('ongoing', result);
        assert.equals('player-auto-move,enemy-deploy,victory-check', calls.join(','));
        assert.equals(1, finalized);
    });

    suite.test('單一階段丟錯只略過該階段，後面階段與收尾照跑', () => {
        const { result, calls, finalized } = run({
            'player-auto-move': () => { throw new Error('boom'); },
            'victory-check': () => ({}),
        });
        assert.equals('ongoing', result);
        assert.equals('player-auto-move,victory-check', calls.join(','));
        assert.equals(1, finalized);
    });

    return suite;
}

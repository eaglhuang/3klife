/**
 * TimeUpTieWinnerWiring.test.ts ── 時限平手的勝方設定，從 BattleController 接到結算（resolveBattleVictory）
 *
 * 既有 TimeUpJudgement.test.ts 已涵蓋純函式平手判 tieWinner 與預設敵方勝、retreated 旗標。
 * 本檔補的是：關卡設定的 tieWinner 會經 configureEncounterTurnLimit 傳到結算，
 * 平手判我方勝時不應標為撤退、且 timeUpVerdict 會寫入結算 payload。
 */
import { EVENT_NAMES, Faction, Weather } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { resolveBattleVictory } from '../assets/scripts/battle/runtime/BattleVictoryResolver';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { parseTimeUpJudgementConfig, type TimeUpJudgementConfig } from '../assets/scripts/core/systems/TimeUpJudgement';
import type { BattleEndedPayload } from '../assets/scripts/battle/runtime/BattleVictoryResolver';
import { TestSuite, assert } from './TestRunner';

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({ id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 100, str: 80, int: 80, lea: 80 });
}

/** 15 回合用盡、by-damage 規則；tieWinner 以關卡設定的方式注入（與 loadTimeUpJudgement 的結果同形） */
function timeUpBattle(tieWinner: 'player-win' | 'enemy-win'): BattleController {
    services().initialize();
    const ctrl = new BattleController();
    ctrl.initBattle(general('tie-p', Faction.Player), general('tie-e', Faction.Enemy), undefined, Weather.Clear);
    (ctrl as unknown as { timeUpJudgement: TimeUpJudgementConfig }).timeUpJudgement = parseTimeUpJudgementConfig({ tieWinner });
    ctrl.configureEncounterTurnLimit(15, 'by-damage');
    return ctrl;
}

function endAtTurn16(ctrl: BattleController): { result: string; payload: BattleEndedPayload | null } {
    let payload: BattleEndedPayload | null = null;
    const off = services().event.on(EVENT_NAMES.BattleEnded, (data?: BattleEndedPayload) => { if (data) payload = data; }) as () => void;
    (services().battle as unknown as { turn: number }).turn = 16;
    const result = resolveBattleVictory(ctrl.state);
    off();
    return { result, payload };
}

export function createTimeUpTieWinnerWiringSuite(): TestSuite {
    const suite = new TestSuite('TimeUpTieWinnerWiring (時限平手勝方設定接到結算)');

    suite.test('平手且關卡 tieWinner 為 player-win：結算判我方勝，不標撤退，寫入 timeUpVerdict', () => {
        const ctrl = timeUpBattle('player-win');
        const { result, payload } = endAtTurn16(ctrl);
        assert.equals('player-win', result);
        assert.equals('time-up', payload?.cause);
        assert.equals(true, payload?.timeUp === true);
        assert.equals(undefined, payload?.retreated, '我方平手勝不是撤退');
        assert.equals('player-win', payload?.timeUpVerdict?.winner);
        assert.equals(payload?.timeUpVerdict?.playerScore, payload?.timeUpVerdict?.enemyScore, '雙方皆未受損應為平手分');
    });

    suite.test('平手且 tieWinner 為 enemy-win：結算判敵方勝並標撤退（對照組）', () => {
        const ctrl = timeUpBattle('enemy-win');
        const { result, payload } = endAtTurn16(ctrl);
        assert.equals('enemy-win', result);
        assert.equals(true, payload?.retreated === true);
        assert.equals('enemy-win', payload?.timeUpVerdict?.winner);
    });

    return suite;
}

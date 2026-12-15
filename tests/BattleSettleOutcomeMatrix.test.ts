// @spec-source → 戰場勝負結算（BattleVictoryResolver，PROG-2-0202）；平手判定與結束事件負載（PROG-2-9414）
/**
 * BattleSettleOutcomeMatrix — 勝負結算的補充矩陣（PROG-2-12055）
 *
 * BattleVictory.test.ts 已覆蓋勝／敗／回合用盡與獎勵草稿；這裡補平手路徑的結束事件負載：
 * 平手只發一次 BattleEnded、負載為 draw，且不帶撤退／回合用盡旗標。
 * 兩種來源都測：雙方主將同時倒下、雙方城寨同時歸零（主將仍活）。
 */
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { resolveBattleVictory, type BattleEndedPayload } from '../assets/scripts/battle/runtime/BattleVictoryResolver';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { EVENT_NAMES, Faction, Weather } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({ id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 100, str: 80, int: 80, lea: 80 });
}

function freshBattle(): BattleController {
    services().initialize();
    const ctrl = new BattleController();
    ctrl.initBattle(general('p-draw', Faction.Player), general('e-draw', Faction.Enemy), undefined, Weather.Clear);
    return ctrl;
}

/** 收集本局所有 BattleEnded 負載，回傳結算結果與負載清單 */
function collectEnd(ctrl: BattleController): { first: string; payloads: BattleEndedPayload[] } {
    const payloads: BattleEndedPayload[] = [];
    const off = services().event.on(EVENT_NAMES.BattleEnded, (data?: BattleEndedPayload) => { if (data) payloads.push(data); });
    const first = resolveBattleVictory(ctrl.state);
    off();
    return { first, payloads };
}

export function createBattleSettleOutcomeMatrixSuite(): TestSuite {
    const suite = new TestSuite('BattleSettleOutcomeMatrix (平手結束事件負載 PROG-2-12055)');

    suite.test('平手（雙方主將同時倒下）：BattleEnded 只發一次，負載為 draw 且不帶撤退／回合用盡旗標', () => {
        const ctrl = freshBattle();
        ctrl.state.playerGeneral!.currentHp = 0;
        ctrl.state.enemyGeneral!.currentHp = 0;
        const { first, payloads } = collectEnd(ctrl);
        assert.equals('draw', first);
        // 同一局再判一次：結果不變，且不再重發事件
        assert.equals('draw', resolveBattleVictory(ctrl.state));
        assert.equals(1, payloads.length);
        assert.equals('draw', payloads[0].result);
        assert.equals(undefined, payloads[0].retreated);
        assert.equals(undefined, payloads[0].timeUp);
    });

    suite.test('平手（雙方城寨同時歸零、主將仍活）：判 draw，負載不帶撤退／回合用盡旗標', () => {
        const ctrl = freshBattle();
        ctrl.state.playerFortressHp = 0;
        ctrl.state.enemyFortressHp = 0;
        const { first, payloads } = collectEnd(ctrl);
        assert.equals('draw', first);
        assert.equals(1, payloads.length);
        assert.equals('draw', payloads[0].result);
        assert.equals(undefined, payloads[0].retreated);
        assert.equals(undefined, payloads[0].timeUp);
    });

    return suite;
}

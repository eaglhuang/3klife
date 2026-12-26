// @spec-source → 回合逾時保底：回呼裡重排同一個函式會被引擎丟掉
import { TroopType } from '../assets/scripts/shared/CommonEnums';
import { TestSuite, assert } from './TestRunner';
import { EngineLikeClock } from './helpers/engineLikeClock';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
const { TurnFlowManager } = require('../assets/scripts/battle/views/TurnFlowManager');

function setup() {
    services().initialize();
    const ctrl = new BattleController();
    const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 1000, str: 80, int: 80, lea: 80 });
    ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
    ctrl.deployTroop(TroopType.Infantry, 1);
    const clock = new EngineLikeClock();
    const ctx: any = { ctrl, isAdvancingTurn: false, isDuelPanelActive: false, isUltCutinActive: false, isDrainingCombatVisual: false };
    const bridge = { refreshBattleViews() {}, hideEnemyThinkingPanel() {}, showEnemyThinkingPanel() {}, playTurnBanner() {} };
    const flow = new TurnFlowManager(ctx, clock.scene as any, bridge as any);
    return { ctrl, ctx, clock, flow, turn: () => services().battle.getSnapshot().turn };
}

export function createTurnSafetyRescheduleSuite(): TestSuite {
    const suite = new TestSuite('TurnSafetyReschedule (回合逾時保底)');

    for (const flag of ['isUltCutinActive', 'isDuelPanelActive'] as const) {
        suite.test(`${flag} 一直不放掉：超過演出上限後強制解鎖，敵方回合補結算`, () => {
            const { ctrl, ctx, clock, flow, turn } = setup();
            const before = turn();
            flow.onEndTurn();
            ctx[flag] = true;
            clock.advance(120);
            assert.isFalse(ctx.isAdvancingTurn, '保底應解鎖');
            assert.isFalse(ctx[flag], '卡住的旗標應放掉');
            assert.isTrue(ctrl.canAdvanceBattleTurn());
            assert.equals(before + 1, turn());
        });
    }

    return suite;
}

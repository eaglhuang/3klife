/** 首敗援兵改判勝利時，我方主將的被擒與單挑陣亡不可寫回（doc_spec_1544 §1：主將只是撤下休整）。 */
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { settleBattle } from '../assets/scripts/core/systems/BattleRoster';
const { BattleUIBridge, createBattleSceneContext } = require('../assets/scripts/battle/views/BattleUIBridge');

function settle(relieved: boolean): any {
    services().initialize();
    const ctrl = new BattleController();
    const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 1000, str: 80, int: 80, lea: 80 });
    ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
    const ctx = createBattleSceneContext(); ctx.ctrl = ctrl; ctx.pg = ctrl.state.playerGeneral; ctx.eg = ctrl.state.enemyGeneral;
    const bridge = new BattleUIBridge(ctx, {});
    bridge['generalCaptures'] = [
        { capturedFaction: Faction.Player, capturedGeneralId: 'p', captorGeneralId: 'e', cause: 'troop' },
        { capturedFaction: Faction.Enemy, capturedGeneralId: 'e', captorGeneralId: 'p', cause: 'troop' },
    ];
    bridge['duelOutcomes'] = [{ winner: Faction.Enemy, loser: Faction.Player, killed: true }];
    const session: any = services().session;
    const real = session.recordBattle;
    let options: any = null;
    session.recordBattle = (_ids: unknown, _result: unknown, opt: unknown) => { options = opt; return new Promise(() => undefined); };
    try { bridge['_settleRosterBattle']('player-win', undefined, relieved); }
    finally { session.recordBattle = real; }
    return options;
}

export function createFirstDefeatReliefCaptureSuite(): TestSuite {
    const suite = new TestSuite('FirstDefeatReliefCapture 援兵改判不丟主將');

    suite.test('改判勝利：我方被擒與單挑陣亡拿掉，敵方照記', () => {
        const options = settle(true);
        assert.equals('e', options.generalCaptures.map((c: any) => c.capturedGeneralId).join(','));
        assert.equals(false, options.duelOutcomes[0].killed);
    });

    suite.test('一般結算照舊帶全部紀錄', () => {
        const options = settle(false);
        assert.equals(2, options.generalCaptures.length);
        assert.equals(true, options.duelOutcomes[0].killed);
    });

    suite.test('戰績只有單挑數時，結算後功勳與和局仍是數字', () => {
        const roster: any = [{ id: 'p', name: 'p', battleRecord: { wins: 0, losses: 0, duelsWon: 1 } }];
        const record = settleBattle(roster, { deployedIds: ['p'], result: 'player-win' } as any).entries[0].record;
        assert.equals(true, Number.isFinite(record.merit) && record.merit > 0);
        assert.equals(0, record.draws);
        assert.equals(1, (record as any).duelsWon);
    });

    return suite;
}

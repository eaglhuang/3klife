import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { Faction } from '../assets/scripts/core/config/Constants';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

const general = (id: string, faction: Faction): GeneralUnit =>
    new GeneralUnit({ id, name: id, faction, hp: 3000, maxSp: 100, str: 70, lea: 70, int: 70 } as any);

export function createDelegatePeakResetSuite(): TestSuite {
    const suite = new TestSuite('DelegatePeakReset');
    suite.test('再開一場時，代打記的小兵血量高點歸零', () => {
        services().initialize();
        const ctrl = new BattleController() as any;
        ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
        ctrl.delegateTroopPeak = { [Faction.Player]: 5000, [Faction.Enemy]: 4000 };
        ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
        assert.equals('0,0', [ctrl.sampleTroopHp(Faction.Player).peak, ctrl.sampleTroopHp(Faction.Enemy).peak].join());
    });
    return suite;
}

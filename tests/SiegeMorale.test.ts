import { TestSuite, assert } from './TestRunner';
import { SIEGE_MORALE_FLAGS, siegeMoralePenalty } from '../assets/scripts/battle/shared/SiegeMorale';
import { advanceMorale, applyMoraleFloor, castMorale, clearMorale } from '../assets/scripts/battle/shared/Morale';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

const general = (id: string, faction: Faction): GeneralUnit =>
    new GeneralUnit({ id, name: id, faction, hp: 3000, maxSp: 100, str: 70, lea: 70, int: 70 } as any);

/** 開一場、雙方各上一隊，回傳 [我方, 敵方] */
function pair(turns: number | undefined, defender: Faction, enabled: boolean): any[] {
    const before = SIEGE_MORALE_FLAGS.enabled;
    SIEGE_MORALE_FLAGS.enabled = enabled;
    try {
        services().initialize();
        const ctrl = new BattleController() as any;
        ctrl.configureSiegeDefender(defender);
        ctrl.configureSiegeMorale(turns);
        ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
        return [ctrl.unitSpawner.spawnUnit(TroopType.Infantry, Faction.Player, 0, 0), ctrl.unitSpawner.spawnUnit(TroopType.Infantry, Faction.Enemy, 0, 7)];
    } finally {
        SIEGE_MORALE_FLAGS.enabled = before;
    }
}
const shown = (units: any[]): string => units.map((u) => [u.morale, u.getEffectiveAttack()].join(':')).join();

export function createSiegeMoraleSuite(): TestSuite {
    const suite = new TestSuite('SiegeMorale');

    suite.test('公式：每回合 8、最多 30；旗標預設關', () => {
        assert.isFalse(SIEGE_MORALE_FLAGS.enabled);
        assert.equals('0,0,8,16,24,30,30', [undefined, 0, 1, 2, 3, 4, 9].map((t) => siegeMoralePenalty(t, true)).join());
        assert.equals(0, siegeMoralePenalty(3));
    });

    suite.test('不給值或旗標關：結果與原本相同', () => {
        const base = shown(pair(undefined, Faction.Enemy, false));
        assert.equals(base, shown(pair(undefined, Faction.Enemy, true)));
        assert.equals(base, shown(pair(0, Faction.Enemy, true)));
        assert.equals(base, shown(pair(3, Faction.Enemy, false)));
    });

    suite.test('只扣守方，敵我同一套；傷害照士氣打折', () => {
        const [p, e] = pair(3, Faction.Enemy, true);
        assert.equals('0,-24', [p.morale, e.morale].join());
        const [p2, e2] = pair(9, Faction.Player, true);
        assert.equals('-30,0', [p2.morale, e2.morale].join());
        assert.isTrue(Math.abs(p2.getEffectiveAttack() / e2.getEffectiveAttack() - 0.7) < 0.02);
    });

    suite.test('和智武下限相加；鼓舞加回去、到期回到圍城值；清除增益不會把圍城值洗掉', () => {
        const [, e] = pair(3, Faction.Enemy, true);
        applyMoraleFloor(e, 20);
        assert.equals(-4, e.morale);
        castMorale(e, 50);
        assert.equals(26, e.morale);
        for (let i = 0; i < 3; i += 1) advanceMorale(e);
        assert.equals(-4, e.morale);
        clearMorale(e);
        assert.equals(-24, e.morale);
    });

    return suite;
}

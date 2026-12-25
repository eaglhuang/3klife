/**
 * NonCombatKillCleanup.test.ts — 不是普通互打造成的陣亡（全體每回合扣血、槍兵攔截）也要離場、讓出格子、主將判陣亡
 */
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { EVENT_NAMES, Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import type { TroopUnit } from '../assets/scripts/core/models/TroopUnit';

interface Inner {
    unitSpawner: { spawnUnit(t: TroopType, f: Faction, l: number, d: number): TroopUnit };
    combatResolver: { resolvePikeIntercept(p: TroopUnit, c: TroopUnit, a: boolean, s: unknown): void };
    executeRuntimePhase(name: string): unknown;
    playerGeneralUnitId: string | null;
    enemyGeneralUnitId: string | null;
}

function setup(): { ctrl: BattleController; inner: Inner } {
    services().initialize();
    const ctrl = new BattleController();
    const general = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 0, str: 60, int: 60, lea: 60, luk: 0, skillId: 'none' } as never);
    ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
    return { ctrl, inner: ctrl as never as Inner };
}

const dot = (ctrl: BattleController, faction: Faction): void => ctrl.state.setMassDebuff(faction, {
    turnsLeft: 3, accuracyPenalty: 0, critPenalty: 0, attackMultiplier: 1, damageTakenMultiplier: 1, dotPct: 0.12,
} as never);

/** 只收某部隊的陣亡通知 */
function diedCount(id: string, run: () => void): number {
    let n = 0;
    const off = services().event.on(EVENT_NAMES.UnitDied, (e: { unitId: string }) => { if (e.unitId === id) n += 1; });
    try { run(); } finally { (off as unknown as () => void)(); }
    return n;
}

export function createNonCombatKillCleanupSuite(): TestSuite {
    const suite = new TestSuite('NonCombatKillCleanup (非互打陣亡的收尾)');

    suite.test('全體每回合扣血扣到 0：部隊離場、讓出格子、陣亡只通知一次；沒倒的留著（雙方相同）', () => {
        for (const [faction, phase] of [[Faction.Enemy, 'enemy-tile-effect'], [Faction.Player, 'player-tile-effect']] as const) {
            const { ctrl, inner } = setup();
            const weak = inner.unitSpawner.spawnUnit(TroopType.Infantry, faction, 1, 3);
            const strong = inner.unitSpawner.spawnUnit(TroopType.Infantry, faction, 2, 3);
            weak.currentHp = 1;
            dot(ctrl, faction);
            const died = diedCount(weak.id, () => { inner.executeRuntimePhase(phase); inner.executeRuntimePhase(phase); });
            assert.equals(1, died);
            assert.isFalse(ctrl.state.units.has(weak.id));
            assert.isTrue(!ctrl.state.getCell(1, 3)?.occupantId);
            assert.isTrue(ctrl.state.units.has(strong.id) && !strong.isDead());
        }
    });

    suite.test('全體每回合扣血扣死出陣的主將：判主將陣亡', () => {
        for (const [faction, phase, key] of [[Faction.Enemy, 'enemy-tile-effect', 'enemyGeneralUnitId'], [Faction.Player, 'player-tile-effect', 'playerGeneralUnitId']] as const) {
            const { ctrl, inner } = setup();
            const lord = inner.unitSpawner.spawnUnit(TroopType.Infantry, faction, 1, 3);
            inner[key] = lord.id;
            lord.currentHp = 1;
            dot(ctrl, faction);
            inner.executeRuntimePhase(phase);
            assert.equals(0, ctrl.state.getGeneral(faction)?.currentHp);
            assert.equals(null, inner[key]);
        }
    });

    suite.test('槍兵攔截打倒騎兵：騎兵離場並讓出格子', () => {
        const { ctrl, inner } = setup();
        const cavalry = inner.unitSpawner.spawnUnit(TroopType.Cavalry, Faction.Player, 1, 1);
        const pike = inner.unitSpawner.spawnUnit(TroopType.Pikeman, Faction.Enemy, 2, 2);
        cavalry.currentHp = 1;
        services().session.setRandomSource(() => 0.5);
        const died = diedCount(cavalry.id, () => inner.combatResolver.resolvePikeIntercept(pike, cavalry, true, services()));
        assert.equals(1, died);
        assert.isFalse(ctrl.state.units.has(cavalry.id));
        assert.isTrue(!ctrl.state.getCell(1, 1)?.occupantId);
    });

    return suite;
}

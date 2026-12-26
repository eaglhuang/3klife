/**
 * PikeIntercept.test.ts — 槍兵攔截（使用者 2026-12-26 裁決）：騎兵走進敵方槍兵 2 格內就停下，每回合挨一次普通攻擊，雙方相同
 */
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { executeBattleAutoMovePhase } from '../assets/scripts/battle/runtime/phases/BattleAutoMovePhase';
import { EVENT_NAMES, Faction, StatusEffect, TroopType } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import type { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { TROOP_COUNTER_TUNING } from '../assets/scripts/battle/shared/TroopCounterTactics';
import { judgeTallies } from '../assets/scripts/core/systems/TallyMatchup';

type Hit = { pike: string; cavalry: string; arrived: boolean };

function setup(): { ctrl: BattleController; spawn(f: Faction, t: TroopType, lane: number, depth: number): TroopUnit; move(f: Faction): Hit[] } {
    services().initialize();
    const ctrl = new BattleController();
    const general = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 0, str: 60, int: 60, lea: 60, luk: 0, skillId: 'none' } as never);
    ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
    const c = ctrl as never as { unitSpawner: { spawnUnit(t: TroopType, f: Faction, l: number, d: number): TroopUnit }; turnManager: never; combatResolver: { getFactionUnits(f: Faction): TroopUnit[]; isCellMovementBlocked(l: number, d: number): boolean; isGeneralUnit(id: string): boolean } };
    return {
        ctrl,
        spawn: (f, t, l, d) => c.unitSpawner.spawnUnit(t, f, l, d),
        move: (f) => {
            const hits: Hit[] = [];
            executeBattleAutoMovePhase({
                state: ctrl.state, actingFaction: f, turnManager: c.turnManager, consumeTileBuff: () => undefined,
                getFactionUnits: (x) => c.combatResolver.getFactionUnits(x),
                isCellMovementBlocked: (l, d) => c.combatResolver.isCellMovementBlocked(l, d),
                isGeneralUnit: (id) => c.combatResolver.isGeneralUnit(id),
                resolvePikeIntercept: (pike, cavalry, arrived) => { hits.push({ pike: pike.id, cavalry: cavalry.id, arrived }); },
            });
            return hits;
        },
    };
}

export function createPikeInterceptSuite(): TestSuite {
    const suite = new TestSuite('PikeIntercept (槍兵攔截)');
    const tuning = TROOP_COUNTER_TUNING as { pikeInterceptRange: number };
    /** 規則目前關閉（距離 0）；以下幾案暫時打開，確認之後要再開時功能還在 */
    const withIntercept = (run: () => void) => (): void => {
        const before = tuning.pikeInterceptRange;
        tuning.pikeInterceptRange = 2;
        try { run(); } finally { tuning.pikeInterceptRange = before; }
    };

    suite.test('目前關閉：騎兵走過槍兵旁邊不會停、不挨打，編制頁也不寫攔截', () => {
        const { spawn, move } = setup();
        const cavalry = spawn(Faction.Player, TroopType.Cavalry, 1, 1);
        spawn(Faction.Enemy, TroopType.Pikeman, 2, 3);
        assert.equals(0, move(Faction.Player).length);
        assert.equals(3, cavalry.depth);
        const [match] = judgeTallies([{ cardId: 'a', unitType: 'pikeman' } as never], { enemyTroops: ['cavalry'] } as never, 1);
        assert.isFalse(match.reasons.some((r) => r.key === 'sortie.match.intercept'));
    });

    suite.test('騎兵走進槍兵 2 格內就停下並挨一擊；雙方規則相同', withIntercept(() => {
        for (const [mover, foe, from, dir] of [[Faction.Player, Faction.Enemy, 1, 1], [Faction.Enemy, Faction.Player, 6, -1]] as const) {
            const { spawn, move } = setup();
            const cavalry = spawn(mover, TroopType.Cavalry, 1, from);
            spawn(foe, TroopType.Pikeman, 2, from + dir * 2);
            const hits = move(mover);
            assert.equals(from + dir, cavalry.depth, '隔一路、差一格＝2 格，走 1 格就被攔');
            assert.equals(1, hits.length);
            assert.isTrue(hits[0].arrived);
        }
    }));

    suite.test('被攔住的騎兵每回合仍挨打、只推進 1 格，演出不重複', withIntercept(() => {
        const { spawn, move } = setup();
        const cavalry = spawn(Faction.Player, TroopType.Cavalry, 1, 1);
        spawn(Faction.Enemy, TroopType.Pikeman, 2, 3);
        move(Faction.Player);
        const hits = move(Faction.Player);
        assert.equals(3, cavalry.depth);
        assert.equals(1, hits.length);
        assert.isFalse(hits[0].arrived);
    }));

    suite.test('太遠、暈眩的槍兵、別的兵種都攔不住；步兵不受影響', withIntercept(() => {
        const steps = (foeType: TroopType, lane: number, own = TroopType.Cavalry, stun = false): number => {
            const { spawn, move } = setup();
            const u = spawn(Faction.Player, own, 1, 1);
            const p = spawn(Faction.Enemy, foeType, lane, 3);
            if (stun) services().buff.applyBuff(p.id, StatusEffect.Stun, 2);
            const hits = move(Faction.Player);
            assert.equals(0, hits.length);
            return u.depth - 1;
        };
        assert.equals(2, steps(TroopType.Pikeman, 4));
        assert.equals(2, steps(TroopType.Pikeman, 2, TroopType.Cavalry, true));
        assert.equals(2, steps(TroopType.Shield, 2));
        assert.isTrue(steps(TroopType.Pikeman, 2, TroopType.Infantry) > 0);
    }));

    suite.test('正式流程：攔截造成傷害，並發出演出與戰報事件', withIntercept(() => {
        const { ctrl, spawn } = setup();
        const cavalry = spawn(Faction.Player, TroopType.Cavalry, 1, 1);
        const pike = spawn(Faction.Enemy, TroopType.Pikeman, 2, 2);
        services().session.setRandomSource(() => 0.5);
        const lines: string[] = []; const marks: string[] = [];
        const offs = [
            services().event.on(EVENT_NAMES.TroopCounterLine, (l: string) => { lines.push(l); }),
            services().event.on(EVENT_NAMES.TroopCounterTriggered, (e: { mechanic: string }) => { marks.push(e.mechanic); }),
        ];
        const hp = cavalry.currentHp;
        (ctrl as never as { combatResolver: { resolvePikeIntercept(p: TroopUnit, c: TroopUnit, a: boolean, s: unknown): void } }).combatResolver.resolvePikeIntercept(pike, cavalry, true, services());
        offs.forEach((off) => (off as unknown as () => void)());
        assert.isTrue(cavalry.currentHp < hp);
        assert.isTrue(marks.includes('PIKE_INTERCEPT') && lines.some((l) => l.startsWith('【攔截】')));
    }));

    suite.test('編制頁：敵方有騎兵時，槍兵卡的理由寫「槍兵能攔住騎兵」', withIntercept(() => {
        const [match] = judgeTallies([{ cardId: 'a', unitType: 'pikeman' } as never], { enemyTroops: ['cavalry'] } as never, 1);
        assert.isTrue(match.reasons.some((r) => r.good && r.key === 'sortie.match.intercept' && r.zh === '槍兵能攔住騎兵'));
    }));

    return suite;
}

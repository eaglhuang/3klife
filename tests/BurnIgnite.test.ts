/**
 * BurnIgnite.test.ts ── 點燃施加燃燒（BurnIgnite.igniteUnit）的 headless 測試
 *
 * 覆蓋：首次點燃建立燃燒層數、既有持續傷害只延長不疊層、層數上限 3、已死亡單位不點燃。
 */
import { EVENT_NAMES, Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { igniteUnit } from '../assets/scripts/battle/runtime/BurnIgnite';
import { BURN_CONFIG, BURN_STATUS_ID } from '../assets/scripts/battle/shared/BurnStatus';
import type { BattleState } from '../assets/scripts/battle/models/BattleState';
import { TestSuite, assert } from './TestRunner';

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({ id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 100, str: 80, int: 80, lea: 80 });
}

function freshState(): BattleState {
    services().initialize();
    const ctrl = new BattleController();
    ctrl.initBattle(general('burn-p', Faction.Player), general('burn-e', Faction.Enemy));
    return ctrl.state;
}

function enemyTroop(state: BattleState, id: string): TroopUnit {
    const unit = new TroopUnit(id, TroopType.Infantry, Faction.Enemy, { hp: 1000, attack: 10, defense: 10, moveRange: 0, attackRange: 1 });
    unit.moveTo(2, 3);
    state.addUnit(unit);
    return unit;
}

export function createBurnIgniteSuite(): TestSuite {
    const suite = new TestSuite('BurnIgnite (點燃施加燃燒 BurnIgnite.igniteUnit)');

    suite.test('首次點燃：建立 1 層燃燒、持續回合為設定值，並發出 BuffApplied', () => {
        const state = freshState();
        const unit = enemyTroop(state, 'ignite-first');
        const events: Array<{ unitId: string; effect: string; turns: number; stacks?: number }> = [];
        const off = services().event.on(EVENT_NAMES.BuffApplied, (d?: { unitId: string; effect: string; turns: number; stacks?: number }) => { if (d) events.push(d); }) as () => void;
        igniteUnit(state, unit);
        off();

        const burn = state.unitBurns.get(unit.id);
        assert.isTrue(burn !== undefined, '應寫入燃燒表');
        assert.equals(1, burn!.stacks);
        assert.equals(BURN_CONFIG.burn.durationTurns, burn!.remainingTurns);
        assert.equals(1, events.length);
        assert.equals(BURN_STATUS_ID, events[0].effect);
        assert.equals(unit.id, events[0].unitId);
    });

    suite.test('已有持續傷害 DOT 時再點燃：只刷新回合數，不另建燃燒層', () => {
        const state = freshState();
        const unit = enemyTroop(state, 'ignite-refresh');
        state.unitDots.set(unit.id, { unitId: unit.id, ratio: 0.04, remainingTurns: 1, kind: 'burn' });
        igniteUnit(state, unit);

        assert.equals(BURN_CONFIG.burn.durationTurns, state.unitDots.get(unit.id)!.remainingTurns, 'DOT 回合應延長到設定值');
        assert.isFalse(state.unitBurns.has(unit.id), '刷新路徑不應寫入燃燒表');
    });

    suite.test('重複點燃會疊層，但層數上限為 BURN_CONFIG.burn.stackCap', () => {
        const state = freshState();
        const unit = enemyTroop(state, 'ignite-cap');
        const cap = BURN_CONFIG.burn.stackCap;
        igniteUnit(state, unit);
        igniteUnit(state, unit);
        assert.equals(2, state.unitBurns.get(unit.id)!.stacks, '第二次點燃應為 2 層');
        for (let i = 0; i < cap + 2; i++) igniteUnit(state, unit);
        assert.equals(cap, state.unitBurns.get(unit.id)!.stacks, '層數不可超過上限');
    });

    suite.test('已死亡單位不點燃：不寫入燃燒表、不發事件', () => {
        const state = freshState();
        const unit = enemyTroop(state, 'ignite-dead');
        unit.currentHp = 0;
        let emitted = 0;
        const off = services().event.on(EVENT_NAMES.BuffApplied, () => { emitted += 1; }) as () => void;
        igniteUnit(state, unit);
        off();
        assert.isFalse(state.unitBurns.has(unit.id));
        assert.equals(0, emitted);
    });

    return suite;
}

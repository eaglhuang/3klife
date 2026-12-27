/**
 * FloodAdvanceDeadUnit.test.ts — 水攻回合末推水：同一輪被連鎖分攤打死的敵兵不得再被推進
 *
 * 重現：enemy-auto-move 前的水流推進照快照逐一處理敵兵。快照建立後，前面一隻兵的
 * 「撞到場邊」傷害會經 lian-huan-chain 連鎖分攤把後面那隻兵打死（已從 state.units 移除），
 * 但快照裡還留著它；輪到它時仍把 id 寫進下一格，格子就留下一個不存在的單位，之後
 * BattleAutoMovePhase 取 units.get(occupantId) 得到 undefined 拋例外。
 */
import { TestSuite, assert } from './TestRunner';
import { BattleState } from '../assets/scripts/battle/models/BattleState';
import { BattleTactic, Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { resolveBattleTacticBehavior } from '../assets/scripts/battle/shared/BattleTacticBehavior';

function troop(id: string, lane: number, depth: number, hp: number) {
    const u = {
        id,
        name: id,
        type: TroopType.Infantry,
        faction: Faction.Enemy,
        lane,
        depth,
        currentHp: hp,
        maxHp: 100,
        summonedBy: null,
        isDead() { return this.currentHp <= 0; },
        moveTo(l: number, d: number) { this.lane = l; this.depth = d; },
    };
    return u;
}

function floodState(): BattleState {
    services().initialize();
    const state = new BattleState();
    state.battleTactic = BattleTactic.FloodAttack;
    for (const [lane, depth] of [[1, 6], [2, 6], [3, 6]]) {
        state.setTileEffect({ id: `flood-${lane}-${depth}`, lane, depth, state: 'river-current', notes: 'scene-gambit:flood-attack' } as never);
    }
    return state;
}

/** 連鎖分攤：pike 受傷時把 linked 打死（與 BattleCombatResolver.applyUnitDamage 的 linked-share 同路徑，只保留移除＋死亡） */
function advance(state: BattleState, pike: ReturnType<typeof troop>, linked: ReturnType<typeof troop>): void {
    const ctx = {
        turnManager: { markUnitMoved() {}, canUseGeneralSwap: () => false, markGeneralSwapUsed() {} },
        applyUnitDamage(unit: ReturnType<typeof troop>, damage: number) {
            unit.currentHp = Math.max(0, unit.currentHp - damage);
            if (unit === pike && linked.currentHp > 0) {
                linked.currentHp = 0;
                state.removeUnit(linked.id);
            }
            if (unit.currentHp <= 0) state.removeUnit(unit.id);
        },
        onGeneralUnitKilled() {},
        onUnitKilled(unit: ReturnType<typeof troop>) { state.removeUnit(unit.id); },
    };
    resolveBattleTacticBehavior(BattleTactic.FloodAttack).advanceTurn(state, ctx as never);
}

function ghostCells(state: BattleState): string[] {
    const out: string[] = [];
    for (const cell of state.cells) {
        if (cell.occupantId && !state.units.has(cell.occupantId)) out.push(`L${cell.lane}D${cell.depth}:${cell.occupantId}`);
    }
    return out;
}

export function createFloodAdvanceDeadUnitSuite(): TestSuite {
    const suite = new TestSuite('FloodAdvanceDeadUnit (水攻推水不推已死敵兵)');

    suite.test('同輪被連鎖分攤打死的敵兵不會被推進、格子不留殘影', () => {
        const state = floodState();
        // 快照順序：先 lane 1 的 pike（撞場邊 lane 0），再 lane 2 的 infantry（被 pike 的分攤打死）
        const pike = troop('enemy-pikeman-2', 1, 6, 122);
        const inf = troop('enemy-infantry-1', 2, 6, 40);
        state.addUnit(pike as never);
        state.addUnit(inf as never);
        state.setDamageLink({ primaryUnitUid: pike.id, linkedUnitUids: [inf.id], shareRatio: 0.5, battleSkillId: 'lian-huan-chain' });

        advance(state, pike, inf);

        assert.isTrue(!state.units.has(inf.id), 'dead infantry must stay removed');
        assert.equals(0, ghostCells(state).length, `ghost cells: ${ghostCells(state).join(',')}`);
        assert.equals(null, state.getCell(1, 6)!.occupantId);
        assert.equals(null, state.getCell(2, 6)!.occupantId);
    });

    suite.test('沒有死人時照常推進（回歸：一般敵兵仍往前一格）', () => {
        const state = floodState();
        const a = troop('enemy-infantry-a', 2, 6, 40);
        state.addUnit(a as never);
        advance(state, a as never, troop('unused', 0, 0, 1));
        assert.equals(1, a.lane);
        assert.equals(6, a.depth);
        assert.equals(a.id, state.getCell(1, 6)!.occupantId);
        assert.equals(0, ghostCells(state).length);
    });

    return suite;
}

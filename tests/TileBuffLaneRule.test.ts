/**
 * TileBuffLaneRule — 路上 buff（地塊 buff）只在踩上該格時作用，且只作用於該路該格的單位。
 *
 * 規格依據：戰場召喚招式召喚物數量存活與五路站位規格書 §0 硬約束（五路對撞核心規則不動）；
 *           路上 buff 生成／消耗實作見 BattleTileBuffLifecycleManager（PROG-2-10770）。
 * 既有覆蓋：TileBuffVfx／TileBuffBadge／TileBuffLegend／TileBuffStepFx 只鎖表現層；本檔補「數值作用」的行為鎖定。
 */
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { BattleState, type TileBuff } from '../assets/scripts/battle/models/BattleState';
import {
    BattleTileBuffLifecycleManager,
    DEFAULT_BATTLE_TILE_BUFF_CONFIG,
} from '../assets/scripts/battle/runtime/BattleTileBuffLifecycleManager';
import { DEFAULT_TROOP_STATS } from '../assets/scripts/battle/runtime/BattleUnitSpawner';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { TestSuite, assert } from './TestRunner';

function makeGeneral(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({
        id,
        name: id,
        faction,
        hp: 1000,
        maxSp: 100,
        initialSp: 0,
        str: 50,
        int: 50,
        lea: 60,
        luk: 0,
        skillId: 'none',
        battlePrimarySkillId: 'none',
    });
}

function makeTroop(id: string, lane: number, depth: number): TroopUnit {
    const unit = new TroopUnit(id, TroopType.Infantry, Faction.Player, DEFAULT_TROOP_STATS[TroopType.Infantry]);
    unit.moveTo(lane, depth);
    return unit;
}

function makeBuff(lane: number, depth: number, overrides: Partial<TileBuff> = {}): TileBuff {
    return {
        id: `buff-${lane}-${depth}`,
        lane,
        depth,
        stat: 'attack',
        op: 'mul',
        factor: 2,
        text: '攻 ×2',
        rarity: 'normal',
        ...overrides,
    } as TileBuff;
}

function makeManager(state: BattleState, blocked: Set<string>): BattleTileBuffLifecycleManager {
    return new BattleTileBuffLifecycleManager({
        state,
        getTileBuffConfig: () => DEFAULT_BATTLE_TILE_BUFF_CONFIG,
        getBuffConsumedSinceLastSpawn: () => false,
        setBuffConsumedSinceLastSpawn: () => {},
        getBlockedBuffSpawnCells: () => blocked,
        randomInt: (min: number) => min,
    });
}

export function createTileBuffLaneRuleSuite(): TestSuite {
    const suite = new TestSuite('TileBuffLaneRule (路上 buff 只在踩上該格時作用)');

    suite.test('踩上路上 buff 格：該單位攻擊力 ×2，buff 移除，該格不再重生', () => {
        services().initialize();
        const state = new BattleState();
        state.reset(makeGeneral('p-gen', Faction.Player), makeGeneral('e-gen', Faction.Enemy));
        const blocked = new Set<string>();
        const unit = makeTroop('walker', 1, 3);
        state.addUnit(unit);
        state.setTileBuff(makeBuff(1, 3));

        const before = unit.getEffectiveAttack();
        makeManager(state, blocked).consumeTileBuff(unit);

        assert.equals(before * 2, unit.getEffectiveAttack(), '攻 ×2 作用在踩上者身上');
        assert.isTrue(state.getTileBuff(1, 3) === null, '消耗後格上 buff 移除');
        assert.isTrue(blocked.has('1,3'), '消耗過的格列入不可重生清單');
    });

    suite.test('路上 buff 只作用於同路同格：站在別路的單位不受影響，buff 留在原格', () => {
        services().initialize();
        const state = new BattleState();
        state.reset(makeGeneral('p-gen', Faction.Player), makeGeneral('e-gen', Faction.Enemy));
        const blocked = new Set<string>();
        // 單位在 lane 0、buff 在 lane 2，同一深度：旁路不得吃到 buff
        const bystander = makeTroop('bystander', 0, 3);
        state.addUnit(bystander);
        state.setTileBuff(makeBuff(2, 3));

        const before = bystander.getEffectiveAttack();
        makeManager(state, blocked).consumeTileBuff(bystander);

        assert.equals(before, bystander.getEffectiveAttack(), '旁路單位攻擊力不變');
        assert.isTrue(state.getTileBuff(2, 3) !== null, '別路的 buff 仍留在原格');
        assert.isFalse(blocked.has('0,3'), '沒踩到的格不列入不可重生清單');
    });

    suite.test('路上 buff 一次性：同一格被第二個單位踩到時已無效', () => {
        services().initialize();
        const state = new BattleState();
        state.reset(makeGeneral('p-gen', Faction.Player), makeGeneral('e-gen', Faction.Enemy));
        const manager = makeManager(state, new Set<string>());
        const first = makeTroop('first', 1, 3);
        state.addUnit(first);
        state.setTileBuff(makeBuff(1, 3));

        manager.consumeTileBuff(first);
        const afterFirst = first.getEffectiveAttack();

        const second = makeTroop('second', 1, 3);
        state.addUnit(second);
        const secondBefore = second.getEffectiveAttack();
        manager.consumeTileBuff(second);

        assert.equals(secondBefore, second.getEffectiveAttack(), 'buff 已被消耗，後來踩上的單位不再加成');
        assert.isTrue(afterFirst > 0, '第一個踩上者確實有加成');
    });

    return suite;
}

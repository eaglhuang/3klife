import { pushAway } from '../assets/scripts/battle/shared/PushMove';
import { mergeHeldPush, SKILL_PUSH_REASON, type HeldPush } from '../assets/scripts/battle/shared/HeldPush';
import { BattleUIBridge, createBattleSceneContext } from '../assets/scripts/battle/views/BattleUIBridge';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { createTestUnit } from './BattleSkillTestUtils';
import { TestSuite, assert } from './TestRunner';

export function createPushMoveSuite(): TestSuite {
  const suite = new TestSuite('PushMove (位移純邏輯 PROG-2-0767)');
  const free = () => true;

  suite.test('沿深度軸遠離施放者，推 1 格', () => {
    const plan = pushAway({ lane: 2, depth: 5 }, { lane: 2, depth: 4 }, 1, free);
    assert.equals(6, plan.depth);
    assert.equals(1, plan.movedSteps);
    assert.isFalse(plan.blocked);
  });

  suite.test('同一深度時沿 lane 軸遠離施放者', () => {
    const plan = pushAway({ lane: 3, depth: 4 }, { lane: 2, depth: 4 }, 1, free);
    assert.equals(4, plan.lane);
    assert.equals(4, plan.depth);
  });

  suite.test('下一格被佔用：停在原地並標記受阻', () => {
    const plan = pushAway({ lane: 2, depth: 5 }, { lane: 2, depth: 4 }, 2, (_l, d) => d !== 6);
    assert.equals(0, plan.movedSteps);
    assert.isTrue(plan.blocked);
    assert.equals(5, plan.depth);
  });

  suite.test('畫面：逼退事件先到，也要等演出卡播完才退；多隊一起退、連退兩格取頭尾', async () => {
    services().initialize();
    const log: string[] = [];
    const held = new Map<string, HeldPush>();
    const a = createTestUnit('a', Faction.Enemy, 1, 6, { hp: 100 });
    const b = createTestUnit('b', Faction.Enemy, 2, 5, { hp: 100 });
    const ctx = createBattleSceneContext();
    ctx.ctrl = { state: { units: new Map([['a', a], ['b', b]]), getCell: () => null, getGeneral: () => null } } as never;
    ctx.unitRenderer = {
      holdPush: (unit: typeof a, fromLane: number, fromDepth: number) => {
        held.set(unit.id, mergeHeldPush(held.get(unit.id), { unit, fromLane, fromDepth, toLane: unit.lane, toDepth: unit.depth }));
      },
      releaseHeldPushes: () => {
        const list = Array.from(held.values());
        held.clear();
        for (const h of list) log.push(`${h.unit.id}:${h.fromDepth}>${h.toDepth}`);
        return list.map((h) => ({ lane: h.toLane, depth: h.toDepth }));
      },
      animateMove: (unit: typeof a) => { log.push(`walk:${unit.id}`); },
    } as never;
    const bridge = new BattleUIBridge(ctx, {} as never);
    const internals = bridge as unknown as {
      refreshBattleViews(): void; appendLog(): void;
      _onUnitMoved(d: object): void;
      _enqueueCombatVisual(label: string, run: () => void, front: boolean): void;
    };
    internals.refreshBattleViews = () => undefined;
    internals.appendLog = () => undefined;
    const push = (unitId: string, lane: number, fromDepth: number, depth: number, reason: string): void => {
      internals._onUnitMoved({ unitId, lane, depth, fromLane: lane, fromDepth, forcedMove: true, forcedMoveReason: reason });
    };
    a.moveTo(1, 5); push('a', 1, 4, 5, SKILL_PUSH_REASON);
    a.moveTo(1, 6); push('a', 1, 5, 6, SKILL_PUSH_REASON);
    push('b', 2, 4, 5, SKILL_PUSH_REASON);
    internals._enqueueCombatVisual('ult-cutin', () => { log.push('card'); }, true);
    assert.equals('', log.join(','), '演出卡之前不可以動');
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    assert.equals('card,a:4>6,b:4>5', log.join(','));
    push('b', 2, 5, 4, 'river-current');
    assert.equals('walk:b', log[3], '河流位移照舊立刻播');
  });

  return suite;
}

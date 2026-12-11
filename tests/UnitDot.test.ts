import { advanceUnitDot, dotTickAmount, mergeUnitDot, refreshActiveBurnDot, type UnitDot } from '../assets/scripts/battle/shared/UnitDot';
import { TestSuite, assert } from './TestRunner';

export function createUnitDotSuite(): TestSuite {
  const suite = new TestSuite('UnitDot (毒箭持續傷害 PROG-2-0766)');

  suite.test('每回合扣最大 HP 的 10%，至少 1', () => {
    assert.equals(50, dotTickAmount(500, 0.1));
    assert.equals(1, dotTickAmount(5, 0.1));
  });

  suite.test('中毒 2 回合：推進兩次後移除', () => {
    const dot: UnitDot = { unitId: 'enemy', ratio: 0.1, remainingTurns: 2 };
    assert.isTrue(advanceUnitDot(dot));
    assert.isFalse(advanceUnitDot(dot));
  });

  const poison = (turns: number): UnitDot => ({ unitId: 'enemy', ratio: 0.05, remainingTurns: turns, kind: 'poison' });
  const burn = (turns: number): UnitDot => ({ unitId: 'enemy', ratio: 0.03, remainingTurns: turns, kind: 'burn' });

  suite.test('PROG-2-10886 先毒後燒：毒的 5% 不被燃燒 3% 降級，回合取較長者', () => {
    const merged = mergeUnitDot(poison(2), burn(2));
    assert.equals(0.05, merged.ratio);
    assert.equals(2, merged.remainingTurns);
    assert.equals('poison', merged.kind);
  });

  suite.test('PROG-2-10886 先燒後毒：較強的毒覆蓋燃燒，比例升為 5%', () => {
    const merged = mergeUnitDot(burn(2), poison(2));
    assert.equals(0.05, merged.ratio);
    assert.equals('poison', merged.kind);
  });

  suite.test('PROG-2-10886 同強度刷新回合數：取較長者，不縮短', () => {
    assert.equals(2, mergeUnitDot(burn(1), burn(2)).remainingTurns);
    assert.equals(2, mergeUnitDot(burn(2), burn(1)).remainingTurns);
  });

  suite.test('PROG-2-10886 較弱效果但回合較長：比例不降，回合延長', () => {
    const merged = mergeUnitDot(poison(1), burn(3));
    assert.equals(0.05, merged.ratio);
    assert.equals(3, merged.remainingTurns);
  });

  suite.test('PROG-2-10886 無既有 DOT 時直接採用新的一筆', () => {
    const merged = mergeUnitDot(undefined, burn(2));
    assert.equals(0.03, merged.ratio);
    assert.equals(2, merged.remainingTurns);
    assert.equals('burn', merged.kind);
  });

  suite.test('PROG-2-10886 燃燒 DOT 每回合 3%，毒仍為 5%（比例由各自 DOT 決定）', () => {
    assert.equals(30, dotTickAmount(1000, 0.03));
    assert.equals(25, dotTickAmount(500, 0.05));
  });

  suite.test('PROG-2-10886 refreshActiveBurnDot：只刷新燃燒 DOT 回合，毒 DOT 不受影響', () => {
    const dots = new Map<string, UnitDot>([['enemy', burn(1)]]);
    assert.isTrue(refreshActiveBurnDot(dots, 'enemy', 2));
    assert.equals(2, dots.get('enemy')!.remainingTurns);
    assert.equals(0.03, dots.get('enemy')!.ratio);

    const poisoned = new Map<string, UnitDot>([['enemy', poison(1)]]);
    assert.isFalse(refreshActiveBurnDot(poisoned, 'enemy', 2));
    assert.equals(1, poisoned.get('enemy')!.remainingTurns);
    assert.isFalse(refreshActiveBurnDot(new Map(), 'enemy', 2));
  });

  return suite;
}

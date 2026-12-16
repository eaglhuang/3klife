/**
 * BattleScheduler.test.ts — 戰場延後事件排程器（PROG-2-11029）
 * 排程順序、暫停凍結、x2 倍率（dt 放大）、取消與 clear 清除。
 */
import { TestSuite, assert } from './TestRunner';
import { BattleScheduler } from '../assets/scripts/battle/shared/BattleScheduler';

export function createBattleSchedulerSuite(): TestSuite {
  const suite = new TestSuite('BattleScheduler (暫停感知排程 PROG-2-11029)');

  suite.test('未到期不觸發，到期才觸發一次', () => {
    const s = new BattleScheduler();
    let n = 0;
    s.schedule(100, () => { n++; });
    s.update(0.05);
    assert.equals(0, n, '50ms 未到期');
    s.update(0.05);
    assert.equals(1, n, '100ms 到期');
    s.update(1);
    assert.equals(1, n, '不重複觸發');
    assert.equals(0, s.pendingCount);
  });

  suite.test('順序：先依到期時間，同時間依排程先後', () => {
    const s = new BattleScheduler();
    const out: string[] = [];
    s.schedule(200, () => out.push('c'));
    s.schedule(100, () => out.push('a1'));
    s.schedule(100, () => out.push('a2'));
    s.schedule(150, () => out.push('b'));
    s.update(1);
    assert.equals('a1,a2,b,c', out.join(','));
  });

  suite.test('暫停時凍結：不推進也不觸發，恢復後從原進度繼續', () => {
    let paused = false;
    const s = new BattleScheduler(() => paused);
    let n = 0;
    s.schedule(100, () => { n++; });
    s.update(0.06);
    paused = true;
    s.update(10);
    assert.equals(0, n, '暫停期間大 dt 也不觸發');
    assert.equals(60, Math.round(s.clockMs), '時鐘凍結在 60ms');
    paused = false;
    s.update(0.03);
    assert.equals(0, n, '恢復後累計 90ms 仍未到期');
    s.update(0.011);
    assert.equals(1, n, '累計 101ms 觸發');
  });

  suite.test('加速：dt 放大時等比提早觸發', () => {
    const s = new BattleScheduler();
    let n = 0;
    s.schedule(100, () => { n++; });
    s.update(0.025 * 2 * 2);
    assert.equals(1, n);
  });

  suite.test('取消單一事件；清除全部並歸零時鐘', () => {
    const s = new BattleScheduler();
    const out: string[] = [];
    const a = s.schedule(10, () => out.push('a'));
    s.schedule(20, () => out.push('b'));
    assert.equals(true, s.cancel(a));
    assert.equals(false, s.cancel(a), '重複取消回 false');
    s.clear();
    assert.equals(0, s.pendingCount);
    s.update(1);
    assert.equals(0, out.length, '清除後不觸發');
    s.schedule(10, () => out.push('c'));
    s.update(0.02);
    assert.equals('c', out.join(','), '清除後可重新排程');
  });

  suite.test('事件內再排程（以當下時鐘計）：已到期者同次處理，排在更早到期者之後，未到期者留待後續；例外不影響其他事件', () => {
    const s = new BattleScheduler();
    const out: string[] = [];
    s.schedule(10, () => { out.push('a'); s.schedule(0, () => out.push('a0')); s.schedule(500, () => out.push('late')); });
    s.schedule(20, () => { throw new Error('boom'); });
    s.schedule(30, () => out.push('z'));
    s.update(0.05);
    assert.equals('a,z,a0', out.join(','));
    assert.equals(1, s.pendingCount);
  });

  suite.test('不合法 delay／dt 不當機：delay 視為 0，dt<=0 或 NaN 不推進', () => {
    const s = new BattleScheduler();
    let n = 0;
    s.schedule(Number.NaN, () => { n++; });
    s.schedule(-5, () => { n++; });
    s.update(Number.NaN);
    assert.equals(2, n, 'delay 0 在下一次 update 觸發');
    assert.equals(0, s.clockMs);
  });

  return suite;
}

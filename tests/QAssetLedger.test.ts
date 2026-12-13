/**
 * QAssetLedger.test.ts — 小兵／獨立馬／武將骨架的引用計數與作用域釋放（純邏輯，不依賴 cc）。
 */
import { assert, TestSuite } from './TestRunner';
import { QAssetLedger } from '../assets/scripts/battle/shared/QAssetLedger';

const eq = <T>(actual: T, expected: T): void => assert.equals(expected, actual);

const SK_A = 'q-bundle/soldier_spear/skeleton';
const SK_B = 'q-bundle/ma_dai__horse_bay/skeleton';

export function createQAssetLedgerSuite(): TestSuite {
  const s = new TestSuite('QAssetLedger (Q 資產引用計數與作用域釋放)');

  s.test('首次 acquire 回傳 true，同路徑再 acquire 回傳 false', () => {
    const l = new QAssetLedger();
    eq(l.acquire(SK_A, 'unit:1'), true);
    eq(l.acquire(SK_A, 'unit:2'), false);
    eq(l.count(SK_A), 2);
    eq(l.size(), 1);
  });

  s.test('空路徑 acquire 不記錄、回傳 false', () => {
    const l = new QAssetLedger();
    eq(l.acquire('', 'unit:1'), false);
    eq(l.size(), 0);
  });

  s.test('同作用域多次 acquire 要相同次數 release 才算歸還', () => {
    const l = new QAssetLedger();
    l.acquire(SK_A, 'unit:1');
    l.acquire(SK_A, 'unit:1');
    eq(l.release(SK_A, 'unit:1'), 'still_held');
    eq(l.release(SK_A, 'unit:1'), 'released_last');
    eq(l.size(), 0);
  });

  s.test('release 不存在的持有 → not_held，計數不變成負數', () => {
    const l = new QAssetLedger();
    l.acquire(SK_A, 'unit:1');
    eq(l.release(SK_A, 'unit:9'), 'not_held');
    eq(l.release(SK_B, 'unit:1'), 'not_held');
    eq(l.count(SK_A), 1);
  });

  s.test('多作用域共享同一路徑：只有最後一個作用域釋放時才回報歸零', () => {
    const l = new QAssetLedger();
    l.acquire(SK_A, 'battle:1');
    l.acquire(SK_A, 'battle:2');
    eq(l.release(SK_A, 'battle:1'), 'still_held');
    eq(l.count(SK_A), 1);
    eq(l.release(SK_A, 'battle:2'), 'released_last');
  });

  s.test('releaseScope 一次歸還作用域的所有路徑，只回傳歸零的路徑（已排序）', () => {
    const l = new QAssetLedger();
    l.acquire(SK_B, 'unit:1');
    l.acquire(SK_A, 'unit:1');
    l.acquire(SK_A, 'unit:2'); // 另一作用域仍持有 SK_A
    const freed = l.releaseScope('unit:1');
    eq(freed.join('|'), SK_B);
    eq(l.count(SK_A), 1);
    eq(l.size(), 1);
  });

  s.test('releaseScope 對沒有持有的作用域回傳空陣列', () => {
    const l = new QAssetLedger();
    l.acquire(SK_A, 'unit:1');
    eq(l.releaseScope('unit:404').length, 0);
    eq(l.count(SK_A), 1);
  });

  s.test('releaseScope 後同路徑再 acquire 視為首次（需重新載入）', () => {
    const l = new QAssetLedger();
    l.acquire(SK_A, 'unit:1');
    l.releaseScope('unit:1');
    eq(l.acquire(SK_A, 'unit:3'), true);
  });

  s.test('clearAll 回傳清空前的全部路徑並歸零', () => {
    const l = new QAssetLedger();
    l.acquire(SK_B, 'battle:1');
    l.acquire(SK_A, 'battle:1');
    eq(l.clearAll().join('|'), [SK_B, SK_A].join('|')); // 已排序（ma_dai < soldier）
    eq(l.size(), 0);
    eq(l.count(SK_A), 0);
  });

  return s;
}

import { TestSuite, assert } from './TestRunner';
import { needsRotate, shouldShowRotateGate } from '../assets/scripts/battle/views/BattleRotateGate';

export function createBattleRotateGateSuite(): TestSuite {
  const suite = new TestSuite('BattleRotateGate');

  suite.test('直拿手機才要轉橫；轉橫後放行', () => {
    assert.isTrue(needsRotate(390, 844, true));
    assert.isTrue(!needsRotate(844, 390, true));
  });

  suite.test('桌面窄視窗與尺寸未就緒不擋', () => {
    assert.isTrue(!needsRotate(390, 844, false));
    assert.isTrue(!needsRotate(0, 0, true));
  });

  const base = { needsRotate: true, continuedThisBattle: false, resultOpen: false, battleEnded: false };
  suite.test('需要轉橫且沒被關過就顯示', () => {
    assert.isTrue(shouldShowRotateGate(base));
  });
  suite.test('同場按過仍要繼續或先不打就不再出現', () => {
    assert.isTrue(!shouldShowRotateGate({ ...base, continuedThisBattle: true }));
  });
  suite.test('結算頁開著不顯示', () => {
    assert.isTrue(!shouldShowRotateGate({ ...base, resultOpen: true }));
  });
  suite.test('戰鬥已結束不顯示', () => {
    assert.isTrue(!shouldShowRotateGate({ ...base, battleEnded: true }));
  });
  suite.test('不需轉橫就不顯示；下一場狀態重置後會再顯示', () => {
    assert.isTrue(!shouldShowRotateGate({ ...base, needsRotate: false }));
    assert.isTrue(shouldShowRotateGate({ ...base, continuedThisBattle: false }));
  });

  return suite;
}

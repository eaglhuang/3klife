import { TestSuite, assert } from './TestRunner';
import { needsRotate } from '../assets/scripts/battle/views/BattleRotateGate';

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

  return suite;
}

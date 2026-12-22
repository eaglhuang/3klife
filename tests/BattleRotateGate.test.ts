import { TestSuite, assert } from './TestRunner';
import { PHONE_PORTRAIT_SWITCH } from '../assets/scripts/core/systems/BattlePhoneLayout';
import { needsRotate } from '../assets/scripts/battle/views/BattleRotateGate';

export function createBattleRotateGateSuite(): TestSuite {
  const suite = new TestSuite('BattleRotateGate');

  suite.test('直拿平板才要轉橫；手機有直拿版面、轉橫後都放行', () => {
    assert.isTrue(needsRotate(820, 1180, true));
    assert.isTrue(!needsRotate(1180, 820, true));
    assert.isTrue(!needsRotate(390, 844, true));
    assert.isTrue(!needsRotate(844, 390, true));
  });

  suite.test('直拿開關關掉時，手機照舊要轉橫', () => {
    PHONE_PORTRAIT_SWITCH.enabled = false;
    try { assert.isTrue(needsRotate(390, 844, true)); } finally { PHONE_PORTRAIT_SWITCH.enabled = true; }
  });

  suite.test('桌面窄視窗與尺寸未就緒不擋', () => {
    assert.isTrue(!needsRotate(390, 844, false));
    assert.isTrue(!needsRotate(0, 0, true));
  });

  return suite;
}

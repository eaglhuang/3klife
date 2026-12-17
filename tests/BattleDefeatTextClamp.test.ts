import { TestSuite, assert } from './TestRunner';
import { clampDefeatOffsetY } from '../assets/scripts/battle/views/BattleFlowVfx';

export function createBattleDefeatTextClampSuite(): TestSuite {
  const suite = new TestSuite('BattleDefeatTextClamp');

  suite.test('靠近上方資訊列時壓低，下方照原位移', () => {
    assert.equals(35, clampDefeatOffsetY(0, 35, 1080));
    assert.isTrue(300 + clampDefeatOffsetY(300, 35, 1080) <= 1080 * 0.24 + 1e-6);
  });

  return suite;
}

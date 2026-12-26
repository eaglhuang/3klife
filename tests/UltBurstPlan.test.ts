// @spec-source → 奧義系統.md (doc_spec_0030)；奧義命中爆發（多目標同時受擊）
import { TestSuite, assert } from './TestRunner';
import { planUltBurst } from '../assets/scripts/battle/shared/UltBurstPlan';

export function createUltBurstPlanSuite(): TestSuite {
  const suite = new TestSuite('UltBurstPlan (奧義命中爆發排程)');

  suite.test('多個目標分組同時播，同一單位的受傷與陣亡維持先後', () => {
    const plan = planUltBurst(['unit-damage:a', 'unit-damage:b', 'unit-death:a', 'status-apply:b:stun', 'general-damage:enemy']);
    assert.equals(5, plan.count);
    assert.equals(JSON.stringify([[0, 2], [1, 3], [4]]), JSON.stringify(plan.groups));
  });

  suite.test('打向敵方的奧義只上狀態（當陽怒吼）也要爆發', () => {
    const labels = ['status-apply:a:stun', 'status-apply:b:stun', 'status-apply:a:stun'];
    const plan = planUltBurst(labels, true);
    assert.equals(3, plan.count);
    assert.equals(JSON.stringify(['a', 'b']), JSON.stringify(plan.units));
    assert.equals(0, planUltBurst(labels, false).count);
  });

  suite.test('遇到下一招或其他演出就停，不跨過去', () => {
    const plan = planUltBurst(['unit-damage:a', 'ult-cutin:zhang-fei', 'unit-damage:b']);
    assert.equals(1, plan.count);
  });

  suite.test('沒有傷害（輔助奧義只上狀態）就不改順序', () => {
    assert.equals(0, planUltBurst(['status-apply:a:buff', 'unit-heal:a']).count);
    assert.equals(0, planUltBurst([]).count);
    assert.equals(0, planUltBurst(['skill-push', 'unit-damage:a']).count);
  });

  return suite;
}

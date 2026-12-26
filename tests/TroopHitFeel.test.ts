/**
 * TroopHitFeel.test.ts — 兵種受擊手感（1227-b）：各兵種數值、盾兵優先、與爆擊疊加的上限、震動節流
 */
import { DEFAULT_BATTLE_JUICE, HitShakeGate, parseBattleJuice, resolveTroopHit } from '../assets/scripts/battle/shared/BattleJuice';
import { TestSuite, assert } from './TestRunner';

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');

export function createTroopHitFeelSuite(): TestSuite {
  const suite = new TestSuite('兵種受擊手感');
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/battle-juice.json'), 'utf8'));
  const cfg = parseBattleJuice(raw);
  const of = (attacker: string | null, defender: string, kind: 'normal' | 'crit' | 'ultimate' = 'normal', heavy = false) =>
    resolveTroopHit(attacker, defender, kind, heavy, cfg)!;
  const row = (r: ReturnType<typeof of>) => [r.knockbackMul, r.shake, r.hitStopSec, r.extra].map(String).join(',');

  suite.test('資料檔與程式預設一致', () => {
    assert.equals(JSON.stringify(DEFAULT_BATTLE_JUICE.troop), JSON.stringify(cfg.troop));
  });
  suite.test('出手兵種各自的擊退、震動、頓格與附加效果', () => {
    const base = cfg.knockback.ratioMul;
    assert.equals(row({ knockbackMul: 1.8 * base, shake: 'medium', hitStopSec: 0.065, extra: 'dust' }), row(of('cavalry', 'infantry')));
    assert.equals(row({ knockbackMul: 0.5 * base, shake: null, hitStopSec: 0.04, extra: 'sparksOnly' }), row(of('archer', 'infantry')));
    assert.equals(row({ knockbackMul: base, shake: null, hitStopSec: 0.05, extra: 'none' }), row(of('infantry', 'cavalry')));
    assert.equals(row({ knockbackMul: 1.2 * base, shake: null, hitStopSec: 0.05, extra: 'none' }), row(of('pikeman', 'infantry')));
    assert.equals(row({ knockbackMul: 0.6 * base, shake: 'medium', hitStopSec: 0.065, extra: 'rocks' }), row(of('engineer', 'infantry')));
  });
  suite.test('打盾兵優先於出手兵種；盾兵出手、醫兵、水軍、主將照原本', () => {
    assert.equals(row({ knockbackMul: 0.2 * cfg.knockback.ratioMul, shake: null, hitStopSec: 0.035, extra: 'coldSparks' }), row(of('cavalry', 'shield')));
    for (const attacker of ['shield', 'medic', 'navy', null]) assert.equals(null, resolveTroopHit(attacker, 'infantry', 'normal', false, cfg));
  });
  suite.test('爆擊疊加：震動取較強、擊退相乘不超過 2.2、頓格取較長不超過 0.2', () => {
    const crit = of('cavalry', 'infantry', 'crit');
    assert.equals(2.2, crit.knockbackMul);
    assert.equals('medium', crit.shake);
    assert.equals(cfg.hitStop.critSec, crit.hitStopSec);
    assert.equals('heavy', of('archer', 'infantry', 'ultimate').shake);
    assert.equals(true, of('cavalry', 'infantry', 'ultimate').hitStopSec <= 0.2);
  });
  suite.test('關掉鏡頭震動時，兵種不會另外加震', () => {
    const off = parseBattleJuice({ ...raw, cameraShake: { ...raw.cameraShake, enabled: false } });
    assert.equals(null, resolveTroopHit('cavalry', 'infantry', 'normal', false, off)!.shake);
  });
  suite.test('0.2 秒內多格命中只震一次，更強的一下仍可震', () => {
    const gate = new HitShakeGate();
    assert.equals(true, gate.allow(10, 'medium', 0.2));
    assert.equals(false, gate.allow(10.05, 'medium', 0.2));
    assert.equals(true, gate.allow(10.1, 'heavy', 0.2));
    assert.equals(true, gate.allow(10.35, 'light', 0.2));
  });
  return suite;
}

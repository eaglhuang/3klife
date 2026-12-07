// PROG-2-10910：普攻命中形狀依兵種拉開辨識度。純函式與資料檢查，不依賴引擎。
// 刀劍細弧收尖、長槍直線穿刺、弓箭釘入震顫、騎兵放射塵；暴擊放大；資料缺欄位時回退預設。
import { strict as assert } from 'assert';
import { readFileSync } from 'fs';
import { join } from 'path';
import { TroopType } from '../assets/scripts/shared/CommonEnums';
import {
  CRIT_SIZE_MUL, HIT_SHAPE_DEFAULTS, hitShapeFor, impactShakeOffset,
} from '../assets/scripts/battle/shared/AttackVfxMapping';

const attackVfxData = JSON.parse(readFileSync(join(__dirname, '../assets/resources/data/attack-vfx.json'), 'utf8'));
const playerSource = readFileSync(join(__dirname, '../assets/scripts/battle/views/AttackVfxPlayer.ts'), 'utf8');

// 1. 兵種 → 形狀種類（與既有風格一致，刀劍／長槍／弓／騎兵各自獨立）
assert.equal(hitShapeFor(TroopType.Infantry, false).kind, 'slash');
assert.equal(hitShapeFor(TroopType.Pikeman, false).kind, 'thrust');
assert.equal(hitShapeFor(TroopType.Archer, false).kind, 'arrow');
assert.equal(hitShapeFor(TroopType.Cavalry, false).kind, 'charge');
assert.equal(hitShapeFor(TroopType.Shield, false).kind, 'bash');
console.log('AttackHitShape kind mapping ok');

// 2. 弓兵釘入震顫、騎兵放射塵：從 attack-vfx.json 讀進來
{
  const bow = hitShapeFor(TroopType.Archer, false, attackVfxData.troops.bow);
  assert.ok(bow.shakePx > 0, '弓兵釘入要有震顫');
  assert.ok(bow.shakeSec > 0 && bow.shakeSec <= 0.3, '震顫時間要短');
  assert.equal(bow.radialDustPuffs, 0, '弓兵不放塵');

  const charge = hitShapeFor(TroopType.Cavalry, false, attackVfxData.troops.charge);
  assert.ok(charge.radialDustPuffs >= 4, '騎兵撞擊要放射塵');
  assert.ok(charge.radialDustLenPx > 0);
  assert.equal(charge.shakePx, 0, '騎兵不震');

  // 刀劍、長槍沿用既有形狀，不額外加震顫或放射塵
  for (const t of [TroopType.Infantry, TroopType.Pikeman]) {
    const s = hitShapeFor(t, false, attackVfxData.troops[t === TroopType.Pikeman ? 'thrust' : 'slash']);
    assert.equal(s.shakePx, 0, `${t} 不震`);
    assert.equal(s.radialDustPuffs, 0, `${t} 不放塵`);
  }
}
console.log('AttackHitShape data flow ok');

// 3. 暴擊分支：形狀放大、標記 crit；一般命中倍數為 1
{
  const normal = hitShapeFor(TroopType.Infantry, false);
  const crit = hitShapeFor(TroopType.Infantry, true);
  assert.equal(normal.sizeMul, 1);
  assert.equal(normal.crit, false);
  assert.equal(crit.sizeMul, CRIT_SIZE_MUL);
  assert.ok(crit.sizeMul > 1, '暴擊要加大');
  assert.equal(crit.crit, true);
  assert.equal(crit.kind, normal.kind, '暴擊只換大小與色，不換形狀種類');
  assert.ok(/CRIT_SIZE_MUL/.test(playerSource), '播放端 playCrit 要套用暴擊放大');
}
console.log('AttackHitShape crit ok');

// 4. 資料缺漏回退預設：未知兵種、null、缺欄位、壞數值都不漏播
for (const t of ['unknown-troop', '', undefined, null]) {
  const s = hitShapeFor(t, false, null);
  assert.equal(s.kind, 'slash');
  assert.equal(s.shakePx, HIT_SHAPE_DEFAULTS.shakePx);
  assert.equal(s.shakeSec, HIT_SHAPE_DEFAULTS.shakeSec);
  assert.equal(s.radialDustPuffs, HIT_SHAPE_DEFAULTS.radialDustPuffs);
  assert.equal(s.radialDustLenPx, HIT_SHAPE_DEFAULTS.radialDustLenPx);
}
{
  const bad = hitShapeFor(TroopType.Archer, false, { impactShakePx: 'oops', impactShakeSec: -1, radialDustPuffs: Number.NaN, radialDustLenPx: Infinity });
  assert.equal(bad.shakePx, HIT_SHAPE_DEFAULTS.shakePx);
  assert.equal(bad.shakeSec, HIT_SHAPE_DEFAULTS.shakeSec);
  assert.equal(bad.radialDustPuffs, HIT_SHAPE_DEFAULTS.radialDustPuffs);
  assert.equal(bad.radialDustLenPx, HIT_SHAPE_DEFAULTS.radialDustLenPx);
  const partial = hitShapeFor(TroopType.Cavalry, false, { radialDustPuffs: 3.7 });
  assert.equal(partial.radialDustPuffs, 3, '塵團數取整數');
  assert.equal(partial.shakePx, HIT_SHAPE_DEFAULTS.shakePx);
}
console.log('AttackHitShape fallback ok');

// 5. 震顫位移：釘入當下最大、逐漸收斂、超過時間為零、無震幅為零
{
  const start = impactShakeOffset(0, 5, 0.14, 1);
  assert.ok(Math.hypot(start.x, start.y) <= 5 * 1.2, '位移約不超過震幅（x 滿幅、y 半幅）');
  const late = impactShakeOffset(0.13, 5, 0.14, 1);
  assert.ok(Math.hypot(late.x, late.y) <= 5 * (1 - 0.13 / 0.14) * 1.2 + 1e-9, '越後越小');
  assert.deepEqual(impactShakeOffset(0.2, 5, 0.14, 1), { x: 0, y: 0 }, '超過時間即停');
  assert.deepEqual(impactShakeOffset(0.05, 0, 0.14, 1), { x: 0, y: 0 }, '無震幅不震');
  assert.deepEqual(impactShakeOffset(-0.1, 5, 0.14, 1), { x: 0, y: 0 }, '未釘入前不震');
  assert.deepEqual(impactShakeOffset(Number.NaN, 5, 0.14, 1), { x: 0, y: 0 }, 'NaN 不震');
  // 不同 seed 震向不同，讓連續的箭不會同步抖
  assert.notDeepEqual(impactShakeOffset(0.03, 5, 0.14, 1), impactShakeOffset(0.03, 5, 0.14, 2));
}
console.log('AttackHitShape shake ok');

// 6. 播放端接線：弓箭震顫與騎兵放射塵都要讀設定，不寫死在演出流程裡
assert.ok(/impactShakeOffset\(/.test(playerSource), '弓箭命中要套用震顫');
assert.ok(/numOr\(p, 'impactShakePx'/.test(playerSource), '震幅要讀 JSON');
assert.ok(/numOr\(p, 'radialDustPuffs'/.test(playerSource), '放射塵團數要讀 JSON');
assert.ok(!/radialDustPuffs\s*=\s*\d/.test(playerSource), '放射塵團數不可寫死');
console.log('AttackHitShape player wiring ok');

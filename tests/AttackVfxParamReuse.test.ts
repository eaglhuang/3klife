/**
 * AttackVfxParamReuse.test.ts — 戰場特效每次出招的參數重用（PROG-2 效能）
 *
 * 鎖住：
 * - AttackVfxPlayer 的暴擊、倒下、減少動態參數改走 derivedParams 快取，不在每次 spawn 配置新物件；
 * - 減少動態仍把箭釘入震顫歸零（字面 impactShakePx: 0 保留，ArrowShotLifecycle 也依賴這行）；
 * - WeatherFxLayer 的線條方向只在角度改變時重算，draw 每幀不再呼叫 streakDirection。
 * 以原始碼比對為主（與 ArrowShotLifecycle 同一做法），不載入 Cocos 模組。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';

const playerSource = readFileSync(join(__dirname, '../assets/scripts/battle/views/AttackVfxPlayer.ts'), 'utf8');
const weatherSource = readFileSync(join(__dirname, '../assets/scripts/battle/views/WeatherFxLayer.ts'), 'utf8');

/** 取出單一方法本體（從簽名到下一個同層級的 `\n  }`），找不到回傳空字串 */
function methodBody(src: string, signature: RegExp): string {
  const m = signature.exec(src);
  if (!m) return '';
  const end = src.indexOf('\n  }', m.index);
  return end < 0 ? '' : src.slice(m.index, end);
}

export function createAttackVfxParamReuseSuite(): TestSuite {
  const suite = new TestSuite('AttackVfxParamReuse');

  suite.test('derivedParams 以來源物件＋標籤快取，同一來源只組一次', () => {
    assert.isTrue(/const derivedCache = new WeakMap<object, Map<string, Params>>\(\)/.test(playerSource), '需有 WeakMap 快取');
    assert.isTrue(/function derivedParams\(src: object, tag: string, make: \(\) => Params\): Params/.test(playerSource), '需有 derivedParams');
    assert.isTrue(/if \(!r\) \{ r = make\(\); byTag\.set\(tag, r\); \}/.test(playerSource), '未命中才呼叫 make');
  });

  suite.test('playCrit 與 playDefeat 不再每次 spawn 配置新參數物件', () => {
    const crit = methodBody(playerSource, /public playCrit\(/);
    const defeat = methodBody(playerSource, /public playDefeat\(/);
    assert.isTrue(crit.includes("derivedParams(cfg.critBurst, 'crit'"), 'playCrit 需走快取');
    assert.isTrue(!/const crit = \{ \.\.\./.test(crit), 'playCrit 不應每次展開新物件');
    assert.isTrue(defeat.includes("derivedParams(d, strong ? 'general' : 'troop'"), 'playDefeat 需走快取');
    assert.isTrue(!/const p: Params = \{/.test(defeat), 'playDefeat 不應每次展開新物件');
  });

  suite.test('減少動態：箭釘入震顫歸零，且衍生參數走快取', () => {
    assert.isTrue(/derivedParams\(base, 'calm', \(\) => \(\{ \.\.\.base, impactShakePx: 0 \}\)\)/.test(playerSource), '減少動態需走快取');
    assert.isTrue(/impactShakePx: 0/.test(playerSource), '震幅歸零的字面值需保留');
    assert.isTrue(!/slot\.p = \{ \.\.\.slot\.p, impactShakePx: 0 \}/.test(playerSource), '不應再每次展開');
  });

  suite.test('WeatherFxLayer 線條方向只在角度改變時重算，draw 不再每幀配置', () => {
    const draw = methodBody(weatherSource, /private draw\(dt: number\): void \{/);
    assert.isTrue(draw.length > 0, '找不到 draw');
    assert.isTrue(!draw.includes('streakDirection(sk.angleDeg)') || draw.includes('if (this.streakAngle !== sk.angleDeg)'), 'draw 內的方向計算需有角度快取判斷');
    assert.isTrue(/private streakAngle = Number\.NaN;/.test(weatherSource), '需有角度快取欄位');
    assert.isTrue(/const dx = this\.streakDx, dy = this\.streakDy;/.test(weatherSource), '線條改讀快取方向');
  });

  return suite;
}

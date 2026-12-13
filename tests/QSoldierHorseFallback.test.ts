/**
 * QSoldierHorseFallback.test.ts — 小兵與獨立馬的 clip 降級／fallback：骨架實際缺動畫時的降級鏈與理由。
 * 純函式（QClipResolver＋QHorseWire 的 horseRoleClips），不依賴 cc；不含任何圖、骨架或 atlas。
 */
import { assert, TestSuite } from './TestRunner';
import { resolveAllClips } from '../assets/scripts/battle/shared/QClipResolver';
import { horseRoleClips } from '../assets/scripts/battle/shared/QHorseWire';

const eq = <T>(actual: T, expected: T): void => assert.equals(expected, actual);

/** 骨架實際有的動畫名集合（模擬 rt.findAnimation）。 */
const has = (names: string[]) => (n: string): boolean => names.includes(n);

const SOLDIER_CLIPS = { idle: 'idle', walk: 'walk', run: null, attack: 'attack_spear', hit: 'hit', death: 'death_fall', mount: null, ride: null };

export function createQSoldierHorseFallbackSuite(): TestSuite {
  const s = new TestSuite('QSoldierHorseFallback (小兵／獨立馬 clip 降級)');

  s.test('小兵：manifest 宣告 death 但骨架沒有 → hit 後淡出（degraded，有理由）', () => {
    const r = resolveAllClips(SOLDIER_CLIPS, has(['idle', 'walk', 'attack_spear', 'hit']));
    eq(r.death.clip, 'hit');
    eq(r.death.degraded, true);
    eq(r.death.fadeOut, true);
  });

  s.test('小兵：宣告的 walk 骨架沒有 → 降到 idle（walk 變滑行，degraded）', () => {
    const r = resolveAllClips(SOLDIER_CLIPS, has(['idle', 'attack_spear', 'hit']));
    eq(r.walk.clip, 'idle');
    eq(r.walk.degraded, true);
  });

  s.test('小兵：骨架連 idle 都沒有 → idle 為 null（setup pose，不丟例外）', () => {
    const r = resolveAllClips(SOLDIER_CLIPS, has([]));
    eq(r.idle.clip, null);
  });

  s.test('獨立馬角色對照：gallop 缺 → 用 walk；death 缺 → 用 hit（fall 跟著降級）', () => {
    const roles = horseRoleClips({
      idle: { clip: null, degraded: true, reason: 'x', timeScale: 1, fadeOut: false } as never,
      walk: { clip: 'walk', degraded: false, reason: null, timeScale: 1, fadeOut: false } as never,
      run: { clip: null, degraded: true, reason: 'x', timeScale: 1, fadeOut: false } as never,
      attack: { clip: 'attack', degraded: false, reason: null, timeScale: 1, fadeOut: false } as never,
      hit: { clip: 'hit', degraded: false, reason: null, timeScale: 1, fadeOut: false } as never,
      death: { clip: 'hit', degraded: true, reason: 'x', timeScale: 1, fadeOut: true } as never,
      mount: { clip: null, degraded: true, reason: 'x', timeScale: 1, fadeOut: false } as never,
      ride: { clip: null, degraded: true, reason: 'x', timeScale: 1, fadeOut: false } as never,
    });
    eq(roles.gallop, 'walk');
    eq(roles.mount_idle, null);
    eq(roles.fall, 'hit');
    eq(roles.attack, 'attack');
  });

  s.test('獨立馬：resolvedClips 缺整個表（undefined）時所有角色為 null，不丟例外', () => {
    const roles = horseRoleClips({});
    eq(roles.gallop, null);
    eq(roles.death, null);
    eq(roles.mount_idle, null);
  });

  return s;
}

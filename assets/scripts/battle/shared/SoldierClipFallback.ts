// @spec-source → PROG-2-11202（小兵缺動作退回後備、只記一次；連弩連發重播骨架動作的時間表）
// 純函式、不依賴引擎，供單元測試。
import { ActionClip, UnitAction, resolveClipName } from './UnitPresentationCore';

/**
 * 小兵各動作缺失時依序嘗試的後備動作。idle 沒有後備：連待機都沒有的骨架視為壞檔，
 * 維持原本的整副退回（改用其他兵種素材或剪影）。
 */
export const SOLDIER_CLIP_FALLBACKS: Readonly<Record<UnitAction, ReadonlyArray<string>>> = {
  idle: [],
  move: ['walk', 'dash_in', 'idle'],
  retreat: ['walk', 'gallop', 'idle'],
  attack: ['duel_attack', 'attack_spear', 'attack_slash', 'attack_shield', 'attack_bow', 'thrust', 'idle'],
  hit: ['idle'],
  dodge: ['hit', 'idle'],
  fall: ['hit', 'idle'],
};

/** 只有小兵素材套用寬鬆後備；武將缺動作仍整副退回（有立繪站牌等更好的替代）。 */
export function isSoldierSpinePath(path: string): boolean {
  return path.startsWith('spine/soldiers/');
}

/** 決定實際要播的動作名：設定的動作（含 clip.fallback）→ 小兵後備表；全都沒有時回傳原本的名字。 */
export function resolveUnitClipName(path: string, action: UnitAction, clip: ActionClip, has: (name: string) => boolean): string {
  const name = resolveClipName(clip, has);
  if (has(name) || !isSoldierSpinePath(path)) return name;
  return SOLDIER_CLIP_FALLBACKS[action].find(has) ?? name;
}

/** 缺動作紀錄器：同一骨架的同一個缺失動作只記一次（同兵種數十個單位、每次出手都會查到）。 */
export class MissingClipLogger {
  private readonly seen = new Set<string>();
  constructor(private readonly sink: (message: string) => void = (m) => console.warn(m)) {}

  /** used 為 null 表示沒有可用的後備。回傳 true＝這次真的記了。 */
  public note(path: string, wanted: string, used: string | null, reason?: string): boolean {
    const key = `${path}|${wanted}`;
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    this.sink(`[SpineClipMissing] 缺少動作 ${wanted}，${used ? `改播 ${used}` : '沒有可用後備'}（原因：${reason ?? '骨架沒有此動作'}）：path=${path}`);
    return true;
  }
}

/** 一次出手的連發重播時間表：offsets 為首發之後的秒數。 */
export interface VolleyReplay { elapsed: number; offsets: number[] }

/** 沒有連發回 null。 */
export function createVolleyReplay(volleys: readonly number[] | null | undefined): VolleyReplay | null {
  const offsets = (volleys ?? []).filter(v => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  return offsets.length > 0 ? { elapsed: 0, offsets } : null;
}

/** 推進時間；回傳這一格是否該重播（掉幀一次跨過多發只重播一次）。offsets 清空即播完。 */
export function stepVolleyReplay(replay: VolleyReplay, dt: number): boolean {
  replay.elapsed += Math.max(0, dt);
  let due = false;
  while (replay.offsets.length > 0 && replay.elapsed + 1e-6 >= replay.offsets[0]) { replay.offsets.shift(); due = true; }
  return due;
}

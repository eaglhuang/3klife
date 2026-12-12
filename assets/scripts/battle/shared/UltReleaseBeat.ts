// @spec-source → docs/agent-briefs/tasks/PROG/PROG-2-9410.md（放招手感）、vfx-ux-backlog-1207.md 第 2 項
/**
 * UltReleaseBeat — 奧義 cut-in 結束後的「出手頓幀」純計算（不碰 cc，單元測試可直接跑）。
 *
 * 規則：cut-in 播完的第一幀停住 hitStopSec（預設 0.1 秒，夾在 min～max 之間）→ 同時全場微震與白閃 → 才放傷害飄字與命中特效。
 * - 頓幀開關 = cfg.hitStop.enabled（玩家偏好已疊進 cfg）；關閉時不頓，但震動與白閃照常依各自開關。
 * - 震動 = cfg.cameraShake.enabled（玩家「鏡頭震動」偏好已疊進 cfg）；關閉即不震，頓幀仍可。
 * - 時長、震動等級、白閃秒數／透明度全在 data/battle-juice.json 的 cast.ultRelease。
 *
 * 結算時間：頓幀只延後「畫面上的傷害演出」，邏輯結算（戰鬥狀態、勝負、回合推進）的時間點不變，
 * 所以 beatTimeline 把 settleAtSec 固定等於 cut-in 結束時刻，頓幀秒數不會加進去。
 */
import type { BattleJuiceConfig, ShakeTierName } from './BattleJuice';

export interface UltReleaseBeat {
  /** 出手頓幀秒數（0 = 不頓） */
  hitStopSec: number;
  /** 全場微震等級（null = 不震） */
  shake: ShakeTierName | null;
  /** 白閃總秒數（0 = 不閃） */
  flashSec: number;
  /** 白閃最高透明度（0～1） */
  flashAlpha: number;
}

export interface UltReleaseTimeline {
  /** 頓幀結束、傷害飄字開始播的時刻（秒，與 cut-in 結束同一座標系） */
  damageAtSec: number;
  /** 邏輯結算時刻：固定等於 cut-in 結束，不受頓幀影響 */
  settleAtSec: number;
}

const NO_BEAT: UltReleaseBeat = { hitStopSec: 0, shake: null, flashSec: 0, flashAlpha: 0 };

/** 把秒數夾進 [min, max]；非有限數一律當 min。 */
export function clampSec(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

/** 減少動態（loadReduceMotionPref）時出手白閃峰值的倍率，與入場閃光 REDUCE_MOTION_FLASH_SCALE 同值 */
export const REDUCE_MOTION_RELEASE_FLASH_SCALE = 0.4;

/**
 * 依設定算這一次 cut-in 出手要做的頓幀、震動、白閃。cast 總開關關閉時全部不做。
 * reduceMotion：不震動、白閃峰值 ×0.4；頓幀保留（只是短暫停格，不是閃動）。
 */
export function planUltReleaseBeat(cfg: BattleJuiceConfig, reduceMotion = false): UltReleaseBeat {
  if (!cfg.cast.enabled) return NO_BEAT;
  const spec = cfg.cast.ultRelease;
  const hitOn = cfg.hitStop.enabled;
  const hitStopSec = hitOn ? clampSec(spec.hitStopSec, spec.minHitStopSec, spec.maxHitStopSec) : 0;
  const shake = cfg.cameraShake.enabled && !reduceMotion ? spec.shake : null;
  const flashSec = hitOn ? Math.max(0, spec.flashSec) : 0;
  const flashAlpha = flashSec > 0 ? clampSec(spec.flashAlpha * (reduceMotion ? REDUCE_MOTION_RELEASE_FLASH_SCALE : 1), 0, 1) : 0;
  return { hitStopSec, shake, flashSec, flashAlpha };
}

/** cut-in 結束時刻 → 傷害開始時刻與邏輯結算時刻。頓幀只影響前者。 */
export function ultReleaseTimeline(cutinEndSec: number, beat: UltReleaseBeat): UltReleaseTimeline {
  const settleAtSec = cutinEndSec;
  const damageAtSec = cutinEndSec + Math.max(0, beat.hitStopSec);
  return { damageAtSec, settleAtSec };
}

/** 白閃的透明度曲線：第一幀由 0 拉到 flashAlpha，之後線性淡出到 0；progress 0～1，超出範圍夾住。 */
export function ultFlashAlphaAt(progress: number, flashAlpha: number): number {
  const p = clampSec(progress, 0, 1);
  const peak = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85;
  return flashAlpha * clampSec(peak, 0, 1);
}

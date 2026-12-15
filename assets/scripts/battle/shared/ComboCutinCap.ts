// @spec-source → 奧義系統.md (doc_spec_0030) E-10 組合奧義；戰場合攻全屏演出時長上限與可跳過（PROG-2-11957）
/**
 * ComboCutinCap — 組合奧義（含合攻類）全屏 cut-in 的「最長 1.4 秒」上限與組合旗標（純邏輯，不依賴 cc）。
 *
 * 只動表現層：把 cut-in 設定加速到不超過上限；不碰合攻觸發、傷害、次數。
 * 點擊跳過沿用 UltCutinOverlay 既有的 requestSkip（點一下即結束）；減少動態仍由播放器自己處理（閃光縮小）。
 *
 * Unity 對照：像把一段 Timeline 的 playableSpeed 調到「總長 ≤ 1.4 秒」，不改 Timeline 內容。
 */
import { fullDuration, type CutinConfig } from '../../shared/cutin/cutinCore';

/** 組合奧義全屏演出的時長上限（秒） */
export const COMBO_CUTIN_MAX_SEC = 1.4;

/**
 * 回傳時長不超過 maxSec 的 cut-in 設定（不修改原物件）。
 * 完整版靠 speed 加快；重播版的目標長度也夾到 maxSec。已在上限內則原樣回傳同一物件。
 */
export function capCutinConfigForCombo(config: CutinConfig, maxSec: number = COMBO_CUTIN_MAX_SEC): CutinConfig {
  const cap = maxSec > 0 ? maxSec : COMBO_CUTIN_MAX_SEC;
  const total = fullDuration(config);
  const replayTarget = config.replay?.duration && config.replay.duration > 0 ? config.replay.duration : 0.8;
  const needSpeed = total > cap + 1e-9;
  const needReplay = replayTarget > cap + 1e-9;
  if (!needSpeed && !needReplay) return config;
  const baseSpeed = config.speed && config.speed > 0 ? config.speed : 1;
  return {
    ...config,
    speed: needSpeed ? baseSpeed * (total / cap) : config.speed,
    replay: { ...config.replay, duration: Math.min(replayTarget, cap) },
  };
}

/** 播放時長（秒）：重播取 replay 目標，完整取 fullDuration；測試與上限判斷共用 */
export function cutinPlaySeconds(config: CutinConfig, mode: 'full' | 'replay'): number {
  if (mode === 'replay') return config.replay?.duration && config.replay.duration > 0 ? config.replay.duration : 0.8;
  return fullDuration(config);
}

let pendingCombo = false;

/** 奧義結算確認有組合加乘時（BattleSkillDispatcher）標記；之後由畫面層在 GeneralSkillUsed 取走 */
export function markPendingComboUltimate(): void { pendingCombo = true; }

/** 取走旗標（取後清空）；沒有標記回 false */
export function takePendingComboUltimate(): boolean {
  const v = pendingCombo;
  pendingCombo = false;
  return v;
}

/** 換場／再戰時清掉殘留旗標 */
export function clearPendingComboUltimate(): void { pendingCombo = false; }

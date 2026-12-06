// @spec-source → 戰場細節特效與整體 UX 優化清單 12/07 第 3 項（敵方大招預警 telegraph）
/**
 * EnemyUltTelegraph — 敵方奧義施放前的預告圈（純計算，不碰 cc，單元測試可直接跑）。
 *
 * 只決定「預告怎麼播」：時長、脈衝次數、透明度、縮放步驟。預告只是表現層，不改奧義的結算與數值。
 * 數值與顏色全在 assets/resources/data/enemy-ult-telegraph.json，這裡只負責檢查與補預設。
 * 減少動態效果（3klife.reduceMotion = 1）時不做縮放脈衝，改成單一靜態圈＋淡出。
 *
 * Unity 對照：一個 Telegraph ScriptableObject（時長、曲線、顏色）＋純函式產生關鍵影格；View 只照表播。
 */

export interface EnemyUltTelegraphConfig {
  /** 預告總時長（秒），含淡出 */
  durationSec: number;
  /** 淡出秒數（含在 durationSec 內） */
  fadeSec: number;
  /** 脈衝次數：圈從 ringScaleFrom 漲到 ringScaleTo 重複幾次 */
  pulseCount: number;
  /** 錨點（相對於預告所在覆蓋層，0~1，x 由左、y 由下）；敵將 HUD 位置未實跑確認前先用此值 */
  anchor: [number, number];
  /** 圈的直徑＝覆蓋層短邊 × sizeRatio */
  sizeRatio: number;
  /** 線寬＝直徑 × ringWidthRatio */
  ringWidthRatio: number;
  ringScaleFrom: number;
  ringScaleTo: number;
  /** 紅色預告圈 RGB */
  color: [number, number, number];
  /** 敵將頭上蓄力光 RGB */
  glowColor: [number, number, number];
  /** 光暈透明度（0~255） */
  glowAlpha: number;
  /** 脈衝期間的最高透明度（0~255） */
  maxAlpha: number;
  /** 減少動態效果時的靜態透明度（0~255） */
  reduceMotionAlpha: number;
}

export const ENEMY_ULT_TELEGRAPH_DEFAULTS: EnemyUltTelegraphConfig = {
  durationSec: 0.5,
  fadeSec: 0.12,
  pulseCount: 2,
  anchor: [0.82, 0.22],
  sizeRatio: 0.2,
  ringWidthRatio: 0.06,
  ringScaleFrom: 0.55,
  ringScaleTo: 1,
  color: [255, 72, 56],
  glowColor: [255, 176, 96],
  glowAlpha: 90,
  maxAlpha: 230,
  reduceMotionAlpha: 200,
};

const clampNum = (v: unknown, lo: number, hi: number, fallback: number): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < lo ? lo : v > hi ? hi : v;
};

const rgbOf = (v: unknown, fallback: [number, number, number]): [number, number, number] => {
  if (!Array.isArray(v) || v.length !== 3) return fallback;
  return [clampNum(v[0], 0, 255, fallback[0]), clampNum(v[1], 0, 255, fallback[1]), clampNum(v[2], 0, 255, fallback[2])];
};

/** 把 JSON 原始值整理成可用設定：缺欄位或數值不合理的一律回退預設（fail-soft，不讓預告拋錯） */
export function resolveEnemyUltTelegraphConfig(raw: unknown): EnemyUltTelegraphConfig {
  const d = ENEMY_ULT_TELEGRAPH_DEFAULTS;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const durationSec = clampNum(r.durationSec, 0.1, 2, d.durationSec);
  const anchorRaw = Array.isArray(r.anchor) ? r.anchor : [];
  return {
    durationSec,
    fadeSec: Math.min(clampNum(r.fadeSec, 0, 1, d.fadeSec), durationSec * 0.5),
    pulseCount: Math.round(clampNum(r.pulseCount, 1, 4, d.pulseCount)),
    anchor: [clampNum(anchorRaw[0], 0, 1, d.anchor[0]), clampNum(anchorRaw[1], 0, 1, d.anchor[1])],
    sizeRatio: clampNum(r.sizeRatio, 0.02, 1, d.sizeRatio),
    ringWidthRatio: clampNum(r.ringWidthRatio, 0.01, 0.3, d.ringWidthRatio),
    ringScaleFrom: clampNum(r.ringScaleFrom, 0.1, 2, d.ringScaleFrom),
    ringScaleTo: clampNum(r.ringScaleTo, 0.1, 2, d.ringScaleTo),
    color: rgbOf(r.color, d.color),
    glowColor: rgbOf(r.glowColor, d.glowColor),
    glowAlpha: clampNum(r.glowAlpha, 0, 255, d.glowAlpha),
    maxAlpha: clampNum(r.maxAlpha, 0, 255, d.maxAlpha),
    reduceMotionAlpha: clampNum(r.reduceMotionAlpha, 0, 255, d.reduceMotionAlpha),
  };
}

/** 一段關鍵影格：時長、縮放起迄、透明度（0~255）。依序播放。 */
export interface EnemyUltTelegraphStep {
  sec: number;
  scaleFrom: number;
  scaleTo: number;
  alpha: number;
}

/**
 * 產生預告的關鍵影格序列。總時長 = durationSec。
 * 一般：pulseCount 段脈衝（每段圈從 from 漲到 to，透明度為 maxAlpha），最後一段淡出到 0。
 * 減少動態效果：單段靜態圈（縮放固定在 to）透明度 reduceMotionAlpha，最後淡出。
 */
export function enemyUltTelegraphSteps(cfg: EnemyUltTelegraphConfig, reduced: boolean): EnemyUltTelegraphStep[] {
  const holdSec = Math.max(0, cfg.durationSec - cfg.fadeSec);
  const steps: EnemyUltTelegraphStep[] = [];
  if (reduced) {
    steps.push({ sec: holdSec, scaleFrom: cfg.ringScaleTo, scaleTo: cfg.ringScaleTo, alpha: cfg.reduceMotionAlpha });
  } else {
    const per = holdSec / cfg.pulseCount;
    for (let i = 0; i < cfg.pulseCount; i++) {
      steps.push({ sec: per, scaleFrom: cfg.ringScaleFrom, scaleTo: cfg.ringScaleTo, alpha: cfg.maxAlpha });
    }
  }
  steps.push({ sec: cfg.fadeSec, scaleFrom: cfg.ringScaleTo, scaleTo: cfg.ringScaleTo, alpha: 0 });
  return steps;
}

/** 讀減少動態效果旗標：localStorage 的 3klife.reduceMotion 為 "1" / "true" / "on" 視為開啟；讀不到（非瀏覽器）視為關閉 */
export function readReduceMotionFlag(storage: { getItem(key: string): string | null } | null | undefined): boolean {
  if (!storage) return false;
  try {
    const v = storage.getItem('3klife.reduceMotion');
    return v === '1' || v === 'true' || v === 'on';
  } catch {
    return false;
  }
}

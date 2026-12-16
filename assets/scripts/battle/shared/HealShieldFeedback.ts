// @spec-source → PROG-2-10760（審計 1205 heal-dot：治療與護盾回饋）
/**
 * HealShieldFeedback — 護盾獲得的顯示文字，純函式、可單元測試。
 *
 * 只決定「顯示什麼」，不改任何數值。
 */

/** 護盾獲得飄字的 key 與中文原文（缺譯時退回中文） */
export const SHIELD_GRANTED_FLOAT_KEY = 'ui.battle.shield_granted.float';
export const SHIELD_GRANTED_FLOAT_ZH = '護盾 +{0}';

/** 護盾獲得飄字；amount <= 0 回空字串（不飄） */
export function shieldGrantedFloatText(amount: number, tr: (key: string, zhSource: string, ...args: string[]) => string): string {
  if (!(amount > 0)) return '';
  return tr(SHIELD_GRANTED_FLOAT_KEY, SHIELD_GRANTED_FLOAT_ZH, String(amount));
}

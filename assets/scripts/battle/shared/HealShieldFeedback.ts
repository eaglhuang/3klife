// @spec-source → PROG-2-10760（審計 1205 heal-dot：治療與護盾回饋）
/**
 * HealShieldFeedback — 治療與護盾獲得的顯示數字，純函式、可單元測試。
 *
 * 只決定「顯示多少」，不改任何數值：治療實際回復量 = min(治療量, 最大HP − 當前HP)。
 */

/** 實際回復量（溢出治療不計超過最大 HP 的部分）；不可為負 */
export function gainedHealAmount(currentHp: number, maxHp: number, amount: number): number {
  return Math.max(0, Math.min(amount, maxHp - currentHp));
}

/** 護盾獲得飄字；amount <= 0 回空字串（不飄） */
export function shieldGrantedFloatText(amount: number, t: (key: string, ...args: string[]) => string): string {
  if (!(amount > 0)) return '';
  return t('ui.battle.shield_granted.float', String(amount));
}

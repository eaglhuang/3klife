// @spec-source → 戰場畫面文字 i18n 第一批（audit-1205 battle-i18n-audit §3～§4、單挑後備彈窗）
/**
 * BattleTr.ts — 戰場 View 層的文字翻譯小工具。
 *
 * 走 services().i18n.t(key)；鍵未載入或缺譯時回傳傳入的繁中預設字串。
 * {0}{1}… 佔位符由本函式代入，與 I18nSystem 的 t 寫法一致。
 * 純邏輯檔（shared/）不要 import 這裡，改接收 tr 參數。
 */
import { services } from '../../core/managers/ServiceLoader';

export function battleTr(key: string, fallback: string, ...args: (string | number)[]): string {
  let text = fallback;
  try {
    const t = services().i18n?.t(key);
    if (t && t !== key) text = t;
  } catch { /* 用預設 */ }
  return text.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));
}

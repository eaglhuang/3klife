// @spec-source → PROG-2-10755（審計 1205：狀態到期與淨化沒有回饋）
/**
 * StatusEndFeedback — 狀態解除（到期）與淨化／驅散的頭頂飄字文字，純函式、可單元測試。
 *
 * 同一單位同一刻的多個狀態會合併成一則字（「暈眩、緩速解除」），不逐個飄。
 * 文字走 i18n；狀態名沿用 statusEffectFloatText 的中文名。
 */

export type StatusEndKind = 'expired' | 'dispel' | 'cleanse';

/** 三種解除的 i18n key；參數 {0} 為合併後的狀態名 */
export const STATUS_END_I18N_KEY: Readonly<Record<StatusEndKind, string>> = {
  expired: 'ui.battle.status_end.float',
  dispel: 'ui.battle.status_dispel.float',
  cleanse: 'ui.battle.status_cleanse.float',
};

/** 把多個狀態名合併成一段（「、」串接），空字串項目會被濾掉 */
export function joinStatusLabels(labels: ReadonlyArray<string>): string {
  return labels.filter((label) => label.length > 0).join('、');
}

/** 解除頭頂字；labelsJoined 為空時回空字串（不飄） */
export function statusEndFloatText(
  labelsJoined: string,
  kind: StatusEndKind,
  t: (key: string, ...args: string[]) => string,
): string {
  if (!labelsJoined) return '';
  return t(STATUS_END_I18N_KEY[kind], labelsJoined);
}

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

/** 中文原文模板（與 zh-TW 譯文一致）；譯文缺漏時當作 fallback */
const STATUS_END_ZH_TEMPLATE: Readonly<Record<StatusEndKind, string>> = {
  expired: '{0}解除',
  dispel: '驅散{0}',
  cleanse: '淨化{0}',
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
  // i18n.tr(key, zhSource, ...args)：zhSource 是中文原文，{0} 要在這裡先代入，否則找不到譯文時會飄出「{0}解除」
  const zh = STATUS_END_ZH_TEMPLATE[kind].replace('{0}', labelsJoined);
  return t(STATUS_END_I18N_KEY[kind], zh, labelsJoined);
}

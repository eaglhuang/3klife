// @spec-source → 主戰場UI規格書.md (doc_ui_0001)；戰鬥日誌傷害來源說明（PROG-2-9375）

/**
 * 戰鬥日誌裡「受到 N 傷害（…）」括號內的說明文字。
 *
 * 傷害來源在程式裡是內部代號（troop-counter、tally-splash…），直接印出來玩家看不懂。
 * 這裡把認得的代號換成中文；不認得的一律不顯示，避免再把代號漏給玩家。
 *
 * 純邏輯檔（shared/），不 import views；文字翻譯由呼叫端傳入 tr（與 StatusEffectLabel 同一寫法）。
 */

/** 文字翻譯函式：(i18n 鍵, 繁中預設, 佔位符參數) → 顯示字串 */
export type BattleLabelTranslate = (key: string, zh: string, ...args: (string | number)[]) => string;

/** 預設翻譯：不查語系，只代入 {0}{1}… 佔位符，回繁中。 */
export const identityTranslate: BattleLabelTranslate = (_key, zh, ...args) =>
  zh.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)] ?? ''));

const EXACT_LABELS: Readonly<Record<string, readonly [string, string]>> = {
  'night-raid-opening-strike': ['battle.damage_source.night_raid', '夜襲先制'],
  'troop-counter': ['battle.damage_source.troop_counter', '拒馬反擊'],
  'tally-splash': ['battle.damage_source.tally_splash', '虎符濺射'],
  'tally-guard': ['battle.damage_source.tally_guard', '虎符護衛代擋'],
  'kin-rescue': ['battle.damage_source.kin_rescue', '生死相隨分攤'],
  'naval-combined-attack': ['battle.damage_source.naval_combined', '水軍合擊'],
  'kin-combo-attack': ['battle.damage_source.kin_combo', '血親合擊'],
  'mass-debuff-dot': ['battle.damage_source.mass_debuff_dot', '持續傷害'],
  'poison': ['battle.status.poison', '中毒'],
  'burn': ['battle.status.burn', '燃燒'],
  'hazard-fire': ['battle.damage_source.hazard_fire', '火焰'],
  'hazard-rock': ['battle.damage_source.hazard_rock', '落石'],
  'river-current': ['battle.damage_source.river_current', '水流'],
};

const PREFIX_LABELS: ReadonlyArray<readonly [string, string, string]> = [
  ['river-current:', 'battle.damage_source.river_current', '水流'],
  ['linked-share:', 'battle.damage_source.linked_share', '傷害分攤'],
  ['counter:', 'battle.damage_source.counter', '反擊'],
];

/** 回傳括號內要顯示的文字；沒有對應說明時回傳空字串。 */
export function battleDamageSourceLabel(damageSource?: string | null, tr: BattleLabelTranslate = identityTranslate): string {
  if (!damageSource) return '';
  const exact = EXACT_LABELS[damageSource];
  if (exact) return tr(exact[0], exact[1]);
  for (const [prefix, key, zh] of PREFIX_LABELS) {
    if (damageSource.startsWith(prefix)) return tr(key, zh);
  }
  return '';
}

/** 戰鬥日誌最後一行「戰鬥結束：…」的結果說明（PROG-2-9379）；不認得的代號只寫「戰鬥結束」。 */
export function battleEndLogLine(result?: string | null, tr: BattleLabelTranslate = identityTranslate): string {
  if (result === 'player-win') return tr('battle.log.end.player_win', '戰鬥結束：我方獲勝');
  if (result === 'enemy-win') return tr('battle.log.end.enemy_win', '戰鬥結束：敵方獲勝');
  if (result === 'draw') return tr('battle.log.end.draw', '戰鬥結束：平手');
  return tr('battle.log.end.plain', '戰鬥結束');
}

/** 日誌用的格子寫法：「第 1 路第 2 格」；lane 從 0 起算，depth 照原值 */
export function battleCellLabel(lane: number, depth: number, tr: BattleLabelTranslate = identityTranslate): string {
  return tr('battle.log.cell', '第 {0} 路第 {1} 格', lane + 1, depth);
}

/**
 * StatusEffectLabel — 戰場狀態效果的中文顯示名（主戰場UI規格書 §3.2 Buff/Debuff 飄字，PROG-2-1869）
 *
 * 用字沿用既有資料：暈眩、定身（RootSkillResolver）、緩速、虛弱、無敵、疾行、堅盾（CommonEnums 註解）。
 *
 * Unity 對照：StatusEffect enum 對應的 ScriptableObject displayName 表。
 */
import { StatusEffect } from '../../shared/CommonEnums';
import { BURN_STATUS_ID } from './BurnStatus';

/** 毒箭狀態代號（BuffApplied 事件用，PROG-2-9731） */
export const POISON_STATUS_ID = 'poison';

export const STATUS_EFFECT_LABEL: Readonly<Record<StatusEffect, string>> = {
  [StatusEffect.Stun]: '暈眩',
  [StatusEffect.Rooted]: '定身',
  [StatusEffect.Slow]: '緩速',
  [StatusEffect.Weak]: '虛弱',
  [StatusEffect.Invincible]: '無敵',
  [StatusEffect.Haste]: '疾行',
  [StatusEffect.Fortified]: '堅盾',
  [StatusEffect.NoShoot]: '封射',
  [StatusEffect.Fear]: '恐懼', // PROG-2-10253
};

/** 狀態效果的 i18n 鍵（四語系見 assets/resources/i18n/*.json 的 battle.status.*） */
export const STATUS_EFFECT_KEY: Readonly<Record<StatusEffect, string>> = {
  [StatusEffect.Stun]: 'battle.status.stun',
  [StatusEffect.Rooted]: 'battle.status.rooted',
  [StatusEffect.Slow]: 'battle.status.slow',
  [StatusEffect.Weak]: 'battle.status.weak',
  [StatusEffect.Invincible]: 'battle.status.invincible',
  [StatusEffect.Haste]: 'battle.status.haste',
  [StatusEffect.Fortified]: 'battle.status.fortified',
  [StatusEffect.NoShoot]: 'battle.status.no_shoot',
  [StatusEffect.Fear]: 'battle.status.fear',
};

/** 文字翻譯函式：(i18n 鍵, 繁中預設) → 顯示字串；預設直接回繁中 */
export type StatusLabelTranslate = (key: string, zh: string) => string;
const identityTranslate: StatusLabelTranslate = (_key, zh) => zh;

/** 單位頭頂飄字；未知狀態回空字串（不飄） */
export function statusEffectFloatText(effect: StatusEffect | string, tr: StatusLabelTranslate = identityTranslate): string {
  if (effect === BURN_STATUS_ID) return tr('battle.status.burn', '燃燒'); // PROG-2-9726：燃燒不走 BuffSystem，狀態代號由 BurnStatus 定義
  if (effect === POISON_STATUS_ID) return tr('battle.status.poison', '中毒'); // PROG-2-9731：毒箭不走 BuffSystem，狀態代號在此定義
  const zh = STATUS_EFFECT_LABEL[effect as StatusEffect];
  if (zh === undefined) return '';
  return tr(STATUS_EFFECT_KEY[effect as StatusEffect], zh);
}

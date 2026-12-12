// @spec-source → 戰場虎符卡文字走 i18n（PROG-2-11599；承 PROG-2-11570）
/**
 * TallyCardLabel.ts — 虎符卡目錄的顯示文字換成當前語系（純邏輯，不依賴 cc）。
 *
 * 目錄（TallyCardCatalog）寫的是繁中原文，traits／abilities 還被戰鬥規則當字串比對，所以不改目錄；
 * 只在畫面端（卡面、兵種資訊、快覽）顯示前，用這支函式取得「顯示用副本」。
 *
 * 鍵：battle.tally.<tacticId 去掉 tiger-tally- 前綴>.<欄位>；缺鍵時退回原文（繁中）。
 *   手寫卡：sub／desc／trait{i}.label／trait{i}.detail／ab{i}.name／ab{i}.detail／faction／origin／sourceType／obtain／lore.title／lore.summary／lore.body
 *   規格表卡：只有 sub／desc（「戰法名：說明」整句）／origin；來源類型與取得句走共用鍵。
 */
import type { TallyCardData } from '../../shared/TallyCardContract';
import { TroopType } from '../../core/config/Constants';
import { identityTranslate, type BattleLabelTranslate } from './BattleDamageSourceLabel';
import { battleUnitLabel } from './BattleLogLabel';

const TALLY_ID_PREFIX = 'tiger-tally-';

/** 規格表卡的來源類型（TallyCardCatalog.buildSpecTallyCard）→ 共用鍵 */
const SOURCE_TYPE_KEYS: Readonly<Record<string, string>> = {
  '名將專屬虎符': 'battle.tally.src.named',
  '死亡傳承虎符': 'battle.tally.src.general',
};

/** 規格表卡的取得說明模板：「{來源武將}死亡結算後取得。」 */
const DEATH_OBTAIN_SUFFIX = '死亡結算後取得。';

/** 「戰法名：說明」拆成兩段（全形或半形冒號，取第一個） */
export function splitTallyEffect(text: string): { name: string; detail: string | undefined } {
  const m = /^(.*?)(?:：|: )([\s\S]*)$/.exec(text);
  return m ? { name: m[1], detail: m[2] } : { name: text, detail: undefined };
}

export function localizeTallyCard(card: TallyCardData, tr: BattleLabelTranslate = identityTranslate): TallyCardData {
  const id = card.tacticId?.startsWith(TALLY_ID_PREFIX) ? card.tacticId.slice(TALLY_ID_PREFIX.length) : card.tacticId;
  if (!id) return card;
  const field = (name: string, orig: string): string => (orig ? tr(`battle.tally.${id}.${name}`, orig) : orig);

  const unitName = battleUnitLabel(card.unitType as TroopType, card.unitName, tr);
  const unitSub = field('sub', card.unitSub);
  const desc = field('desc', card.desc);

  // 規格表卡：能力名與說明都在 desc 一句裡（無特性列、單一能力、desc＝「名：說明」或整句）
  const firstAbility = card.abilityDetails?.[0];
  const specForm = !!firstAbility
    && (card.traitDetails?.length ?? 0) === 0
    && card.abilityDetails!.length === 1
    && (card.desc === (firstAbility.detail ? `${firstAbility.name}：${firstAbility.detail}` : firstAbility.name)
      || (firstAbility.name === card.desc && firstAbility.detail === card.desc)); // 效果句沒有冒號時，名與說明都是整句

  const traitDetails = card.traitDetails?.map((d, i) => ({
    label: field(`trait${i}.label`, d.label),
    detail: d.detail === undefined ? undefined : field(`trait${i}.detail`, d.detail),
  }));
  const abilityDetails = specForm
    ? (() => { const s = splitTallyEffect(desc); return [{ name: s.name, detail: s.detail ?? desc }]; })()
    : card.abilityDetails?.map((d, i) => ({
      name: field(`ab${i}.name`, d.name),
      detail: d.detail === undefined ? undefined : field(`ab${i}.detail`, d.detail),
    }));

  const src = card.source;
  const origin = src?.origin === undefined ? undefined : field('origin', src.origin);
  let source = src;
  if (src) {
    const typeKey = src.sourceType ? SOURCE_TYPE_KEYS[src.sourceType] : undefined;
    const deathObtain = !!src.origin && src.obtainHint === `${src.origin}${DEATH_OBTAIN_SUFFIX}`;
    source = {
      ...src,
      faction: src.faction ? field('faction', src.faction) : src.faction,
      origin,
      sourceType: !src.sourceType ? src.sourceType : typeKey ? tr(typeKey, src.sourceType) : field('sourceType', src.sourceType),
      obtainHint: !src.obtainHint ? src.obtainHint
        : deathObtain ? tr('battle.tally.obtain.death', src.obtainHint, origin ?? '')
          : field('obtain', src.obtainHint),
    };
  }

  const lore = card.lore && {
    title: card.lore.title === card.unitSub ? unitSub : (card.lore.title ? field('lore.title', card.lore.title) : card.lore.title),
    summary: card.lore.summary === card.desc ? desc : (card.lore.summary ? field('lore.summary', card.lore.summary) : card.lore.summary),
    body: card.lore.body === card.desc ? desc : (card.lore.body ? field('lore.body', card.lore.body) : card.lore.body),
  };

  return {
    ...card,
    unitName,
    unitSub,
    desc,
    traits: traitDetails ? traitDetails.map((d) => d.label) : card.traits,
    traitDetails,
    abilities: abilityDetails ? abilityDetails.map((d) => d.name) : card.abilities,
    abilityDetails,
    source,
    lore,
  };
}

// @spec-source → 兵種（虎符）系統.md (doc_spec_0012)；戰場畫面文字 i18n 第六批（PROG-2-11111）
/**
 * TallyCardLabels — 左側虎符手牌的卡名與副標題走 i18n（純邏輯，不依賴 cc）。
 *
 * 鍵：battle.tally_card.name.<卡片 id>、battle.tally_card.sub.<卡片 id>；查不到時退回資料表原文。
 * 只改顯示用的字串，卡片 id、兵種、數值與出陣判定一律不動；spec 虎符（規格表名）沒有鍵，照舊顯示原文。
 */
import type { BattleLabelTranslate } from './BattleDamageSourceLabel';
import { identityTranslate } from './BattleDamageSourceLabel';

export interface TallyLabelSource {
  tacticId?: string;
  unitName: string;
  unitSub: string;
}

export function localizeTallyCardLabels<T extends TallyLabelSource>(cards: readonly T[], tr: BattleLabelTranslate = identityTranslate): T[] {
  return cards.map((card) => {
    if (!card.tacticId) return card;
    return {
      ...card,
      unitName: tr(`battle.tally_card.name.${card.tacticId}`, card.unitName),
      unitSub: tr(`battle.tally_card.sub.${card.tacticId}`, card.unitSub),
    };
  });
}

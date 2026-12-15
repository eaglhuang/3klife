// @spec-source → 戰場畫面文字 i18n（兵種名走 battle.troop.* 四語系鍵）
/**
 * TroopLabel.ts — 兵種顯示名的鍵與繁中預設值（純邏輯，不依賴 services）。
 *
 * View 層呼叫端用 battleTr(troopLabelKey(type), troopFallbackName(type)) 取譯文；
 * 鍵未載入時退回繁中預設字串，行為與改前一致。
 */
import { TroopType } from '../../core/config/Constants';

/** 兵種顯示名的 i18n 鍵（對應 assets/resources/i18n/*.json 的 battle.troop.*） */
export function troopLabelKey(type: TroopType): string {
  switch (type) {
    case TroopType.Cavalry:  return 'battle.troop.cavalry';
    case TroopType.Infantry: return 'battle.troop.infantry';
    case TroopType.Shield:   return 'battle.troop.shield';
    case TroopType.Archer:   return 'battle.troop.archer';
    case TroopType.Pikeman:  return 'battle.troop.pikeman';
    case TroopType.Engineer: return 'battle.troop.engineer';
    case TroopType.Medic:    return 'battle.troop.medic';
    default:                 return 'battle.troop.navy';
  }
}

/** 兵種繁中預設名（鍵缺譯或未載入時使用） */
export function troopFallbackName(type: TroopType): string {
  switch (type) {
    case TroopType.Cavalry:  return '騎兵';
    case TroopType.Infantry: return '步兵';
    case TroopType.Shield:   return '盾兵';
    case TroopType.Archer:   return '弓兵';
    case TroopType.Pikeman:  return '長槍兵';
    case TroopType.Engineer: return '工兵';
    case TroopType.Medic:    return '醫護兵';
    default:                 return '水軍';
  }
}

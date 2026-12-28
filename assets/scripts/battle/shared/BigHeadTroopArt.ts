// 直屏大頭版：兵種大頭圖路徑（段②前置素材，第②步）。
// 只回傳路徑字串，不 import cc；圖集內名稱由素材匯入決定。
// 只支援五種試作兵種，其餘回 null（呼叫端退回既有兵種圖）。

/** 試作支援的兵種（值與 CommonEnums.TroopType 一致，此檔不 import 以保持純函式） */
export const BIGHEAD_TROOP_TYPES = ['cavalry', 'infantry', 'shield', 'archer', 'pikeman'] as const;
export type BigHeadTroopType = typeof BIGHEAD_TROOP_TYPES[number];

/**
 * 回傳大頭兵圖路徑（相對 resources）。
 * 藍＝我方（isEnemy false），紅＝敵方（isEnemy true）。
 * 例：cavalry、我方 → ui/battle-atlas/battle_bighead_troop_cavalry_blue
 */
export function bigHeadTroopArtPath(troopType: string, isEnemy: boolean): string | null {
  if (!(BIGHEAD_TROOP_TYPES as readonly string[]).includes(troopType)) return null;
  return `ui/battle-atlas/battle_bighead_troop_${troopType}_${isEnemy ? 'red' : 'blue'}`;
}

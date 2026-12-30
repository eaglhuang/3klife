/**
 * GeneralHpFlash — 主將 HP 受傷時數值閃紅的判斷（主戰場UI規格補充_v2 §顯示規則：受傷時 HP 數值閃紅 0.3s）
 *
 * 純邏輯，不碰 cc。UnitRenderer 依 generalHpDropped 的結果把主將 HP 數字變紅，並在 GENERAL_HP_FLASH_SEC 後還原。
 * 只看「顯示中的 HP 變少」；治療、首次出現（沒有上一筆）、HP 不變都不閃。
 */

/** 閃紅持續秒數（規格：0.3s） */
export const GENERAL_HP_FLASH_SEC = 0.3;

/** 上一次顯示的 HP 是 undefined（剛出現）時不算受傷。 */
export function generalHpDropped(prevHp: number | undefined, nextHp: number): boolean {
    return prevHp !== undefined && nextHp < prevHp;
}

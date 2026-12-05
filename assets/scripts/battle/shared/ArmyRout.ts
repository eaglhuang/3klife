/**
 * ArmyRout — 斬敵主將後敵軍士氣下降（使用者 12/05 裁決「演出加士氣下降」；數值由總 PM 定）
 *
 * 單挑一擊斬殺敵方主將後，剩餘敵軍攻擊力 -20%，持續到本場戰鬥結束。
 * 只是一個旗標（不逐次疊加）；旗標存於 BattleState，下一場戰鬥重置。
 * 數值在 army-rout.json，可調；移動與勝負判定不受影響。
 */
import routParams from './army-rout.json';

export interface ArmyRoutParams {
    /** 攻擊倍率（< 1 為下降） */
    attackMultiplier: number;
}

export const ARMY_ROUT_PARAMS: ArmyRoutParams = { attackMultiplier: routParams.attackMultiplier };

/** 該陣營是否已潰散（旗標成立時套倍率，不疊加） */
export function armyRoutAttackMultiplier(routed: boolean): number {
    return routed ? ARMY_ROUT_PARAMS.attackMultiplier : 1;
}

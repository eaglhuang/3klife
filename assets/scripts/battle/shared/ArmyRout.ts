/**
 * ArmyRout — 單挑後的潰散效果（使用者 12/05 裁決；數值由總 PM 定；PROG-2-10765）
 *
 * 規則（雙方一樣）：
 * - 敗逃成功（戰鬥續行）：該方軍隊攻擊力 -20% 持續到本場戰鬥結束；只是一個旗標，不逐次疊加；下一場重置。
 * - 斬將或被擒（主將 HP 歸零、戰鬥結束）：不套攻擊下降，只播該方潰散演出後再進結算。
 * - 教學戰不套任何潰散效果（由 BattleGeneralDuelFlow 判斷）。
 * 旗標存於 BattleState；移動與勝負判定不受影響。
 */
import routParams from './army-rout.json';

export interface ArmyRoutParams {
    /** 攻擊倍率（< 1 為下降） */
    attackMultiplier: number;
    /** 斬將／被擒時潰散演出的停頓秒數（結算前） */
    presentHoldSeconds: number;
}

export const ARMY_ROUT_PARAMS: ArmyRoutParams = {
    attackMultiplier: routParams.attackMultiplier,
    presentHoldSeconds: routParams.presentHoldSeconds,
};

/** 該陣營是否已潰散（旗標成立時套倍率，不疊加） */
export function armyRoutAttackMultiplier(routed: boolean): number {
    return routed ? ARMY_ROUT_PARAMS.attackMultiplier : 1;
}

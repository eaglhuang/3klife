// 戰鬥手感數值（總 PM 12/15）：數值集中在 data/battle-hit-feel.json，這裡只負責讀取與換算。
import hitFeelJson from '../../../resources/data/battle-hit-feel.json';

export interface BattleHitFeelConfig {
  /** 受擊開始延遲（秒）：攻擊方撞上來後多久播受擊 */
  recoilStartDelaySec: number;
  /** 重擊或爆擊的額外頓格（秒） */
  heavyCritHitStopExtraSec: number;
  volume: {
    /** 普通受擊音量倍率 */
    normalHit: number;
    /** 爆擊或放招命中音量倍率 */
    critOrUltHit: number;
    /** UI 提示音音量倍率 */
    uiCue: number;
  };
}

export const BATTLE_HIT_FEEL: BattleHitFeelConfig = hitFeelJson as BattleHitFeelConfig;

/** 受擊音量倍率：爆擊或放招命中用 critOrUltHit，其餘用 normalHit。 */
export function hitVolumeScale(isCritOrUlt: boolean): number {
  return isCritOrUlt ? BATTLE_HIT_FEEL.volume.critOrUltHit : BATTLE_HIT_FEEL.volume.normalHit;
}

/** 額外頓格秒數：重擊或爆擊才加，其餘為 0。 */
export function heavyCritHitStopExtraSec(isHeavyOrCrit: boolean): number {
  return isHeavyOrCrit ? BATTLE_HIT_FEEL.heavyCritHitStopExtraSec : 0;
}

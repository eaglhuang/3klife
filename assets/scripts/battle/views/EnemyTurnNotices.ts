// @spec-source → 12/08 敵方回合可讀性稽核第 2、3 項；PROG-2-11101
/**
 * EnemyTurnNotices — 敵方回合的文字提示：敵方獲得增益寫進戰報、一般戰出兵路線提示。
 *
 * 只聽事件、寫字、叫畫面標路線，不改任何戰場狀態。同一拍內的多筆事件合併成一次。
 * 由 BattleUIBridge 建立並接上戰報／提示／棋盤。
 *
 * Unity 對照：掛在戰場 UI 的 EnemyNoticePresenter，OnEnable 訂閱、OnDisable 退訂。
 */
import { EVENT_NAMES, Faction } from '../../core/config/Constants';
import { enemyBuffLogLines, enemyHintLanes, enemyLaneHintText, ENEMY_LANE_HINT, type EnemyBuffEntry, type ReadabilityTranslate } from '../shared/EnemyReadability';
import { statusPolarityOf } from '../shared/StatusApplyFeedback';
import { statusEffectFloatText } from '../shared/StatusEffectLabel';

export interface EnemyTurnNoticeHost {
  on(event: string, handler: (data: any) => void): () => void;
  translate: ReadabilityTranslate;
  unitOf(unitId: string): { faction: Faction; name: string } | null | undefined;
  /** 教學戰已有自己的路線提示，這裡就不再提示 */
  isTutorialBattle(): boolean;
  appendLog(line: string): void;
  showToast(text: string, durationSec: number): void;
  showLanes(lanes: number[]): void;
}

/** 回傳退訂函式。defer 讓同一拍的事件收齊後再處理（測試可換成手動排程）。 */
export function attachEnemyTurnNotices(
  host: EnemyTurnNoticeHost,
  defer: (run: () => void) => void = (run) => { setTimeout(run, 0); },
): Array<() => void> {
  const buffs: EnemyBuffEntry[] = [];
  const lanes: number[] = [];
  let queued = false;
  let disposed = false;

  const flush = () => {
    queued = false;
    if (disposed) return;
    for (const line of enemyBuffLogLines(buffs.splice(0), host.translate)) host.appendLog(line);
    const hintLanes = enemyHintLanes(lanes.splice(0));
    if (hintLanes.length === 0) return;
    host.showToast(enemyLaneHintText(hintLanes, host.translate), ENEMY_LANE_HINT.toastSec);
    host.showLanes(hintLanes);
  };
  const schedule = () => {
    if (queued) return;
    queued = true;
    defer(flush);
  };

  return [
    host.on(EVENT_NAMES.BuffApplied, (data: { unitId: string; effect: string }) => {
      if (!data || statusPolarityOf(data.effect) !== 'buff') return;
      const unit = host.unitOf(data.unitId);
      if (!unit || unit.faction !== Faction.Enemy) return;
      const label = statusEffectFloatText(data.effect, (key, zh) => host.translate(key, zh));
      if (!label) return;
      buffs.push({ label, unitId: data.unitId, unitName: unit.name });
      schedule();
    }),
    host.on(EVENT_NAMES.UnitDeployed, (data: { faction: Faction; lane: number }) => {
      if (!data || data.faction !== Faction.Enemy || host.isTutorialBattle()) return;
      lanes.push(data.lane);
      schedule();
    }),
    () => { disposed = true; },
  ];
}

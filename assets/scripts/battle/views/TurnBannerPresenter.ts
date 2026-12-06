// @spec-source → 主戰場UI規格書.md (doc_ui_0001)；回合開始提示改用橫幅（PROG-2-1888）
/**
 * TurnBannerPresenter.ts — BattleUIBridge 與 BattleSceneFlow 共用的回合開始提示
 *
 * 部署面板有橫幅就用橫幅；舊版 DeployPanel 沒有橫幅時退回 Toast。
 */
import { Color } from 'cc';
import { Faction } from '../../core/config/Constants';
import type { IDeployRuntimeLike } from '../../shared/interfaces/IBattleUIComponents';
import { claimTurnBannerSlot, turnBannerOf } from '../shared/TurnBanner';
import { services } from '../../core/managers/ServiceLoader';
import { BATTLE_TURN_FLOW_TIMING } from './BattlePresentationTiming';

/** 文字走 i18n；缺譯時回繁中原文（同 BattleUIBridge 的 _lineTranslate 規則） */
const translateBanner = (key: string, zh: string): string => {
  const text = services().i18n.t(key);
  return text && text !== key ? text : zh;
};

export function playTurnBannerOn(runtime: IDeployRuntimeLike | null | undefined, faction: Faction): void {
  // 去抖以陣營分開：我方結束後接敵方回合不會被吞（PROG-2-10766）
  if (!claimTurnBannerSlot(Date.now(), BATTLE_TURN_FLOW_TIMING.turnBannerDebounceMs, String(faction))) return;
  const spec = turnBannerOf(faction, translateBanner);
  const color = new Color(spec.rgba[0], spec.rgba[1], spec.rgba[2], spec.rgba[3]);
  if (runtime?.showTurnBanner) {
    runtime.showTurnBanner(spec.text, color, BATTLE_TURN_FLOW_TIMING.turnBannerSec);
    return;
  }
  runtime?.showToast(spec.text, BATTLE_TURN_FLOW_TIMING.turnBannerToastSec, { color });
}

// @spec-source → 使用者 12/25 裁定「演出時藏介面」；1226-d 奧義收尾分鏡
/**
 * BattleHudVeil — 演出時把戰場介面整排藏起來，演完淡回。
 * 只動畫布第一層節點的 UIOpacity，記住原值再還原；棋盤單位層與演出本身留著。
 *
 * Unity 對照：一次改多個 CanvasGroup.alpha。
 */
import { Node, Tween, UIOpacity, tween } from 'cc';

/** 演出中仍要看得到的節點（單位、傷害字、奧義演出、相機與底圖） */
const KEEP = /^(UnitOverlayRoot|UltCutinOverlay|UltLandingFx|.*Camera.*|.*Background.*|.*Bg)$/;
export const HUD_FADE_BACK_SECONDS = 0.15;

export class BattleHudVeil {
  private readonly saved = new Map<UIOpacity, number>();

  /** 重複呼叫安全：已藏的不重記原值，新冒出來的節點一起藏 */
  public hide(canvas: Node): void {
    if (!canvas.isValid) return;
    for (const child of canvas.children) {
      if (KEEP.test(child.name)) continue;
      const op = child.getComponent(UIOpacity) ?? child.addComponent(UIOpacity);
      if (!this.saved.has(op)) {
        Tween.stopAllByTarget(op);
        this.saved.set(op, op.opacity);
      }
      op.opacity = 0;
    }
  }

  public show(seconds: number = HUD_FADE_BACK_SECONDS): void {
    this.saved.forEach((value, op) => {
      if (!op.isValid) return;
      if (seconds > 0) tween(op).to(seconds, { opacity: value }).start();
      else op.opacity = value;
    });
    this.saved.clear();
  }
}

// @spec-source → 使用者 12/25 裁定「演出時藏介面」；1226-d 奧義收尾分鏡
/**
 * BattleHudVeil — 演出時把戰場介面整排藏起來，演完淡回。
 * 只動畫布第一層節點的 UIOpacity，記住原值再還原；棋盤單位層與演出本身留著。
 *
 * Unity 對照：一次改多個 CanvasGroup.alpha。
 */
import { Color, Node, Tween, UIOpacity, UITransform, tween } from 'cc';
import { activeBattlePhoneFrame, moveToPhoneRect } from '../../ui/core/BattlePhoneFrame';
import { makeFxSprite, ultFxFrame, type FxSprite } from '../../ui/core/UltFxFrames';

/** 演出中仍要看得到的節點（單位、傷害字、奧義演出、相機與底圖） */
const KEEP = /^(UnitOverlayRoot|UltCutinOverlay|UltLandingFx|BattleHudVeilShade|.*Camera.*|.*Background.*|.*Bg)$/;
export const HUD_FADE_BACK_SECONDS = 0.15;
/** 直拿時操作區底下是上下顛倒的地面倒影，介面藏起來就會露出來：用約六成黑壓住 */
const SHADE_ALPHA = Math.round(255 * 0.6);

export class BattleHudVeil {
  private readonly saved = new Map<UIOpacity, number>();
  private shade: FxSprite | null = null;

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
    this.showShade(canvas);
  }

  /** 直拿：戰場下緣到畫面底壓暗；放在第一個被藏的節點位置，蓋得住底圖、蓋不到演出 */
  private showShade(canvas: Node): void {
    const frame = activeBattlePhoneFrame();
    if (!frame || frame.layout.orientation !== 'portrait') return;
    if (!this.shade?.node.isValid) this.shade = makeFxSprite('BattleHudVeilShade', canvas.layer, 1, 1, ultFxFrame('flat'), new Color(0, 0, 0, 255));
    const { node, opacity } = this.shade;
    const { board } = frame.layout;
    const top = board.y + board.h;
    const px = { x: 0, y: top, w: frame.width / frame.unitsPerPx, h: frame.height / frame.unitsPerPx - top };
    if (node.parent !== canvas) {
      const at = canvas.children.findIndex((c) => !KEEP.test(c.name));
      canvas.insertChild(node, Math.max(0, at));
    }
    const s = canvas.worldScale;
    node.getComponent(UITransform)!.setContentSize((px.w * frame.unitsPerPx) / (s.x || 1), (px.h * frame.unitsPerPx) / (s.y || 1));
    moveToPhoneRect(node, frame, px, canvas);
    Tween.stopAllByTarget(opacity);
    opacity.opacity = SHADE_ALPHA;
  }

  public show(seconds: number = HUD_FADE_BACK_SECONDS): void {
    this.saved.forEach((value, op) => {
      if (!op.isValid) return;
      if (seconds > 0) tween(op).to(seconds, { opacity: value }).start();
      else op.opacity = value;
    });
    this.saved.clear();
    const shade = this.shade?.opacity;
    if (!shade?.isValid) return;
    if (seconds > 0) tween(shade).to(seconds, { opacity: 0 }).start();
    else shade.opacity = 0;
  }
}

// @spec-source → Issue #2139（奧義漫畫分鏡 cut-in）；1226-d 收尾重做
/**
 * UltFxFrames — 奧義收尾用的程式貼圖（塵團、震波環、碎石、純白底），每種整個執行期只生成一次。
 * 全部走 Sprite：Graphics 畫的節點實機上吃不到 UIOpacity，暗幕會變成全黑。
 *
 * Unity 對照：啟動時烘一次的 Texture2D 快取。
 */
import { Color, Node, Sprite, SpriteFrame, Texture2D, UIOpacity, UITransform } from 'cc';
import { LANDING_TEX_SIZE, buildLandingPixels, type LandingTexture } from './UltOutroTimeline';

const cache = new Map<LandingTexture, SpriteFrame>();

export function ultFxFrame(kind: LandingTexture): SpriteFrame | null {
  const hit = cache.get(kind);
  if (hit) return hit;
  try {
    const texture = new Texture2D();
    texture.reset({ width: LANDING_TEX_SIZE, height: LANDING_TEX_SIZE, format: Texture2D.PixelFormat.RGBA8888 });
    texture.uploadData(buildLandingPixels(kind));
    const frame = new SpriteFrame();
    frame.texture = texture;
    cache.set(kind, frame);
    return frame;
  } catch {
    return null;
  }
}

export interface FxSprite { node: Node; opacity: UIOpacity; sprite: Sprite }

/** 一張可獨立調透明度的特效圖；預設透明 */
export function makeFxSprite(name: string, layer: number, w: number, h: number, frame: SpriteFrame | null, color: Color): FxSprite {
  const node = new Node(name);
  node.layer = layer;
  node.addComponent(UITransform).setContentSize(w, h);
  const sprite = node.addComponent(Sprite);
  sprite.sizeMode = Sprite.SizeMode.CUSTOM;
  if (frame) sprite.spriteFrame = frame;
  sprite.color = color;
  const opacity = node.addComponent(UIOpacity);
  opacity.opacity = 0;
  return { node, opacity, sprite };
}

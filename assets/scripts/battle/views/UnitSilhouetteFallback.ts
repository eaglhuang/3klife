// @spec-source → PROG-2-10379
import { Color, Graphics, Node, UITransform } from 'cc';
import { SilhouetteSpec } from '../shared/MissingArtFallback';

/** 剪影高度（畫面像素）：與主將 Spine／立繪站牌（230）一致，三種外觀站位大小不跳。 */
export const SILHOUETTE_HEIGHT_PX = 230;

interface SilhouetteEntry { node: Node | null; key: string }

/**
 * 缺素材的最後一層後備：陣營色人形剪影＋手持符號（長槍／盾／弓／劍）。
 * 只在 Spine、立繪站牌、3D 模型都拿不到時才出現，純向量繪製（Graphics），不載任何資源、不佔圖集。
 * Unity 對照：Prefab 缺失時改在同位置畫一個純色 Sprite 剪影。
 */
export class UnitSilhouetteFallback {
  private readonly entries = new Map<string, SilhouetteEntry>();
  constructor(private readonly getParent: () => Node | null, private readonly layer: () => number) {}

  /** 更新剪影位置（腳底中點）；回傳 true＝剪影已顯示。 */
  public sync(id: string, spec: SilhouetteSpec, x: number, y: number, visible = true): boolean {
    const parent = this.getParent();
    if (!parent?.isValid) return false;
    const key = `${spec.fill.r},${spec.fill.g},${spec.fill.b}|${spec.weapon}|${spec.isGeneral ? 1 : 0}`;
    let entry = this.entries.get(id);
    if (entry && (entry.key !== key || !entry.node?.isValid)) { this.remove(id); entry = undefined; }
    if (!entry) {
      const node = new Node(`Silhouette_${id}`);
      node.layer = this.layer();
      const transform = node.addComponent(UITransform);
      transform.setContentSize(SILHOUETTE_HEIGHT_PX * 0.6, SILHOUETTE_HEIGHT_PX);
      transform.setAnchorPoint(0.5, 0);
      this.draw(node.addComponent(Graphics), spec);
      parent.addChild(node);
      node.setSiblingIndex(0);
      entry = { node, key };
      this.entries.set(id, entry);
    }
    const node = entry.node!;
    node.active = visible;
    node.setPosition(x, y, 0);
    return true;
  }

  public has(id: string): boolean { return this.entries.has(id); }

  public remove(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.delete(id);
    if (entry.node?.isValid) entry.node.destroy();
  }

  public clear(): void { for (const id of Array.from(this.entries.keys())) this.remove(id); }

  /** 腳底中點為原點，向上為正：身體梯形、頭圓、手持符號；武將多一束頭盔紅纓。 */
  private draw(g: Graphics, spec: SilhouetteSpec): void {
    const h = SILHOUETTE_HEIGHT_PX;
    const fill = new Color(spec.fill.r, spec.fill.g, spec.fill.b, spec.fill.a);
    const line = new Color(spec.outline.r, spec.outline.g, spec.outline.b, spec.outline.a);
    g.lineWidth = 4; g.fillColor = fill; g.strokeColor = line;
    const bodyTop = h * 0.62; const halfBottom = h * 0.2; const halfTop = h * 0.14;
    // 身體
    g.moveTo(-halfBottom, 0); g.lineTo(halfBottom, 0); g.lineTo(halfTop, bodyTop); g.lineTo(-halfTop, bodyTop); g.close(); g.fill(); g.stroke();
    // 頭
    const headR = h * 0.12;
    g.circle(0, bodyTop + headR * 1.05, headR); g.fill(); g.stroke();
    if (spec.isGeneral) { // 頭盔紅纓
      g.fillColor = new Color(220, 50, 40, 255);
      g.moveTo(0, bodyTop + headR * 2.0); g.lineTo(-headR * 0.5, bodyTop + headR * 3.0); g.lineTo(headR * 0.5, bodyTop + headR * 2.3); g.close(); g.fill();
    }
    g.fillColor = line; g.strokeColor = line; g.lineWidth = 6;
    const hx = halfTop + h * 0.1; // 手持符號在右側
    switch (spec.weapon) {
      case 'spear':
        g.moveTo(hx, 0); g.lineTo(hx, h * 0.92); g.stroke();
        g.moveTo(hx - 7, h * 0.92); g.lineTo(hx, h * 1.0); g.lineTo(hx + 7, h * 0.92); g.close(); g.fill();
        break;
      case 'shield':
        g.roundRect(hx - 14, bodyTop * 0.25, 28, bodyTop * 0.55, 6); g.fillColor = fill; g.fill(); g.stroke();
        break;
      case 'bow':
        g.arc(hx - 16, bodyTop * 0.55, bodyTop * 0.4, -Math.PI / 2.4, Math.PI / 2.4, true); g.stroke();
        g.moveTo(hx - 16 + Math.cos(Math.PI / 2.4) * bodyTop * 0.4, bodyTop * 0.55 - Math.sin(Math.PI / 2.4) * bodyTop * 0.4);
        g.lineTo(hx - 16 + Math.cos(Math.PI / 2.4) * bodyTop * 0.4, bodyTop * 0.55 + Math.sin(Math.PI / 2.4) * bodyTop * 0.4); g.stroke();
        break;
      default: // sword：斜向劍身
        g.moveTo(hx - 6, bodyTop * 0.3); g.lineTo(hx + 12, bodyTop * 1.05); g.stroke();
        g.moveTo(hx - 14, bodyTop * 0.42); g.lineTo(hx + 2, bodyTop * 0.42); g.stroke();
    }
  }
}

// @spec-source → 戰法系統.md (doc_spec_0038)；PROG-2-11160 放招前傷害預覽
/** SkillPreviewBadges — 單位頭上的「預估傷害／可擊破」小字；節點重用，收起只停用不銷毀。 */
import { Color, isValid, Label, Node, UITransform } from 'cc';
import type { SkillPreviewEntry } from '../runtime/BattleSkillPreview';

const FONT_SIZE = 30;
const LINE_HEIGHT = 32;
const OFFSET_Y = 52;
const COLOR_DAMAGE = new Color(255, 244, 214, 255);
const COLOR_KILL = new Color(255, 96, 72, 255);
const COLOR_MAYBE = new Color(255, 196, 64, 255);

/** 兩行字：傷害（有隨機成分顯示範圍），下一行是可擊破／可能擊破／免傷 */
export function skillPreviewText(entry: SkillPreviewEntry, tr: (key: string) => string): string {
  if (entry.blocked) return tr('ui.battle.preview.blocked');
  const damage = entry.min === entry.max ? `-${entry.max}` : `-${entry.min}~${entry.max}`;
  if (entry.kill === 'no') return damage;
  return `${damage}\n${tr(entry.kill === 'yes' ? 'ui.battle.preview.kill' : 'ui.battle.preview.maybe_kill')}`;
}

interface Badge { node: Node; label: Label }

export class SkillPreviewBadges {
  private readonly pool: Badge[] = [];

  /** anchorOf 回傳單位名牌節點（已投影到 UI 層）；找不到的單位略過 */
  public show(
    entries: readonly SkillPreviewEntry[],
    anchorOf: (unitId: string) => Node | null,
    tr: (key: string) => string,
  ): void {
    let used = 0;
    for (const entry of entries) {
      const anchor = anchorOf(entry.unitId);
      if (!anchor || !isValid(anchor) || !anchor.parent) continue;
      const { node, label } = this.badgeAt(used++, anchor.parent);
      label.string = skillPreviewText(entry, tr);
      label.color = entry.kill === 'yes' ? COLOR_KILL : entry.kill === 'maybe' ? COLOR_MAYBE : COLOR_DAMAGE;
      const at = anchor.position;
      node.setPosition(at.x, at.y + OFFSET_Y, 0);
      node.setSiblingIndex(anchor.parent.children.length - 1);
      node.active = true;
    }
    this.hideFrom(used);
  }

  public hide(): void {
    this.hideFrom(0);
  }

  private hideFrom(index: number): void {
    for (let i = index; i < this.pool.length; i++) {
      if (isValid(this.pool[i].node)) this.pool[i].node.active = false;
    }
  }

  private badgeAt(index: number, parent: Node): Badge {
    const existing = this.pool[index];
    if (existing && isValid(existing.node)) {
      if (existing.node.parent !== parent) existing.node.parent = parent;
      return existing;
    }
    const node = new Node(`SkillPreviewBadge_${index}`);
    node.layer = parent.layer;
    node.parent = parent;
    node.addComponent(UITransform);
    const label = node.addComponent(Label);
    label.fontSize = FONT_SIZE;
    label.lineHeight = LINE_HEIGHT;
    label.isBold = true;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.cacheMode = Label.CacheMode.BITMAP;
    label.enableOutline = true;
    label.outlineColor = new Color(24, 12, 8, 255);
    label.outlineWidth = 4;
    return (this.pool[index] = { node, label });
  }
}

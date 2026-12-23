// @spec-source → 武將生活系統；PROG-2-12617（抓放指派武將去店家）
/**
 * LifeCommandMarker — 頭上「受指派」小旗子（用 Graphics 畫，不需要圖檔與文字）
 *
 * 掛成武將根節點的子節點，跟著人走；第一次需要時才建立，之後只切顯示。
 */
import { Color, Graphics, Node, UITransform } from 'cc';

const MARKER_NAME = 'LifeCommandMarker';

export function syncCommandMarker(actorRoot: Node, commanded: boolean, headH: number, topY = headH * 0.95): void {
    let marker = actorRoot.getChildByName(MARKER_NAME);
    if (!commanded) {
        if (marker) marker.active = false;
        return;
    }
    if (!marker) {
        marker = new Node(MARKER_NAME);
        marker.layer = actorRoot.layer;
        marker.addComponent(UITransform);
        marker.addComponent(Graphics);
        actorRoot.addChild(marker);
    }
    marker.active = true;
    marker.setPosition(headH * 0.55, topY, 0);
    const u = headH * 0.1;
    const g = marker.getComponent(Graphics)!;
    g.clear();
    g.fillColor = new Color(70, 45, 25, 255);
    g.rect(-u * 0.25, 0, u * 0.5, u * 4);
    g.fill();
    g.fillColor = new Color(230, 60, 50, 255);
    g.moveTo(u * 0.25, u * 4);
    g.lineTo(u * 3.2, u * 3);
    g.lineTo(u * 0.25, u * 2);
    g.close();
    g.fill();
}

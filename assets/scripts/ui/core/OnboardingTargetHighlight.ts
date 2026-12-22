import { Color, Graphics, Label, Node, UITransform, Vec3, Widget } from 'cc';
import type { UITemplateBinder } from './UITemplateBinder';
/** 讓邊緣目標的箭頭仍留在可見範圍，不改變真實目標框。 */
export function tutorialPointerPlacement(x: number, y: number, targetHeight: number, labelWidth: number,
    viewportLeft: number, viewportRight: number, viewportBottom: number): { above: boolean; offsetX: number } {
    const half = labelWidth / 2;
    const center = Math.max(viewportLeft + half + 8, Math.min(viewportRight - half - 8, x));
    return { above: y - targetHeight / 2 - 44 < viewportBottom + 8, offsetX: center - x };
}
/** 提示字的框寬：貼著字，框才會置中在目標上（框太寬時，靠邊的目標會把整個框推走，字就指到別的東西） */
export function tutorialPointerWidth(text: string, fontSize: number, maxWidth: number): number {
    return Math.max(0, Math.min(maxWidth, Math.ceil(text.length * fontSize * 1.1) + 16));
}
/** 圓鈕用圓圈提示：收起四邊框線，改在子節點畫金色圓環（方框套圓鈕看起來像除錯框） */
export function ringTutorialHighlight(frame: Node | null): void {
    if (!frame?.active) return;
    let ring = frame.getChildByName('HighlightRing');
    for (const child of frame.children) child.active = child === ring;
    if (!ring) {
        ring = new Node('HighlightRing');
        ring.layer = frame.layer;
        ring.parent = frame;
        ring.addComponent(UITransform);
        ring.addComponent(Graphics);
    }
    ring.active = true;
    const size = frame.getComponent(UITransform)!;
    const g = ring.getComponent(Graphics)!;
    g.clear();
    g.lineWidth = 5;
    g.strokeColor = new Color(255, 214, 110, 255);
    g.circle(0, 0, Math.max(size.width, size.height) / 2);
    g.stroke();
}
/**
 * 依真實節點世界邊界定位；僅畫框與箭頭，不攔截原按鈕觸控。
 * 可給多個節點（例如大堂頂列的金／玉／糧／兵），框取合併邊界（PROG-2-2226）。
 */
export function placeTutorialTarget(binder: UITemplateBinder | null, target: Node | readonly Node[] | null): void {
    const frame = binder?.getNode('tutorialHighlight');
    if (!frame) return;
    const targets: readonly Node[] = target === null ? [] : Array.isArray(target) ? target : [target as Node];
    const sources = targets.map(node => node.getComponent(UITransform));
    const parent = frame.parent?.getComponent(UITransform);
    const transform = frame.getComponent(UITransform);
    frame.active = targets.length > 0 && sources.every(s => !!s) && !!parent && !!transform && targets.every(node => node.activeInHierarchy);
    if (!frame.active || !parent || !transform) return;
    const corners: Vec3[] = [];
    const ready: UITransform[] = sources.filter((s): s is UITransform => !!s);
    for (const source of ready) {
        const left = -source.width * source.anchorX;
        const bottom = -source.height * source.anchorY;
        for (const [x, y] of [[left, bottom], [left + source.width, bottom], [left, bottom + source.height], [left + source.width, bottom + source.height]]) {
            corners.push(parent.convertToNodeSpaceAR(source.convertToWorldSpaceAR(new Vec3(x, y, 0))));
        }
    }
    const min = new Vec3(Math.min(...corners.map(p => p.x)), Math.min(...corners.map(p => p.y)), 0);
    const max = new Vec3(Math.max(...corners.map(p => p.x)), Math.max(...corners.map(p => p.y)), 0);
    transform.setContentSize(Math.abs(max.x - min.x) + 16, Math.abs(max.y - min.y) + 16);
    frame.setPosition((min.x + max.x) / 2, (min.y + max.y) / 2, 0);
    const pointer = binder?.getNode('tutorialPointer');
    const pointerTransform = pointer?.getComponent(UITransform);
    const pointerWidget = pointer?.getComponent(Widget);
    if (pointerTransform && pointerWidget) {
        const label = binder?.getLabel('tutorialPointer');
        const width = tutorialPointerWidth(label?.string ?? '', label?.fontSize ?? 32, Math.min(600, Math.max(0, parent.width - 16)));
        if (label) label.horizontalAlign = Label.HorizontalAlign.CENTER;
        pointerTransform.setContentSize(width, 40);
        const pos = tutorialPointerPlacement(frame.position.x, frame.position.y, transform.height, width,
            -parent.width * parent.anchorX, parent.width * (1 - parent.anchorX), -parent.height * parent.anchorY);
        pointerWidget.isAlignBottom = !pos.above;
        pointerWidget.isAlignTop = pos.above;
        pointerWidget.top = pointerWidget.bottom = -44;
        pointerWidget.horizontalCenter = pos.offsetX;
        if (label) label.string = label.string.replace(/[▲▼]/, pos.above ? '▼' : '▲');
    }
    for (const child of frame.children) child.getComponent(Widget)?.updateAlignment();
}

// @spec-source → docs/reports/pool-and-lease-audit.md A3：三個打工小遊戲的飄字合一並重用
import { Color, Label, LabelOutline, Node, tween, UITransform, v3 } from 'cc';
import { PageNodePool } from '../../core/PageNodePool';

export interface WorkFloatSpec {
    readonly text: string;
    readonly size: number;
    readonly color: Color;
    readonly outline: Color;
    readonly x: number;
    readonly y: number;
    readonly width: number;
}

export function createWorkFloatPool(): PageNodePool {
    return new PageNodePool(() => {
        const n = new Node('Float');
        n.addComponent(UITransform);
        n.addComponent(Label);
        n.addComponent(LabelOutline);
        return n;
    });
}

/** 彈出、上飄、收回池 */
export function spawnWorkFloat(pool: PageNodePool, root: Node, spec: WorkFloatSpec): void {
    const n = pool.acquire(root);
    n.layer = root.layer;
    n.getComponent(UITransform)!.setContentSize(spec.width, spec.size * 2);
    const lbl = n.getComponent(Label)!;
    lbl.string = spec.text;
    lbl.fontSize = spec.size;
    lbl.lineHeight = Math.round(spec.size * 1.2);
    lbl.color = spec.color;
    lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
    lbl.verticalAlign = Label.VerticalAlign.CENTER;
    lbl.overflow = Label.Overflow.SHRINK;
    const outline = n.getComponent(LabelOutline)!;
    outline.color = spec.outline;
    outline.width = 3;
    n.setPosition(spec.x, spec.y, 0);
    n.setScale(0.6, 0.6, 1);
    tween(n)
        .to(0.12, { scale: v3(1.15, 1.15, 1) })
        .to(0.1, { scale: v3(1, 1, 1) })
        .by(0.5, { position: v3(0, 80, 0) })
        .call(() => pool.release(n))
        .start();
}

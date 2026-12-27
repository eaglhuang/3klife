/**
 * LifeRingMenu — 點人環形選單（獨立元件）：只吃「人物節點＋可站立範圍」，不綁市井區。
 * 沒有遮罩、不擋底下觸控：點空白、再點本人、開始拖曳由呼叫端 close()。
 */
import { Color, Graphics, Node, Tween, tween, UITransform, Vec3 } from 'cc';
import { uiLabel, uiNode, uiPress, uiWrite } from '../../kit/UiKitNodes';
import { ringLayout, ringPush, type RingActionId, type RingRect, type RingShift } from '../LifeRingMenuModel';
import { paintRingIcon } from './LifeRingIcons';

const GLAZE = new Color(248, 250, 248, 255);
const GOLD = new Color(190, 154, 90, 255);
const INK = new Color(23, 68, 90, 255);
const SLIDE_SEC = 0.18;

/** headY：頭中心相對節點原點的高度；headR：頭半徑（皆節點父層單位） */
export interface RingFigure { id: string; node: Node; headY: number; headR: number }

export interface LifeRingMenuOptions {
    parent: Node;
    person: RingFigure;
    neighbors?: readonly RingFigure[];
    /** 可站立範圍（parent 座標，左下角＋寬高） */
    area: RingRect;
    keepOut?: readonly RingRect[];
    /** 鄰近旁人與路人的頭（圓，parent 座標）；按鈕不壓到 */
    keepOutCircles?: readonly { x: number; y: number; r: number }[];
    /** 按鈕離頭中心最遠（parent 單位）；貼近本人 */
    maxR?: number;
    /** 1 CSS px 的設計單位 */
    unit: number;
    actions: readonly RingActionId[];
    label: (id: RingActionId) => string;
    onPick: (id: RingActionId) => void;
    /** 旁人讓位（parent 單位的位移，收起時回 0,0）；沒給就直接移節點 */
    shift?: (id: string, dx: number, dy: number) => void;
}

export interface LifeRingMenu { readonly root: Node; close(): void }

export function openLifeRingMenu(o: LifeRingMenuOptions): LifeRingMenu {
    const root = uiNode(o.parent, 'LifeRingMenu');
    const space = o.parent.getComponent(UITransform)!;
    const headOf = (f: RingFigure): { x: number; y: number; r: number } => {
        const p = f.node.position;
        const world = f.node.parent!.getComponent(UITransform)!.convertToWorldSpaceAR(new Vec3(p.x, p.y + f.headY, 0));
        const local = space.convertToNodeSpaceAR(world);
        const rim = space.convertToNodeSpaceAR(f.node.parent!.getComponent(UITransform)!.convertToWorldSpaceAR(new Vec3(p.x + f.headR, p.y + f.headY, 0)));
        // 世界層放大時頭半徑跟著放大
        return { x: local.x, y: local.y, r: Math.abs(rim.x - local.x) };
    };
    const head = headOf(o.person);
    // 名牌在頭下方
    const name = { x: head.x - head.r * 1.3, y: head.y - head.r - 30 * o.unit, w: head.r * 2.6, h: 30 * o.unit };
    const layout = ringLayout({ head, area: o.area, keepOut: [name, ...(o.keepOut ?? [])], keepOutCircles: o.keepOutCircles, count: o.actions.length, unit: o.unit, maxR: o.maxR });
    const d = layout.d;

    layout.buttons.forEach((at, i) => {
        const id = o.actions[i];
        const btn = uiNode(root, `Ring_${id}`);
        btn.getComponent(UITransform)!.setContentSize(d, d);
        const g = btn.addComponent(Graphics);
        g.fillColor = GLAZE;
        g.strokeColor = GOLD;
        g.lineWidth = 1.5 * o.unit;
        g.circle(0, 0, d / 2);
        g.fill();
        g.stroke();
        g.circle(0, 0, d / 2 - 4 * o.unit);
        g.lineWidth = 0.75 * o.unit;
        g.stroke();
        const icon = uiNode(btn, 'Icon');
        icon.setPosition(0, d * 0.13, 0);
        const ig = icon.addComponent(Graphics);
        ig.strokeColor = INK;
        paintRingIcon(ig, id, d * 0.17);
        const text = uiLabel(btn, 'Text');
        uiWrite(text, o.label(id), { x: 0, y: -d * 0.24, w: d * 0.8, h: d * 0.26 }, 13);
        text.color = INK;
        text.isBold = true;
        uiPress(btn, { tap: () => o.onPick(id), longPress: () => undefined, wantsLongPress: () => false, stopPropagation: true });
        btn.setPosition(head.x, head.y, 0);
        btn.setScale(0.4, 0.4, 1);
        tween(btn).to(SLIDE_SEC, { position: new Vec3(at.x, at.y, 0), scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    });

    const figures = o.neighbors ?? [];
    const shifts: RingShift[] = ringPush(layout, head, o.area, figures.map((f) => ({ id: f.id, ...headOf(f) })));
    const home = new Map<string, Vec3>();
    const progress = { t: 0 };
    const apply = (): void => {
        shifts.forEach((s) => {
            const dx = s.dx * progress.t, dy = s.dy * progress.t;
            if (o.shift) { o.shift(s.id, dx, dy); return; }
            const f = figures.find((x) => x.id === s.id);
            const base = home.get(s.id);
            if (f?.node.isValid && base) f.node.setPosition(base.x + dx, base.y + dy, base.z);
        });
    };
    figures.forEach((f) => home.set(f.id, f.node.position.clone()));
    const slide = (to: number): void => {
        Tween.stopAllByTarget(progress);
        tween(progress).to(SLIDE_SEC, { t: to }, { onUpdate: apply }).call(apply).start();
    };
    slide(1);

    let open = true;
    return {
        root,
        close: () => {
            if (!open) return;
            open = false;
            slide(0);
            if (root.isValid) root.destroy();
        },
    };
}

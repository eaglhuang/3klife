/**
 * PrisonActionButtons — 監獄列表每列的「招降」「釋放」「贖金」按鈕，改在程式裡動態建立（不靠編輯器）。
 *
 * 做法：以該列既有的「探望」按鈕為樣板 instantiate，清掉它複製來的 clickEvents，
 * 依序放在探望按鈕左側，依 PrisonCellController.getView() 的 enabled／texts 更新。
 */
import { Button, Color, instantiate, Label, Node, UITransform, Vec3, Widget } from 'cc';
import type { PrisonCellView } from './PrisonCellController';

const GAP = 12;

export interface PrisonActionButtonsOptions {
    /** 每列的「探望」按鈕節點（樣板；null 表示該列不存在） */
    visitNodes: ReadonlyArray<Node | null>;
    onRecruit: (row: number) => void;
    onRelease: (row: number) => void;
    onRansom: (row: number) => void;
}

export interface PrisonActionButtons {
    refresh(view: PrisonCellView): void;
}

interface RowButtons {
    readonly recruit: Node;
    readonly release: Node;
    readonly ransom: Node;
}

function cloneButton(template: Node, name: string, onClick: () => void): Node {
    const node = instantiate(template);
    node.name = name;
    // the copied Widget would pull the clone back onto the template on the next resize
    const widget = node.getComponent(Widget);
    if (widget) widget.enabled = false;
    const btn = node.getComponent(Button);
    if (btn) btn.clickEvents = [];
    node.on(Button.EventType.CLICK, onClick, node);
    return node;
}

function widthOf(node: Node): number {
    return node.getComponent(UITransform)?.width ?? 120;
}

export function mountPrisonActionButtons(opts: PrisonActionButtonsOptions): PrisonActionButtons {
    const rows: Array<RowButtons | null> = opts.visitNodes.map((visit, i) => {
        if (!visit || !visit.parent) return null;
        const step = widthOf(visit) + GAP;
        const recruit = cloneButton(visit, `btnPrisonRecruit${i}`, () => opts.onRecruit(i));
        const release = cloneButton(visit, `btnPrisonRelease${i}`, () => opts.onRelease(i));
        const ransom = cloneButton(visit, `btnPrisonRansom${i}`, () => opts.onRansom(i));
        const base = visit.position.clone();
        for (const n of [recruit, release, ransom]) {
            visit.parent.addChild(n);
            n.active = false;
        }
        recruit.setPosition(new Vec3(base.x - step, base.y, base.z));
        release.setPosition(new Vec3(base.x - step * 2, base.y, base.z));
        ransom.setPosition(new Vec3(base.x - step * 3, base.y, base.z));
        return { recruit, release, ransom };
    });

    // the button's own caption is a direct child; a premium plate adds its own empty Label deeper down
    const captionOf = (node: Node): Label | null =>
        node.children.find((child) => child.getComponent(Label) !== null)?.getComponent(Label) ?? null;

    const setLabel = (node: Node, text: string): void => {
        const label = captionOf(node);
        if (label) label.string = text;
    };

    const paint = (node: Node, enabled: boolean): void => {
        const btn = node.getComponent(Button);
        if (btn) btn.interactable = enabled;
        const label = captionOf(node);
        if (label) label.color = enabled ? new Color(255, 255, 255, 255) : new Color(120, 120, 120, 255);
    };

    return {
        refresh(view: PrisonCellView): void {
            rows.forEach((row, i) => {
                if (!row) return;
                const visible = view.actives[`prisonRow${i}`] === true;
                for (const n of [row.recruit, row.release, row.ransom]) n.active = visible;
                if (!visible) return;
                setLabel(row.recruit, view.texts[`prisonRecruitLabel${i}`] ?? '');
                setLabel(row.release, view.texts[`prisonReleaseLabel${i}`] ?? '');
                setLabel(row.ransom, view.texts[`prisonRansomLabel${i}`] ?? '');
                paint(row.recruit, view.enabled[`btnPrisonRecruit${i}`] === true);
                paint(row.release, view.enabled[`btnPrisonRelease${i}`] === true);
                paint(row.ransom, view.enabled[`btnPrisonRansom${i}`] === true);
            });
        },
    };
}

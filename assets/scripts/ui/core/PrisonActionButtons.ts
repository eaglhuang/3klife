/**
 * PrisonActionButtons — 監獄列表每列的「招降」「釋放」按鈕，改在程式裡動態建立（不靠編輯器）。
 *
 * 做法：以該列既有的「探望」按鈕為樣板 instantiate，清掉它複製來的 clickEvents，
 * 放在探望按鈕左側，依 PrisonCellController.getView() 的 enabled／texts 更新。
 */
import { Button, Color, instantiate, Label, Node, UITransform, Vec3 } from 'cc';
import type { PrisonCellView } from './PrisonCellController';

const GAP = 12;

export interface PrisonActionButtonsOptions {
    /** 每列的「探望」按鈕節點（樣板；null 表示該列不存在） */
    visitNodes: ReadonlyArray<Node | null>;
    onRecruit: (row: number) => void;
    onRelease: (row: number) => void;
}

export interface PrisonActionButtons {
    refresh(view: PrisonCellView): void;
}

function cloneButton(template: Node, name: string, onClick: () => void): Node {
    const node = instantiate(template);
    node.name = name;
    const btn = node.getComponent(Button);
    if (btn) btn.clickEvents = [];
    node.on(Button.EventType.CLICK, onClick, node);
    return node;
}

function widthOf(node: Node): number {
    return node.getComponent(UITransform)?.width ?? 120;
}

export function mountPrisonActionButtons(opts: PrisonActionButtonsOptions): PrisonActionButtons {
    const rows: Array<{ recruit: Node; release: Node } | null> = opts.visitNodes.map((visit, i) => {
        if (!visit || !visit.parent) return null;
        const step = widthOf(visit) + GAP;
        const recruit = cloneButton(visit, `btnPrisonRecruit${i}`, () => opts.onRecruit(i));
        const release = cloneButton(visit, `btnPrisonRelease${i}`, () => opts.onRelease(i));
        const base = visit.position.clone();
        visit.parent.addChild(recruit);
        visit.parent.addChild(release);
        recruit.setPosition(new Vec3(base.x - step, base.y, base.z));
        release.setPosition(new Vec3(base.x - step * 2, base.y, base.z));
        recruit.active = false;
        release.active = false;
        return { recruit, release };
    });

    const setLabel = (node: Node, text: string): void => {
        const label = node.getComponentInChildren(Label);
        if (label) label.string = text;
    };

    return {
        refresh(view: PrisonCellView): void {
            rows.forEach((pair, i) => {
                if (!pair) return;
                const { recruit, release } = pair;
                const visible = view.actives[`prisonRow${i}`] === true;
                recruit.active = visible;
                release.active = visible;
                if (!visible) return;
                setLabel(recruit, view.texts[`prisonRecruitLabel${i}`] ?? '');
                setLabel(release, view.texts[`prisonReleaseLabel${i}`] ?? '');
                const canRecruit = view.enabled[`btnPrisonRecruit${i}`] === true;
                const canRelease = view.enabled[`btnPrisonRelease${i}`] === true;
                if (recruit.getComponent(Button)) recruit.getComponent(Button)!.interactable = canRecruit;
                if (release.getComponent(Button)) release.getComponent(Button)!.interactable = canRelease;
                const dim = new Color(255, 255, 255, 255);
                const off = new Color(120, 120, 120, 255);
                const rl = recruit.getComponentInChildren(Label); if (rl) rl.color = canRecruit ? dim : off;
                const xl = release.getComponentInChildren(Label); if (xl) xl.color = canRelease ? dim : off;
            });
        },
    };
}

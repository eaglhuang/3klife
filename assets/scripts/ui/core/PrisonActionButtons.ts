/**
 * PrisonActionButtons — 監獄列表每列的「送禮（酒／書／衣）」「招降」「釋放」按鈕，改在程式裡動態建立（不靠編輯器）。
 *
 * 做法：以該列既有的「探望」按鈕為樣板 instantiate，清掉它複製來的 clickEvents，
 * 放在探望按鈕左側，依 PrisonCellController.getView() 的 enabled／texts 更新。
 * 版面位置（每步 = 按鈕寬 + GAP）：探望右邊靠左依序為 招降、釋放、酒、書、衣。位置未在引擎內實機驗過。
 */
import { Button, Color, instantiate, Label, Node, UITransform, Vec3 } from 'cc';
import { PRISON_GIFTS, type PrisonGift } from '../../core/systems/PrisonActions';
import type { PrisonCellView } from './PrisonCellController';

const GAP = 12;

export interface PrisonActionButtonsOptions {
    /** 每列的「探望」按鈕節點（樣板；null 表示該列不存在） */
    visitNodes: ReadonlyArray<Node | null>;
    onRecruit: (row: number) => void;
    onRelease: (row: number) => void;
    /** 選填：沒給就不建立送禮按鈕（大廳接線待 #3635 合併後補） */
    onGift?: (row: number, gift: PrisonGift) => void;
}

export interface PrisonActionButtons {
    refresh(view: PrisonCellView): void;
}

interface RowButton {
    node: Node;
    /** getView() 的 enabled 與 texts 的鍵名 */
    enabledKey: string;
    labelKey: string;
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
    const rows: Array<RowButton[] | null> = opts.visitNodes.map((visit, i) => {
        if (!visit || !visit.parent) return null;
        const step = widthOf(visit) + GAP;
        const base = visit.position.clone();
        const specs: Array<{ name: string; enabledKey: string; labelKey: string; onClick: () => void }> = [
            { name: `btnPrisonRecruit${i}`, enabledKey: `btnPrisonRecruit${i}`, labelKey: `prisonRecruitLabel${i}`, onClick: () => opts.onRecruit(i) },
            { name: `btnPrisonRelease${i}`, enabledKey: `btnPrisonRelease${i}`, labelKey: `prisonReleaseLabel${i}`, onClick: () => opts.onRelease(i) },
            ...(opts.onGift
                ? PRISON_GIFTS.map((gift) => ({
                    name: `btnPrisonGift_${gift}${i}`,
                    enabledKey: `btnPrisonGift_${gift}${i}`,
                    labelKey: `prisonGiftLabel_${gift}${i}`,
                    onClick: () => opts.onGift?.(i, gift),
                }))
                : []),
        ];
        return specs.map((spec, k) => {
            const node = cloneButton(visit, spec.name, spec.onClick);
            visit.parent!.addChild(node);
            node.setPosition(new Vec3(base.x - step * (k + 1), base.y, base.z));
            node.active = false;
            return { node, enabledKey: spec.enabledKey, labelKey: spec.labelKey };
        });
    });

    const setLabel = (node: Node, text: string): void => {
        const label = node.getComponentInChildren(Label);
        if (label) label.string = text;
    };

    return {
        refresh(view: PrisonCellView): void {
            rows.forEach((buttons, i) => {
                if (!buttons) return;
                const visible = view.actives[`prisonRow${i}`] === true;
                for (const b of buttons) {
                    b.node.active = visible;
                    if (!visible) continue;
                    setLabel(b.node, view.texts[b.labelKey] ?? '');
                    const can = view.enabled[b.enabledKey] === true;
                    const btn = b.node.getComponent(Button);
                    if (btn) btn.interactable = can;
                    const label = b.node.getComponentInChildren(Label);
                    if (label) label.color = can ? new Color(255, 255, 255, 255) : new Color(120, 120, 120, 255);
                }
            });
        },
    };
}

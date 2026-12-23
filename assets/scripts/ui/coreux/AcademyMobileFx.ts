// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）
/**
 * AcademyMobileFx — 蓄勢爆發的動態：陪練 Q 頭與該課圓鈕上的小頭像旁，各一團淡淡的七彩氣流（不畫彩虹圓圈）。
 *
 * 做法：每個錨點一個節點（三段短弧，分別粉、黃、青，半透明），用節點 tween 呼吸縮放與慢轉；
 * 重畫時只搬位置，不重建、不重畫圖形；錨點消失就銷毀；離頁 destroy() 一次停光。
 * 「減少動態」開著時只畫靜態氣流，不跑 tween。
 */
import { Color, Graphics, Node, Tween, tween, UITransform, Vec3 } from 'cc';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import type { UxFrame } from './UxDraw';
import type { MobileFxAnchor } from './AcademyMobileLayout';

interface FxSlot { node: Node; size: number }

const WISPS: readonly { color: [number, number, number]; from: number }[] = [
    { color: [255, 170, 214], from: 0 }, { color: [255, 236, 140], from: 120 }, { color: [140, 232, 255], from: 240 },
];

function paintWisps(g: Graphics, r: number): void {
    g.clear();
    g.lineWidth = Math.max(2, r * 0.14);
    for (const w of WISPS) {
        g.strokeColor = new Color(w.color[0], w.color[1], w.color[2], 120);
        const a0 = (w.from * Math.PI) / 180;
        g.arc(0, 0, r, a0, a0 + (70 * Math.PI) / 180, true);
        g.stroke();
    }
}

export class MobileRainbowFx {
    private readonly _root: Node;
    private readonly _slots = new Map<string, FxSlot>();

    constructor(parent: Node) {
        this._root = new Node('MobileRainbowFx');
        this._root.layer = parent.layer;
        this._root.addComponent(UITransform);
        parent.addChild(this._root);
    }

    /** 對齊 UxPainter 的座標換算；只搬位置與縮放，新錨點才建節點 */
    public sync(frame: UxFrame, anchors: readonly MobileFxAnchor[]): void {
        this._root.setScale(frame.scale, frame.scale, 1);
        const keep = new Set<string>();
        for (const a of anchors) {
            keep.add(a.key);
            let slot = this._slots.get(a.key);
            const size = Math.round(Math.min(a.w, a.h));
            if (!slot || slot.size !== size) {
                if (slot) { Tween.stopAllByTarget(slot.node); slot.node.destroy(); }
                slot = this._create(size);
                this._slots.set(a.key, slot);
            }
            slot.node.setPosition(a.x + a.w / 2 - frame.w / 2, frame.h / 2 - a.y - a.h / 2, 0);
        }
        for (const [key, slot] of this._slots) {
            if (keep.has(key)) continue;
            Tween.stopAllByTarget(slot.node);
            slot.node.destroy();
            this._slots.delete(key);
        }
    }

    public destroy(): void {
        for (const slot of this._slots.values()) Tween.stopAllByTarget(slot.node);
        this._slots.clear();
        if (this._root.isValid) this._root.destroy();
    }

    private _create(size: number): FxSlot {
        const node = new Node('Wisp');
        node.layer = this._root.layer;
        node.addComponent(UITransform).setContentSize(size, size);
        paintWisps(node.addComponent(Graphics), size / 2 + 3);
        this._root.addChild(node);
        if (!loadReduceMotionPref()) {
            tween(node)
                .repeatForever(tween(node)
                    .to(0.9, { scale: new Vec3(1.1, 1.1, 1) }, { easing: 'sineInOut' })
                    .to(0.9, { scale: new Vec3(0.96, 0.96, 1) }, { easing: 'sineInOut' }))
                .start();
        }
        return { node, size };
    }
}

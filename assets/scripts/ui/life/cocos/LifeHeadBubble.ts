/**
 * LifeHeadBubble — 街上沒開（只有 LifeProtoScene）時，抓放反應的頭上泡泡畫在武將節點上。
 *
 * 街上 overlay 開著時由 StreetQHeadProto 畫，這裡不重複畫（見 StreetBubbleEvents.shouldDrawFallbackBubble）。
 * 同一武將新泡泡取代舊的；LIFE_HEAD_BUBBLE_SEC 秒後移除。找不到節點時不畫（呼叫端已有 toast）。
 */
import { Graphics, Label, Node, Tween, tween, UITransform } from 'cc';
import { fitLabel, hexToColor, makeLabel, newUiNode } from './LifeUiKit';

export const LIFE_HEAD_BUBBLE_SEC = 2.5;

const BUBBLE_NODE_NAME = 'LifeHeadBubble';
const FILL = hexToColor('FFF8E7');
const EDGE = hexToColor('C8B48A');
const TEXT = hexToColor('3A2E1F');
const FONT_SIZE = 18;
const PAD_X = 12;
const BOX_H = 34;
const RADIUS = 10;
const MAX_W = 280;
const MIN_W = 80;

/** 每位武將目前掛著的泡泡（key＝武將 id），新的來了就先移除舊的 */
const shown = new Map<string, Node>();

function removeBubble(key: string): void {
    const old = shown.get(key);
    if (!old) return;
    shown.delete(key);
    Tween.stopAllByTarget(old);
    if (old.isValid) old.destroy();
}

/** 估寬：字數 × 字級＋左右內距，夾在 MIN_W～MAX_W（太長的字由 Label 自動縮小） */
function bubbleWidth(text: string): number {
    const chars = Array.from(text).length;
    return Math.min(MAX_W, Math.max(MIN_W, chars * FONT_SIZE + PAD_X * 2));
}

/**
 * 在 anchor（武將的頭節點）上方畫一個米白圓角泡泡。
 * @param anchor 武將 view.root；節點已失效就直接略過
 * @param key    武將 id，同 key 的舊泡泡會被取代
 * @param topY   泡泡底邊的 y（相對 anchor 原點，通常是頭高＋一點間距）
 */
export function showLifeHeadBubble(anchor: Node | null, key: string, text: string, topY: number): void {
    if (!anchor || !anchor.isValid || !text) return;
    removeBubble(key);

    const w = bubbleWidth(text);
    const box = newUiNode(BUBBLE_NODE_NAME, anchor);
    box.setPosition(-w / 2, topY, 0);
    box.getComponent(UITransform)?.setContentSize(w, BOX_H);

    const g = box.addComponent(Graphics);
    g.fillColor = FILL;
    g.strokeColor = EDGE;
    g.lineWidth = 2;
    g.roundRect(0, 0, w, BOX_H, RADIUS);
    g.fill();
    g.stroke();

    const lb: Label = makeLabel(box, 'Text', FONT_SIZE, TEXT);
    lb.string = text;
    fitLabel(lb, w, BOX_H, PAD_X);

    shown.set(key, box);
    tween(box)
        .delay(LIFE_HEAD_BUBBLE_SEC)
        .call(() => {
            if (shown.get(key) === box) shown.delete(key);
            if (box.isValid) box.destroy();
        })
        .start();
}

/**
 * LifeHeadBubble — 街上沒開（只有 LifeProtoScene）時，抓放反應的頭上泡泡畫在武將節點上。
 *
 * 街上 overlay 開著時由 StreetQHeadProto 畫，這裡不重複畫（見 StreetBubbleEvents.shouldDrawFallbackBubble）。
 * 同一武將新泡泡取代舊的；LIFE_HEAD_BUBBLE_SEC 秒後移除。找不到節點時不畫（呼叫端已有 toast）。
 */
import { Graphics, Label, Node, Tween, tween, UITransform } from 'cc';
import { layoutBubble } from '../LifeTextLayout';
import { fitLabel, hexToColor, makeLabel, newUiNode } from './LifeUiKit';

export const LIFE_HEAD_BUBBLE_SEC = 2.5;

const BUBBLE_NODE_NAME = 'LifeHeadBubble';
const FILL = hexToColor('FFF8E7');
const EDGE = hexToColor('C8B48A');
const TEXT = hexToColor('3A2E1F');
const FONT_SIZE = 18;
const PAD_X = 12;
const RADIUS = 10;
const MAX_W = 280;
const MIN_W = 80;

/** 每位武將目前掛著的泡泡（key＝武將 id），新的來了就先移除舊的 */
const shown = new Map<string, Node>();

/** 這個武將節點上現在有沒有泡泡（劇情台詞或街上閒聊）：說話時站住 */
export function hasLifeBubble(anchor: Node): boolean {
    return !!anchor.getChildByName?.(BUBBLE_NODE_NAME)?.isValid || !!anchor.getChildByName?.('LifeStoryBubble')?.isValid;
}

export function removeLifeHeadBubble(key: string): void {
    const old = shown.get(key);
    if (!old) return;
    shown.delete(key);
    Tween.stopAllByTarget(old);
    if (old.isValid) old.destroy();
}

/**
 * 在 anchor（武將的頭節點）上方畫一個米白圓角泡泡。
 * @param anchor 武將 view.root；節點已失效就直接略過
 * @param key    武將 id，同 key 的舊泡泡會被取代
 * @param topY   泡泡底邊的 y（相對 anchor 原點，通常是頭高＋一點間距）
 */
export function showLifeHeadBubble(anchor: Node | null, key: string, text: string, topY: number): void {
    if (!anchor || !anchor.isValid || !text) return;
    removeLifeHeadBubble(key);

    const lay = layoutBubble(text, FONT_SIZE, PAD_X, MIN_W, MAX_W);
    const w = lay.w;
    const box = newUiNode(BUBBLE_NODE_NAME, anchor);
    box.setPosition(-w / 2, topY, 0);
    box.getComponent(UITransform)?.setContentSize(w, lay.h);

    const g = box.addComponent(Graphics);
    g.fillColor = FILL;
    g.strokeColor = EDGE;
    g.lineWidth = 2;
    g.roundRect(0, 0, w, lay.h, RADIUS);
    g.fill();
    g.stroke();

    const lb: Label = makeLabel(box, 'Text', FONT_SIZE, TEXT);
    lb.lineHeight = lay.lineH;
    lb.string = lay.lines.join('\n');
    fitLabel(lb, w, lay.h, PAD_X);
    lb.enableWrapText = true;

    shown.set(key, box);
    tween(box)
        .delay(LIFE_HEAD_BUBBLE_SEC)
        .call(() => {
            if (shown.get(key) === box) shown.delete(key);
            if (box.isValid) box.destroy();
        })
        .start();
}

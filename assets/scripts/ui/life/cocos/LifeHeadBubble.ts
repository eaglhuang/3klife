/**
 * LifeHeadBubble — 街上沒開（只有 LifeProtoScene）時，抓放反應的頭上泡泡畫在武將節點上。
 *
 * 街上 overlay 開著時由 StreetQHeadProto 畫，這裡不重複畫（見 StreetBubbleEvents.shouldDrawFallbackBubble）。
 * 同一武將新泡泡取代舊的；LIFE_HEAD_BUBBLE_SEC 秒後移除。找不到節點時不畫（呼叫端已有 toast）。
 */
import { Color, EventTouch, Graphics, Label, Node, sys, Tween, tween, UIOpacity, UITransform } from 'cc';
import { sunBeamDeviceTier } from '../../../core/systems/HallWeather';
import type { CityEmote } from '../LifeCityQHeadModel';
import { paintCityEmote } from './LifeCityEmoteArt';
import { layoutBubble } from '../LifeTextLayout';
import { BUBBLE_MARGIN, placeBubble, placeBubbleClear } from '../LifeBubblePlace';
import type { BubbleRect, BubbleView } from '../LifeBubblePlace';
import { fitLabel, hexToColor, makeLabel, newUiNode } from './LifeUiKit';
import { LifeBubbleNodePool } from '../LifeBubbleNodePool';

export const LIFE_HEAD_BUBBLE_SEC = 2.5;

/** 可選排版限制：maxLines 行數上限（超出加…）；maxWidthFrac 最寬占畫面寬的比例 */
export interface BubbleOpts { maxLines?: number; maxWidthFrac?: number }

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

/** 頭上泡泡節點池（上限 BUBBLE_POOL_MAX；借還邏輯在 LifeBubbleNodePool）。收掉時還池重用，不 destroy。 */
const BUBBLE_POOL_MAX = 32;
const bubblePool = new LifeBubbleNodePool<Node>(() => newUiNode(BUBBLE_NODE_NAME, null), BUBBLE_POOL_MAX, resetBubbleNode);

/** 池的計數（建立總數、借出中、閒置）；單測與除錯用 */
export function lifeHeadBubblePoolStats(): { created: number; inUse: number; free: number } {
    return bubblePool.stats();
}

/** 還池前重設：字、大小、透明度、計時、事件、表情都回到預設，節點分離父層 */
function resetBubbleNode(box: Node): void {
    Tween.stopAllByTarget(box);
    box.off?.(Node.EventType.TOUCH_START);
    box.off?.(Node.EventType.TOUCH_END);
    box.setScale(1, 1, 1);
    box.setPosition(0, 0, 0);
    const op = box.getComponent(UIOpacity);
    if (op) op.opacity = 255;
    box.getComponent(Graphics)?.clear();
    const icon = box.getChildByName('Emote');
    if (icon) icon.active = false;
    box.setParent(null);
    box.active = false;
}

/**
 * 收掉一個泡泡節點：池借出的還池重用；其他（例如路人泡泡）直接 destroy。
 * 同時從畫面夾限清單與各武將的掛載表移除。
 */
function dropBubbleNode(box: Node): void {
    for (let i = painted.length - 1; i >= 0; i--) {
        if (painted[i].box === box) painted.splice(i, 1);
    }
    shown.forEach((v, k) => { if (v === box) shown.delete(k); });
    if (bubblePool.isLent(box)) {
        bubblePool.give(box);
        return;
    }
    if (box.isValid) {
        Tween.stopAllByTarget(box);
        box.destroy();
    }
}

/** 離開大街：所有頭上泡泡收掉，閒置節點銷毀 */
export function clearLifeHeadBubbles(): void {
    bubblePool.lentNodes().forEach((n) => dropBubbleNode(n));
    bubblePool.drainFree((n) => { if (n.isValid) n.destroy(); });
}

/** 同畫面最多幾個泡泡；弱機（沿用大廳特效的效能分級）減半 */
export function bubbleCap(): number {
    const nav = typeof navigator === 'undefined' ? null : navigator;
    const memoryGb: unknown = nav ? Reflect.get(nav, 'deviceMemory') : undefined;
    const tier = sunBeamDeviceTier({
        isMobile: sys?.isMobile === true,
        memoryGb: typeof memoryGb === 'number' ? memoryGb : undefined,
        cores: nav?.hardwareConcurrency,
    });
    return tier === 'off' ? 1 : 2; // off＝弱手機
}

/** zoom＝世界層目前的放大倍率（泡泡反向補償，字不跟著放大）；font＝依畫面大小定的固定字級 */
/** crowd＝街坊與狗佔的框（街的座標），泡泡不蓋住它們 */
export type ScaledView = BubbleView & { zoom?: number; font?: number; crowd?: readonly (BubbleRect & { owner?: Node })[] };

const NO_LIMIT: ScaledView = { l: -1e6, r: 1e6, b: -1e6, t: 1e6 };
let viewProvider: (() => ScaledView) | null = null;
const painted: { anchor: Node; box: Node; rect: BubbleRect }[] = [];

/** 由大街場景提供「畫面上看得到的範圍（街的座標）」；null＝不夾限 */
export function setBubbleView(provider: (() => ScaledView) | null): void {
    viewProvider = provider;
    if (!provider) painted.length = 0;
}

/** 泡泡掛在人身上：人走到畫面邊、或玩家滑街後，每幀把整個泡泡夾回可視範圍（說話的人還看得到時） */
export function keepBubblesInView(): void {
    const view = viewProvider?.();
    if (!view) return;
    for (const p of painted) {
        if (!p.box.isValid || !p.anchor.isValid) continue;
        const ax = p.anchor.position?.x ?? 0;
        if (ax < view.l || ax > view.r) continue;
        const self = p.anchor.scale?.x || 1;
        const x = ax + p.box.position.x * self;
        const nx = Math.max(view.l + BUBBLE_MARGIN, Math.min(view.r - BUBBLE_MARGIN - p.rect.w, x));
        if (Math.abs(nx - x) > 0.5) p.box.setPosition((nx - ax) / self, p.box.position.y, 0);
    }
}

/** 泡泡最寬不超過畫面 */
export function bubbleMaxWidth(maxW: number): number {
    const v: ScaledView = viewProvider?.() ?? NO_LIMIT;
    return Math.min(maxW, (v.r - v.l - BUBBLE_MARGIN * 2) * (v.zoom ?? 1));
}

/** 在 anchor 上建一個圓角泡泡：夾在畫面內、和別人的泡泡一高一低、尾巴指向說話者 */
export function paintBubble(anchor: Node, name: string, w: number, h: number, topY: number, fill: Color, edge: Color, keep = false, pooled = false): Node {
    for (let i = painted.length - 1; i >= 0; i--) {
        const p = painted[i];
        if (p.anchor === anchor || !p.box.isValid || !p.anchor.isValid) painted.splice(i, 1);
    }
    // 超過上限：收掉最舊的
    while (painted.length >= bubbleCap()) {
        const old = painted.shift()!;
        dropBubbleNode(old.box);
    }
    const ax = anchor.position?.x ?? 0;
    const ay = anchor.position?.y ?? 0;
    const view: ScaledView = viewProvider?.() ?? NO_LIMIT;
    // 武將節點與世界層的縮放反向抵消：泡泡畫面尺寸固定，夾限也用縮回後的同一尺寸
    const self = anchor.scale?.x || 1;
    const k = (view.zoom ?? 1) * self;
    const others = painted.map((p) => p.rect);
    const clear = placeBubbleClear(ax, ay + topY, w / k, h / k, view, others,
        (view.crowd ?? []).filter((c) => c.owner !== anchor), ay - topY * 0.35);
    // 擺不下：可點的泡泡照原位置出，其餘這一則不顯示
    const at = clear ?? { ...placeBubble(ax, ay + topY, w / k, h / k, view, others), scale: 1 };
    const s = at.scale;
    const box = pooled ? (bubblePool.take() ?? newUiNode(name, null)) : newUiNode(name, anchor);
    if (pooled) { box.name = name; anchor.addChild(box); box.active = true; }
    box.setPosition((at.x - ax) / self, (at.y - ay) / self, 0);
    box.setScale(s / k, s / k, 1);
    box.getComponent(UITransform)?.setContentSize(w, h);

    const g = box.getComponent(Graphics) ?? box.addComponent(Graphics);
    g.clear();
    g.fillColor = fill;
    g.strokeColor = edge;
    g.lineWidth = 2;
    g.roundRect(0, 0, w, h, RADIUS);
    g.fill();
    g.stroke();
    // 尾巴：泡泡在頭上就往下指，被擠到頭下面就往上指
    const tx = (at.tipX - at.x) * k / s;
    const ty = (at.tipY - at.y) * k / s;
    if (ty < 0 || ty > h) {
        const edgeY = ty < 0 ? 1 : h - 1;
        const base = Math.max(RADIUS + 7, Math.min(w - RADIUS - 7, tx));
        g.moveTo(base - 7, edgeY);
        g.lineTo(tx, ty);
        g.lineTo(base + 7, edgeY);
        g.fill();
    }
    if (!clear && !keep) box.active = false;
    else painted.push({ anchor, box, rect: { x: at.x, y: at.y, w: w * s / k, h: h * s / k } });
    return box;
}

/** 這個武將節點上現在有沒有泡泡（劇情台詞或街上閒聊）：說話時站住 */
export function hasLifeBubble(anchor: Node): boolean {
    return !!anchor.getChildByName?.(BUBBLE_NODE_NAME)?.isValid || !!anchor.getChildByName?.('LifeStoryBubble')?.isValid;
}

/** 畫面上現在有沒有任何頭上泡泡 */
export function anyLifeBubbleShown(): boolean {
    return painted.some((p) => p.box.isValid && p.box.activeInHierarchy !== false);
}

/** 收掉掛在 anchor 上的頭上泡泡與劇情泡泡 */
export function removeLifeBubbles(anchor: Node): void {
    for (const name of [BUBBLE_NODE_NAME, 'LifeStoryBubble']) {
        const node = anchor.getChildByName?.(name);
        if (!node?.isValid) continue;
        dropBubbleNode(node);
    }
}

export function removeLifeHeadBubble(key: string): void {
    const old = shown.get(key);
    if (!old) return;
    shown.delete(key);
    dropBubbleNode(old);
}

/**
 * 在 anchor（武將的頭節點）上方畫一個米白圓角泡泡。
 * @param anchor 武將 view.root；節點已失效就直接略過
 * @param key    武將 id，同 key 的舊泡泡會被取代
 * @param topY   泡泡底邊的 y（相對 anchor 原點，通常是頭高＋一點間距）
 */
export function showLifeHeadBubble(
    anchor: Node | null, key: string, text: string, topY: number, emote?: CityEmote, onTap?: () => void,
    seconds = LIFE_HEAD_BUBBLE_SEC, opts?: BubbleOpts,
): void {
    if (!anchor || !anchor.isValid || !text) return;
    removeLifeHeadBubble(key);
    // 池滿：這一則不顯示（同 key 的舊泡泡已先收掉，會騰出位置）
    if (bubblePool.stats().inUse >= BUBBLE_POOL_MAX) return;

    const font = Math.max(FONT_SIZE, viewProvider?.().font ?? FONT_SIZE);
    const iconW = emote ? Math.round(font * 1.6) : 0;
    let maxW = bubbleMaxWidth(Math.max(MAX_W, font * 9 + PAD_X * 2));
    if (opts?.maxWidthFrac) {
        const v: ScaledView = viewProvider?.() ?? NO_LIMIT;
        maxW = Math.min(maxW, (v.r - v.l) * opts.maxWidthFrac * (v.zoom ?? 1));
    }
    const lay = layoutBubble(text, font, PAD_X, MIN_W, maxW - iconW, opts?.maxLines);
    const w = lay.w + iconW;
    const box = paintBubble(anchor, BUBBLE_NODE_NAME, w, lay.h, topY, FILL, EDGE, !!onTap, true);

    const lb: Label = box.getChildByName('Text')?.getComponent(Label) ?? makeLabel(box, 'Text', font, TEXT);
    lb.node.active = true;
    lb.fontSize = font;
    lb.lineHeight = lay.lineH;
    lb.color = TEXT;
    lb.string = lay.lines.join('\n');
    fitLabel(lb, lay.w, lay.h, PAD_X);
    lb.enableWrapText = true;
    if (emote) {
        lb.node.setPosition(iconW + PAD_X, 0, 0);
        const icon = box.getChildByName('Emote') ?? newUiNode('Emote', box);
        icon.active = true;
        icon.setPosition(PAD_X / 2 + iconW / 2, lay.h / 2, 0);
        paintCityEmote(icon.getComponent(Graphics) ?? icon.addComponent(Graphics), emote, font * 0.6);
    }
    if (onTap) {
        box.on?.(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
        box.on?.(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; onTap(); });
    }

    shown.set(key, box);
    tween(box)
        .delay(seconds)
        .call(() => dropBubbleNode(box))
        .start();
}

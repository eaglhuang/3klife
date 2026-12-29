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
import { BUBBLE_MARGIN, chatterBubbleMaxW, placeBubble, placeBubbleClear } from '../LifeBubblePlace';
import type { BubbleRect, BubbleView } from '../LifeBubblePlace';
import { PageNodePool } from '../../core/PageNodePool';
import { fitLabel, hexToColor, makeLabel, newUiNode } from './LifeUiKit';

export const LIFE_HEAD_BUBBLE_SEC = 2.5;

/** 可選排版限制：maxLines 行數上限（超出加…）；maxWidthFrac 最寬占畫面寬的比例 */
export interface BubbleOpts { maxLines?: number; maxWidthFrac?: number; /** 最寬（螢幕 px）；字級不縮，放不下一個字時取能放下的最小寬 */ maxWidthPx?: number }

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

/** 頭上泡泡重用：閒聊、招呼一直冒，不每次新建節點 */
const bubblePool = new PageNodePool(() => newUiNode(BUBBLE_NODE_NAME, null));

/** 收掉一個泡泡：池裡的歸還，其他（劇情泡泡）照舊銷毀；同時清掉指向它的紀錄 */
function discardBubble(box: Node): void {
    for (let i = painted.length - 1; i >= 0; i--) if (painted[i].box === box) painted.splice(i, 1);
    dropBig(box);
    shown.forEach((value, key) => { if (value === box) shown.delete(key); });
    if (bubblePool.owns(box)) { bubblePool.release(box); pumpBubbleQueue(); return; }
    Tween.stopAllByTarget(box);
    if (box.isValid) { box.removeFromParent(); box.destroy(); }
    pumpBubbleQueue();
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

/** 街上大對白（帶 maxWidthFrac）：同一區一次一個；擋住的排隊；「好感」等浮字等它收掉（有保底時間，不會永遠不出） */
const bigBoxes: { key: string; box: Node }[] = [];
const bubbleQueue: { key: string; anchor: Node; rect: BubbleRect; run: () => void }[] = [];
const CLEAR_WAIT_MAX_MS = 4000;
let pumping = false;

/** 矩形是否與任一框重疊（只是邊碰邊不算） */
export function bubbleRectHitsAny(r: BubbleRect, rects: readonly BubbleRect[]): boolean {
    return rects.some((o) => r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h);
}

/** 佇列裡取下一則能出的（活著、且不與畫面上對白重疊）；沒有回 -1，留在佇列 */
export function pickNextFreeBubble(queue: readonly { rect: BubbleRect; alive: boolean }[], busy: readonly BubbleRect[]): number {
    for (let i = 0; i < queue.length; i++) {
        if (queue[i].alive && !bubbleRectHitsAny(queue[i].rect, busy)) return i;
    }
    return -1;
}

/** 泡泡還活著：節點沒銷毀、也沒被關掉 */
export function isLiveBubble(box: { isValid: boolean; activeInHierarchy?: boolean }): boolean {
    return box.isValid && box.activeInHierarchy !== false;
}

/** 從佇列拿掉符合 key 或 anchor 的項，其他留著（回新陣列） */
export function dropQueuedBubbles<T extends { key: string; anchor: unknown }>(queue: readonly T[], match: { key?: string; anchor?: unknown }): T[] {
    return queue.filter((q) => !((match.key !== undefined && q.key === match.key) || (match.anchor !== undefined && q.anchor === match.anchor)));
}

/** 畫面上還有沒有活的大對白、或還有排隊且 anchor 還活著 */
export function bigBubbleBusy(boxes: readonly { box: { isValid: boolean; activeInHierarchy?: boolean } }[], queue: readonly { anchor: { isValid: boolean } }[]): boolean {
    return boxes.some((b) => isLiveBubble(b.box)) || queue.some((q) => q.anchor.isValid);
}

/** 活著的大對白框（排除 exceptKey 那則自己的舊框，免得同 key 被自己擋住） */
export function liveBusyRects(entries: readonly { key: string; box: { isValid: boolean; activeInHierarchy?: boolean }; rect: BubbleRect | null }[], exceptKey?: string): BubbleRect[] {
    const out: BubbleRect[] = [];
    for (const e of entries) {
        if (e.key === exceptKey || e.rect === null || !isLiveBubble(e.box)) continue;
        out.push(e.rect);
    }
    return out;
}

/** 大對白在父層座標的框：以武將為中心、泡泡底邊在 topY */
function bigCandRect(anchor: Node, topY: number, w: number, h: number): BubbleRect {
    return { x: (anchor.position?.x ?? 0) - w / 2, y: (anchor.position?.y ?? 0) + topY, w, h };
}

function rectOfBox(box: Node): BubbleRect | null {
    const p = painted.find((v) => v.box === box);
    return p ? p.rect : null;
}

/** 畫面上現在的大對白框（exceptKey 那則不算） */
function busyBigRects(exceptKey?: string): BubbleRect[] {
    return liveBusyRects(bigBoxes.map((e) => ({ key: e.key, box: e.box, rect: rectOfBox(e.box) })), exceptKey);
}

/** 清掉已失效的大對白與排隊（節點被換場景、角色銷毀時不會經過 discardBubble） */
function pruneBig(): void {
    for (let i = bigBoxes.length - 1; i >= 0; i--) if (!isLiveBubble(bigBoxes[i].box)) bigBoxes.splice(i, 1);
    const kept = bubbleQueue.filter((q) => q.anchor.isValid);
    bubbleQueue.length = 0;
    bubbleQueue.push(...kept);
}

function dropBig(box: Node): void {
    const i = bigBoxes.findIndex((e) => e.box === box);
    if (i >= 0) bigBoxes.splice(i, 1);
}

function dropQueued(match: { key?: string; anchor?: Node }): void {
    const kept = dropQueuedBubbles(bubbleQueue, match);
    bubbleQueue.length = 0;
    bubbleQueue.push(...kept);
}

/** 有大對白在畫或還在排隊：浮字要等 */
function bigBusy(): boolean {
    pruneBig();
    return bigBubbleBusy(bigBoxes, bubbleQueue);
}

/** 對白收掉後：依序放出排隊的；全部收完就叫等候中的浮字 */
function pumpBubbleQueue(): void {
    if (pumping) return;
    pumping = true;
    try {
        for (;;) {
            pruneBig();
            const items = bubbleQueue.map((q) => ({ rect: q.rect, alive: q.anchor.isValid }));
            const i = pickNextFreeBubble(items, busyBigRects());
            if (i < 0) break;
            const q = bubbleQueue.splice(i, 1)[0];
            q.run();
        }
    } finally {
        pumping = false;
    }
    if (!bigBusy()) flushClearWaiters();
}

function flushClearWaiters(): void {
    clearWaiters.flush();
}

/** 等「大對白收掉」的回呼：收完叫一次，最多等 maxWaitMs 也叫一次；cancel 後一律丟掉、timer 清掉 */
export class BubbleClearWaiters {
    private list: { cb: () => void; timer: unknown }[] = [];

    public constructor(
        private readonly set: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms),
        private readonly clear: (timer: unknown) => void = (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
    ) {}

    public add(cb: () => void, maxWaitMs: number): void {
        const w: { cb: () => void; timer: unknown } = { cb, timer: null };
        this.list.push(w);
        w.timer = this.set(() => {
            const i = this.list.indexOf(w);
            if (i < 0) return;
            this.list.splice(i, 1);
            w.cb();
        }, maxWaitMs);
    }

    public flush(): void {
        for (const w of this.list.splice(0)) { this.clear(w.timer); w.cb(); }
    }

    public cancel(): void {
        for (const w of this.list.splice(0)) this.clear(w.timer);
    }
}

const clearWaiters = new BubbleClearWaiters();

/** 大對白都收掉了才叫 cb（浮字用）；還有就排著，最多等 maxWaitMs 就照樣叫一次 */
export function whenLifeBubblesClear(cb: () => void, maxWaitMs = CLEAR_WAIT_MAX_MS): void {
    if (!bigBusy()) { cb(); return; }
    clearWaiters.add(cb, maxWaitMs);
}

/** 離開大街／場景拆掉：等待中的浮字與排隊中的對白直接丟掉 */
export function cancelLifeBubbleWaiters(): void {
    clearWaiters.cancel();
    bubbleQueue.length = 0;
    bigBoxes.length = 0;
}

/** 由大街場景提供「畫面上看得到的範圍（街的座標）」；null＝不夾限 */
export function setBubbleView(provider: (() => ScaledView) | null): void {
    viewProvider = provider;
    // 離開大街：泡泡池一併清掉
    if (!provider) { cancelLifeBubbleWaiters(); painted.length = 0; shown.clear(); bubblePool.clear(); }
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
export function paintBubble(
    anchor: Node, name: string, w: number, h: number, topY: number, fill: Color, edge: Color, keep = false, reuse?: Node,
): Node {
    for (let i = painted.length - 1; i >= 0; i--) {
        const p = painted[i];
        if (p.anchor === anchor || !p.box.isValid || !p.anchor.isValid) painted.splice(i, 1);
    }
    // 超過上限：收掉最舊的
    while (painted.length >= bubbleCap()) {
        discardBubble(painted.shift()!.box);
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
    const box = reuse ?? newUiNode(name, anchor);
    box.setPosition((at.x - ax) / self, (at.y - ay) / self, 0);
    if (k !== 1 || s !== 1) box.setScale(s / k, s / k, 1);
    box.getComponent(UITransform)?.setContentSize(w, h);

    const g = box.getComponent(Graphics) ?? box.addComponent(Graphics);
    g.clear?.();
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
    dropQueued({ anchor });
    for (const name of [BUBBLE_NODE_NAME, 'LifeStoryBubble']) {
        const node = anchor.getChildByName?.(name);
        if (node?.isValid) discardBubble(node);
    }
}

export function removeLifeHeadBubble(key: string): void {
    dropQueued({ key });
    for (const e of bigBoxes.filter((x) => x.key === key)) discardBubble(e.box);
    const old = shown.get(key);
    if (old) discardBubble(old);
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

    const font = Math.max(FONT_SIZE, viewProvider?.().font ?? FONT_SIZE);
    const iconW = emote ? Math.round(font * 1.6) : 0;
    let maxW = bubbleMaxWidth(Math.max(MAX_W, font * 9 + PAD_X * 2));
    if (opts?.maxWidthFrac) {
        const v: ScaledView = viewProvider?.() ?? NO_LIMIT;
        maxW = Math.min(maxW, (v.r - v.l) * opts.maxWidthFrac * (v.zoom ?? 1));
    }
    if (opts?.maxWidthPx) maxW = Math.min(maxW, chatterBubbleMaxW(opts.maxWidthPx, font + PAD_X * 2 + iconW, 0));
    const lay = layoutBubble(text, font, PAD_X, MIN_W, maxW - iconW, opts?.maxLines);
    const w = lay.w + iconW;
    if (opts?.maxWidthFrac) {
        const rect = bigCandRect(anchor, topY, w, lay.h);
        if (bubbleRectHitsAny(rect, busyBigRects())) {
            for (let i = bubbleQueue.length - 1; i >= 0; i--) if (bubbleQueue[i].key === key) bubbleQueue.splice(i, 1);
            bubbleQueue.push({ key, anchor, rect, run: () => showLifeHeadBubble(anchor, key, text, topY, emote, onTap, seconds, opts) });
            return;
        }
    }
    const box = paintBubble(anchor, BUBBLE_NODE_NAME, w, lay.h, topY, FILL, EDGE, !!onTap, bubblePool.acquire(anchor));

    const lb: Label = box.getChildByName('Text')?.getComponent(Label) ?? makeLabel(box, 'Text', font, TEXT);
    lb.fontSize = font;
    lb.overflow = Label.Overflow.SHRINK;
    lb.lineHeight = lay.lineH;
    lb.color = TEXT;
    lb.string = lay.lines.join('\n');
    fitLabel(lb, lay.w, lay.h, PAD_X);
    lb.enableWrapText = true;
    const oldIcon = box.getChildByName('Emote');
    if (oldIcon) oldIcon.active = !!emote;
    if (emote) {
        lb.node.setPosition(iconW + PAD_X, 0, 0);
        const icon = oldIcon ?? newUiNode('Emote', box);
        icon.setPosition(PAD_X / 2 + iconW / 2, lay.h / 2, 0);
        const ink = icon.getComponent(Graphics) ?? icon.addComponent(Graphics);
        ink.clear?.();
        paintCityEmote(ink, emote, font * 0.6);
    }
    if (onTap) {
        box.on?.(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
        box.on?.(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; onTap(); });
    }

    shown.set(key, box);
    if (opts?.maxWidthFrac && box.active) bigBoxes.push({ key, box });
    tween(box)
        .delay(seconds)
        .call(() => discardBubble(box))
        .start();
}

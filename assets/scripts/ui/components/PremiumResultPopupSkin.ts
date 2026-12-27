// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605)；尊爵外觀（樣稿甲）
/**
 * PremiumResultPopupSkin — 橫屏戰果彈窗（勝利、敗北、平手）的尊爵外觀。
 * 只管外觀：版位、事件與文字仍是原本的節點；共用元件載不到時保留原本畫面。
 */
import { Color, Graphics, Label, Node, Sprite, SpriteFrame, sys, Tween, tween, UITransform, view } from 'cc';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';
import { currentScreenCssScale } from '../core/ReadableText';
import { layoutMaterialSprite, type MaterialRegion } from '../core/MaterialPlateLogic';
import { dressPremiumFrame, dressPremiumPlate, hidePremiumBackground } from '../core/PremiumPageSkin';
import { PremiumKit, premiumSprite } from './PremiumKit';
import { PremiumProgressBar } from './PremiumProgressBar';

const PANEL = 'PremiumPanel';
const BAR = 'PremiumBar';
const BOARD = 'PremiumBoard';
/** 字的下限（螢幕 CSS px） */
const MIN_FONT_CSS_PX = 11;

/** 寶藍面板底色（與直屏戰果頁同一組）：card 是整張結算卡、panel 是裡面的區塊 */
export const RESULT_POPUP_FILL = { card: '#10305f', panel: '#1f4a94' } as const;

function hex(value: string): Color {
    const n = parseInt(value.slice(1), 16);
    return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, 255);
}

/** 放在一個沒有 UITransform 的節點底下，父層 Layout 不會排到它 */
function artUnder(host: Node, name: string): Node {
    let holder = host.getChildByName(name);
    if (!holder) {
        holder = new Node(name);
        holder.layer = host.layer;
        holder.parent = host;
    }
    let art = holder.getChildByName('Art');
    if (!art) {
        art = new Node('Art');
        art.layer = host.layer;
        art.parent = holder;
        art.addComponent(UITransform);
    }
    return art;
}

/** 尺寸改變（轉向、明細收合）後要重套 */
function keepDressed(node: Node, dress: () => void): void {
    node.on(Node.EventType.SIZE_CHANGED, dress);
    dress();
}

function paintPanel(node: Node, fill: string, framed: boolean): void {
    const size = node.getComponent(UITransform);
    if (!size || !node.isValid) return;
    hidePremiumBackground(node);
    const art = artUnder(node, PANEL);
    art.parent?.setSiblingIndex(0);
    art.getComponent(UITransform)!.setContentSize(size.width, size.height);
    art.setPosition(size.width * (0.5 - size.anchorX), size.height * (0.5 - size.anchorY), 0);
    const g = art.getComponent(Graphics) ?? art.addComponent(Graphics);
    g.clear();
    g.fillColor = hex(fill);
    g.roundRect(-size.width / 2, -size.height / 2, size.width, size.height, 16);
    g.fill();
    if (framed) void dressPremiumFrame(node);
}

/** Nine-slice sapphire board with the gilt rim (baked panel atlas); it replaces the drawn fill and frame. */
function boardPanel(node: Node, frame: SpriteFrame, region: MaterialRegion, unit: number): void {
    const size = node.getComponent(UITransform);
    if (!size || !node.isValid) return;
    hidePremiumBackground(node);
    const art = artUnder(node, BOARD);
    art.parent?.setSiblingIndex(0);
    const sprite = premiumSprite(art, 'Sprite');
    sprite.type = Sprite.Type.SLICED;
    sprite.spriteFrame = frame;
    const layout = layoutMaterialSprite(region, size.width, size.height, unit);
    sprite.node.getComponent(UITransform)!.setContentSize(layout.width, layout.height);
    sprite.node.setScale(layout.scale, layout.scale, 1);
    sprite.node.setPosition(layout.x, layout.y, 0);
    art.setPosition(size.width * (0.5 - size.anchorX), size.height * (0.5 - size.anchorY), 0);
}

/**
 * framed＝金鈦寶藍九宮格板（素材載不到就退回寶藍底＋共用金框）；
 * framed=false 只鋪底（小格子）
 */
export async function dressResultPanel(node: Node | null | undefined, fill: string, framed = true, zoom: () => number = () => 1): Promise<void> {
    if (!node) return;
    const kit = await PremiumKit.load();
    if (!kit || !node.isValid) return;
    const region = framed ? kit.material?.('titan')?.regions?.panel : undefined;
    const frame = region ? await kit.materialFrame('titan', 'panel', 'normal') : null;
    if (!node.isValid) return;
    if (region && frame) {
        const pxPerCss = kit.manifest.kit.texturePxPerCssPx;
        // A scaled card scales its rim too: the unit divides that out.
        keepDressed(node, () => boardPanel(node, frame, region, 1 / (pxPerCss * currentScreenCssScale() * zoom())));
    } else {
        keepDressed(node, () => paintPanel(node, fill, framed));
    }
}

/** 共用按鈕材質；原本的深金風底圖與按鈕換圖關掉，點擊事件不動 */
export function dressResultButton(node: Node | null | undefined, kind: 'primary' | 'secondary'): void {
    if (!node) return;
    keepDressed(node, () => { void dressPremiumPlate(node, kind); });
}

/** 經驗條換共用進度條；軌道節點留著量尺寸 */
export async function dressResultBar(track: Node | null | undefined, fill: Node | null | undefined, ratio: number): Promise<void> {
    if (!track || !(await PremiumKit.load()) || !track.isValid) return;
    const size = track.getComponent(UITransform);
    if (!size) return;
    hidePremiumBackground(track);
    if (fill?.isValid) hidePremiumBackground(fill);
    const art = artUnder(track, BAR);
    PremiumProgressBar.attach(art, { ratio, fill: 'gold', width: size.width, height: size.height });
}

/** 把卡片裡太小的字放大到下限（812x375 時版面原字級只剩 8～10px）；會自動換行增高的字不動 */
export function raiseResultFonts(root: Node | null | undefined): void {
    if (!root) return;
    const min = Math.ceil(MIN_FONT_CSS_PX / currentScreenCssScale());
    for (const label of root.getComponentsInChildren?.(Label) ?? []) {
        if (label.fontSize >= min || label.overflow === Label.Overflow.RESIZE_HEIGHT) continue;
        label.fontSize = min;
        label.lineHeight = Math.ceil(min * 1.1);
        label.overflow = Label.Overflow.SHRINK;
    }
}

/** 跳數字中途的字串：只動第一段數字，前後文字照舊 */
export function countUpText(text: string, p: number, from = 0): string {
    const k = Math.min(1, Math.max(0, p));
    return text.replace(/\d[\d,]*/, (m) => {
        const value = Math.round(from + (Number(m.replace(/,/g, '')) - from) * k);
        return m.includes(',') ? value.toLocaleString('en-US') : String(value);
    });
}

const counting = new WeakMap<Label, { p: number }>();

/** 數字從 from（預設 0）跳到定值；沒有數字的字串不動。重呼叫會先停掉上一輪 */
export function countUpLabel(label: Label | null | undefined, sec = 0.8, from = 0): void {
    if (!label) return;
    const last = counting.get(label);
    if (last) Tween.stopAllByTarget(last);
    const full = label.string;
    if (!/\d/.test(full)) return;
    const state = { p: 0 };
    counting.set(label, state);
    label.string = countUpText(full, 0, from);
    let shown = label.string;
    const write = (): void => {
        // 期間別人改過這行字（結算資料更新）就讓給新字
        if (!label.isValid || label.string !== shown) { Tween.stopAllByTarget(state); return; }
        shown = countUpText(full, state.p, from);
        label.string = shown;
    };
    tween(state).to(sec, { p: 1 }, { onUpdate: write }).call(() => { state.p = 1; write(); }).start();
}

const RAYS = 'PremiumRays';
const RAY_COUNT = 12;

/** 立繪背後的放射金光；still＝減少動態時不轉 */
export function showResultRays(host: Node | null | undefined, still: boolean): void {
    const size = host?.getComponent(UITransform);
    if (!host || !size) return;
    const art = artUnder(host, RAYS);
    art.parent?.setSiblingIndex(0);
    art.setPosition(size.width * (0.5 - size.anchorX), size.height * (0.5 - size.anchorY), 0);
    const g = art.getComponent(Graphics) ?? art.addComponent(Graphics);
    const radius = Math.min(size.width, size.height) * 0.62;
    g.clear();
    g.fillColor = new Color(255, 214, 110, 46);
    for (let i = 0; i < RAY_COUNT; i++) {
        const a = (i * Math.PI * 2) / RAY_COUNT;
        const half = Math.PI / RAY_COUNT / 2;
        g.moveTo(0, 0);
        g.lineTo(Math.cos(a - half) * radius, Math.sin(a - half) * radius);
        g.lineTo(Math.cos(a + half) * radius, Math.sin(a + half) * radius);
        g.close();
    }
    g.fill();
    Tween.stopAllByTarget(art);
    art.angle = 0;
    if (!still) tween(art).by(24, { angle: 360 }).repeatForever().start();
}

/** 置中的卡片要縮多少才完全落在安全區內（不放大） */
export function resultSafeScale(
    visible: { width: number; height: number },
    card: { width: number; height: number },
    insets: { left: number; right: number; top: number; bottom: number },
): number {
    if (!(card.width > 0) || !(card.height > 0)) return 1;
    const width = visible.width - 2 * Math.max(insets.left, insets.right);
    const height = visible.height - 2 * Math.max(insets.top, insets.bottom);
    return Math.max(0.5, Math.min(1, width / card.width, height / card.height));
}

/** iPhone 瀏海與 Home 條：整張結算卡縮進安全區 */
export function fitResultCardToSafeArea(card: Node | null | undefined): void {
    const size = card?.getComponent(UITransform);
    if (!card || !size) return;
    const visible = view.getVisibleSize();
    const k = resultSafeScale(visible, size, computeSafeInsets(visible, sys.getSafeAreaRect?.() ?? null));
    card.setScale(k, k, 1);
}

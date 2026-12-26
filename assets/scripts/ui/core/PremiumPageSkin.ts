// @spec-source → 見 docs/cross-reference-index.md
/**
 * PremiumPageSkin — dresses existing screen nodes with the premium UI kit.
 * Appearance only: the host node keeps its events, Button component and texts.
 * The art lives under a holder node without UITransform, so a parent cc.Layout ignores it.
 */
import { Button, Graphics, Label, Node, Sprite, UITransform, Widget } from 'cc';
import { PremiumButton } from '../components/PremiumButton';
import { PremiumFrame } from '../components/PremiumFrame';
import { PremiumKit } from '../components/PremiumKit';
import { GradientBackground } from '../components/GradientBackground';
import { RoundedRectBackground } from '../components/RoundedRectBackground';
import { ShadowBackground } from '../components/ShadowBackground';
import { SolidBackground } from '../components/SolidBackground';
import { currentScreenCssScale } from './ReadableText';
import { raiseFont, type FontMemory } from '../../shared/ReadableFontSize';
import { premiumPlateFit, PremiumButtonKind } from './PremiumKitLogic';
import { GACHA_NODES } from './GachaScreenNodes';

const HOLDER = 'PremiumHolder';
const ART = 'PremiumArt';

export interface PremiumPlateOptions {
    disabled?: boolean;
    /** false = no light sweep. */
    sheen?: boolean;
}

/** Hide the flat background drawn by the node itself (children are not touched). */
export function hidePremiumBackground(node: Node): void {
    for (const part of [
        node.getComponent(Sprite), node.getComponent(SolidBackground), node.getComponent(ShadowBackground),
        node.getComponent(RoundedRectBackground), node.getComponent(GradientBackground), node.getComponent(Graphics),
    ]) {
        if (part) part.enabled = false;
    }
}

function artUnder(parent: Node, name: string): Node {
    let holder = parent.getChildByName(name);
    if (!holder) {
        holder = new Node(name);
        holder.layer = parent.layer;
        holder.parent = parent;
    }
    let art = holder.getChildByName(ART);
    if (!art) {
        art = new Node(ART);
        art.layer = parent.layer;
        art.parent = holder;
        art.addComponent(UITransform);
    }
    return art;
}

function attachPlate(art: Node, kind: PremiumButtonKind, width: number, height: number, disabled: boolean, sheen = true): PremiumButton {
    const fit = premiumPlateFit(width, height, currentScreenCssScale());
    art.setScale(fit.scale, fit.scale, 1);
    return PremiumButton.attach(art, { kind, width: fit.width, height: fit.height, disabled, sheen, interactive: false });
}

const heldHosts = new WeakSet<Node>();

/** The art takes no touches itself; follow the host's so the light stops while pressed. */
function holdSheenWhilePressed(host: Node, plate: PremiumButton): void {
    // Only nodes that already take touches: a new listener would start swallowing them.
    if (heldHosts.has(host) || !(host.getComponent(Button) || host.hasEventListener(Node.EventType.TOUCH_END))) return;
    heldHosts.add(host);
    const hold = (held: boolean) => () => { if (plate.isValid) plate.setSheenHeld(held); };
    host.on(Node.EventType.TOUCH_START, hold(true));
    host.on(Node.EventType.TOUCH_END, hold(false));
    host.on(Node.EventType.TOUCH_CANCEL, hold(false));
}

const fontMemory = new WeakMap<Label, FontMemory>();

async function styleLabels(labels: Label[], slot: string, minFontCss: number): Promise<void> {
    const kit = await PremiumKit.load();
    if (!kit) return;
    const minFont = Math.ceil(minFontCss / currentScreenCssScale());
    for (const label of labels) {
        if (!label.isValid) continue;
        kit.styleLabel(label, slot);
        fontMemory.set(label, raiseFont(label, fontMemory.get(label), minFont));
    }
}

/** Own labels of a button, leaving out the empty captions of premium art. */
function labelsOf(node: Node): Label[] {
    const own = node.getComponent(Label);
    const found = own ? [own] : [];
    for (const child of node.children) {
        // A child with its own plate keeps that plate's label style.
        const skipped = child.name === HOLDER || child.name.startsWith(`${HOLDER}_`) || !!child.getChildByName(HOLDER);
        if (!skipped) found.push(...labelsOf(child));
    }
    return found;
}

function sizeOf(node: Node): UITransform | null {
    node.getComponent(Widget)?.updateAlignment();
    return node.getComponent(UITransform);
}

/** Plate filling `node`, behind its children. */
export async function dressPremiumPlate(node: Node | null, kind: PremiumButtonKind, options: PremiumPlateOptions = {}): Promise<void> {
    // Without the kit the node keeps its old background.
    if (!node || !(await PremiumKit.load()) || !node.isValid) return;
    const size = sizeOf(node);
    if (!size) return;
    hidePremiumBackground(node);
    const art = artUnder(node, HOLDER);
    art.parent?.setSiblingIndex(0);
    holdSheenWhilePressed(node, attachPlate(art, kind, size.width, size.height, !!options.disabled, options.sheen !== false));
    await styleLabels(labelsOf(node), `premium.text.${kind}`, 14);
}

/** Price plate behind a text node: a label draws before its children, so the plate is a sibling. */
export async function dressPremiumPriceUnder(label: Node | null, width: number): Promise<void> {
    if (!label?.parent || !(await PremiumKit.load()) || !label.isValid || !label.parent) return;
    const size = sizeOf(label);
    if (!size) return;
    const name = `${HOLDER}_${label.name}`;
    const art = artUnder(label.parent, name);
    const holder = art.parent;
    if (!holder) return;
    holder.active = label.active;
    holder.setPosition(label.position);
    // Above the parent's other decorations, below the text.
    if (holder.getSiblingIndex() > label.getSiblingIndex()) holder.setSiblingIndex(label.getSiblingIndex());
    attachPlate(art, 'price', width, size.height + 8, false);
    await styleLabels(labelsOf(label), 'premium.text.price', 14);
}

/** Gold frame over `node`; decoration only, it takes no touches. */
export async function dressPremiumFrame(node: Node | null): Promise<void> {
    if (!node || !(await PremiumKit.load()) || !node.isValid) return;
    const size = sizeOf(node);
    if (!size) return;
    const art = artUnder(node, HOLDER + '_Frame');
    art.parent?.setSiblingIndex(node.children.length - 1);
    PremiumFrame.attach(art, { width: size.width, height: size.height });
}

/** Gacha page: draw buttons, pool arrows, cost plates and the banner frame. Safe to call again. */
export async function dressGachaPage(root: Node, getNode: (name: string) => Node | null): Promise<void> {
    const merc = root.getChildByName('MercenaryPoolPanel');
    await Promise.all([
        dressPremiumPlate(root.getChildByName('GachaReturnToLobby'), 'secondary'),
        dressPremiumPlate(root.getChildByName('GachaMercenaryEntry'), 'secondary'),
        dressPremiumPlate(merc?.getChildByName('MercenaryPoolBack') ?? null, 'secondary'),
        dressPremiumPlate(getNode(GACHA_NODES.pullSingle), 'secondary'),
        dressPremiumPlate(getNode(GACHA_NODES.pullTen), 'primary'),
        dressPremiumPlate(getNode(GACHA_NODES.goldSummon), 'secondary'),
        dressPremiumPlate(getNode(GACHA_NODES.ticketSummon), 'secondary'),
        dressPremiumPlate(getNode(GACHA_NODES.history), 'secondary'),
        dressPremiumPlate(getNode(GACHA_NODES.poolPrev), 'secondary'),
        dressPremiumPlate(getNode(GACHA_NODES.poolNext), 'secondary'),
        dressPremiumFrame(getNode('GachaDs3_div_1')),
    ]);
    // The pity title sits on the dark backdrop: the pool tint (purple, etc.) is unreadable there.
    const pityTitle = getNode(GACHA_NODES.pityTitle);
    if (pityTitle) await styleLabels(labelsOf(pityTitle), 'premium.text.progress', 14);
    // Cost rows sit inside the pull buttons, so they are dressed after the button label style.
    for (const cost of [GACHA_NODES.pullSingleCost, GACHA_NODES.pullTenCost]) {
        await dressPremiumPlate(getNode(cost)?.parent ?? null, 'price');
    }
}

/** Portrait shop: category tabs, price plates, buy buttons and frames. Call after the view is applied. */
export async function dressShopChoosePage(
    getNode: (name: string) => Node | null, isEnabled: (name: string) => boolean, tabs: number, tiles: number,
): Promise<void> {
    const jobs: Promise<void>[] = [
        dressPremiumPlate(getNode('BtnShopBack'), 'secondary', { disabled: !isEnabled('btnShopBack') }),
        dressPremiumPlate(getNode('BtnShopBuy'), 'primary', { disabled: !isEnabled('btnShopBuy') }),
        dressPremiumPlate(getNode('BtnShopYes'), 'primary'),
        dressPremiumPlate(getNode('BtnShopNo'), 'secondary'),
        dressPremiumFrame(getNode('ShopDetail')),
        dressPremiumFrame(getNode('ShopModal')),
    ];
    for (let i = 0; i < tabs; i++) {
        // The selection overlay still tracks the current tab; only its flat art is replaced.
        const overlay = getNode(`ShopTabSel${i}`);
        if (overlay) hidePremiumBackground(overlay);
        jobs.push(dressPremiumPlate(getNode(`BtnShopTab${i}`), overlay?.active ? 'primary' : 'secondary', { sheen: false }));
    }
    for (let i = 0; i < tiles; i++) jobs.push(dressPremiumPriceUnder(getNode(`ShopTilePrice${i}`), 300));
    await Promise.all(jobs);
}

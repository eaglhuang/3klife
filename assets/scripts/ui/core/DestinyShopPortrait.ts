// @spec-source → 轉蛋系統 §E #7 天命商店（直屏版）
/**
 * DestinyShopPortrait — dresses destiny-shop-main.portrait after the controller view is applied.
 * Does nothing on the landscape layout (it has no DshopArt node).
 */
import { Button, Label, Node, Widget } from 'cc';
import { PremiumProgressBar } from '../components/PremiumProgressBar';
import type { DestinyShopController } from './DestinyShopController';
import { borrowGeneralAvatar, borrowGeneralPortrait } from './GeneralAvatarLoader';
import { borrowInto, dropBorrow } from './AvatarBorrows';
import { paintPortraitBackdrop, paintPortraitBox, portraitSafeInsets, showContainedArt } from './PortraitPageKit';
import { dressPremiumPlate } from './PremiumPageSkin';
import type { PremiumButtonKind } from './PremiumKitLogic';
import type { UITemplateBinder } from './UITemplateBinder';

/** Widget offsets as authored, so the safe-area inset is never added twice. */
const authoredOffsets = new WeakMap<Node, number>();
/** Latest requested art per node; a slower earlier load must not win. */
const artRequests = new WeakMap<Node, string>();

function inset(node: Node | null | undefined, edge: 'top' | 'bottom', by: number): void {
    const widget = node?.getComponent(Widget);
    if (!node || !widget) return;
    const base = authoredOffsets.get(node) ?? widget[edge];
    authoredOffsets.set(node, base);
    widget[edge] = base + by;
    widget.updateAlignment();
}

async function plate(node: Node | null | undefined, kind: PremiumButtonKind, fontSize: number): Promise<void> {
    if (!node) return;
    await dressPremiumPlate(node, kind, { disabled: node.getComponent(Button)?.interactable === false });
    for (const child of node.children) {
        const label = child.getComponent(Label);
        if (label) {
            label.fontSize = fontSize;
            label.lineHeight = Math.ceil(fontSize * 1.15);
        }
    }
}

async function art(node: Node | null | undefined, id: string | null, borrow: typeof borrowGeneralPortrait): Promise<void> {
    if (!node) return;
    artRequests.set(node, id ?? '');
    if (!id) dropBorrow(node);
    const frame = id ? await borrowInto(node, () => borrow(id)) : null;
    if (node.isValid && artRequests.get(node) === (id ?? '')) showContainedArt(node, frame);
}

/** 關店：還掉大立繪（節點只是隱藏、不會銷毀）；下次開店照常重借 */
export function releaseDestinyShopArt(binder: UITemplateBinder): void {
    const node = binder.getNode('DshopArt') ?? null;
    if (!node) return;
    void art(node, null, borrowGeneralPortrait);
}

export async function dressDestinyShopPortrait(binder: UITemplateBinder, shop: DestinyShopController): Promise<void> {
    const get = (name: string): Node | null => binder.getNode(name) ?? null;
    const portrait = get('DshopArt');
    if (!portrait) return;

    const safe = portraitSafeInsets();
    inset(get('DshopTitle'), 'top', safe.top);
    inset(get('BtnCloseDestiny'), 'top', safe.top);
    inset(portrait, 'top', safe.top);
    for (const name of ['DshopNotice', 'BtnExchangeDestiny']) inset(get(name), 'bottom', safe.bottom);

    const backdrop = get('DestinyShopBackdrop');
    if (backdrop) paintPortraitBackdrop(backdrop);
    for (const name of ['DshopTargetBox', 'DshopQuotaBox']) {
        const box = get(name);
        if (box) paintPortraitBox(box);
    }

    const { ratio, lines, hidden } = shop.progress();
    binder.setTexts({ dshopCredits: lines[0], DshopQuota: lines[1] });
    const quota = get('DshopQuotaBox');
    if (quota) quota.active = !hidden;
    const bar = get('DshopBar');
    if (bar) {
        bar.active = !hidden;
        if (!hidden) PremiumProgressBar.attach(bar, { ratio, width: 900, height: 48 });
    }

    const id = shop.targetId;
    await Promise.all([
        art(portrait, id, borrowGeneralPortrait),
        art(get('DshopAvatar'), id, borrowGeneralAvatar),
        plate(get('BtnCloseDestiny'), 'secondary', 64),
        plate(get('BtnPrevDestiny'), 'secondary', 90),
        plate(get('BtnNextDestiny'), 'secondary', 90),
        plate(get('BtnExchangeDestiny'), 'primary', 60),
    ]);
}

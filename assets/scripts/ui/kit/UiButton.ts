// @spec-source → docs/ui-ux/ui-kit-interface.md (doc_other_4292) v0.2
/**
 * UiButton — 共用按鈕：主／次／第三級，含停用、鎖定、等待、紅點、價格、長按。
 * 底下先墊 MaterialPlate，材質跟著畫面的 setMaterialScope。之後換內部，接口不變。
 */
import { Color, Graphics, Node, Sprite, UITransform } from 'cc';
import { estimateTextWidth } from '../core/PremiumKitLogic';
import { MATERIAL_PLATE_NODE, MaterialPlate } from '../components/MaterialPlate';
import { uiBadgeText, uiButtonLooksOff, uiButtonMaterial, uiButtonTap, UI_KIT } from './UiKitLogic';
import { uiDrawLock, uiLabel, uiLifetime, uiMaterial, uiNode, uiPlace, uiPress, uiPx, uiShowIcon, uiString, uiWrite } from './UiKitNodes';
import type { UiButtonEvent, UiButtonView, UiHandle } from './UiKitTypes';

const ALERT_RED = '#B3261E';
/** Tag behind a price the player cannot pay; red ink alone is lost on the teal button */
const SHORT_TAG = '#6E1423';
/** 深棗紅，染在月白釉上，紋理還看得到 */
const DANGER_TINT = '#7A1F2E';
const DANGER_INK = '#FFF3E4';
const MARK_GRAY = new Color(94, 103, 109, 255);

export interface UiButtonHandle extends UiHandle<UiButtonView> {
    readonly node: Node;
    /** 位置以父節點中心為原點（設計單位）；高度低於 44 css px 會自動撐到 44 */
    place(x: number, y: number, width: number, height?: number): void;
}

/** danger 不在 UiButtonView 裡：只有確認框的危險確認鈕能用 */
export function mountUiButton(parent: Node, first: UiButtonView, onEvent: (event: UiButtonEvent) => void, danger = false): UiButtonHandle {
    const node = uiNode(parent, `UiButton:${first.id}`);
    const caption = uiLabel(node, 'Caption');
    const priceTag = uiNode(node, 'PriceTag').addComponent(Graphics);
    const price = uiLabel(node, 'Price');
    const icon = uiNode(node, 'Icon');
    const priceIcon = uiNode(node, 'PriceIcon');
    const mark = uiNode(node, 'Mark').addComponent(Graphics);
    const badge = uiNode(node, 'Badge').addComponent(Graphics);
    const count = uiLabel(badge.node, 'Count');
    let view = first;
    let alive = true;
    let box = { width: 0, height: 0 };
    let shownIcon: string | undefined;
    let shownPriceIcon: string | undefined;

    const emit = (long: boolean): void => {
        const event = alive ? uiButtonTap(view, long) : null;
        if (event) onEvent(event);
    };
    // 觸控要先掛好：MaterialPlate 只替已經能點的節點加按下外觀
    const release = uiPress(node, {
        tap: () => emit(false), longPress: () => emit(true), wantsLongPress: () => !!view.longPress, stopPropagation: true,
    });

    const draw = (): void => {
        if (!alive || !node.isValid || box.width <= 0) return;
        const px = uiPx;
        const w = box.width;
        const h = Math.max(box.height, px(UI_KIT.touch));
        node.getComponent(UITransform)?.setContentSize(w, h);

        const text = view.text ? uiString(view.text) : '';
        const cost = view.price;
        const short = !!cost && !cost.affordable;
        const iconSize = view.icon ? Math.min(px(24), h * 0.6) : 0;
        const lead = iconSize && text ? iconSize + px(6) : 0;
        const markSize = view.state?.kind === 'locked' || view.state?.kind === 'busy' ? px(14) : 0;
        const tail = markSize ? markSize + px(6) : 0;
        const lineY = cost ? h * 0.2 : 0;
        uiWrite(caption, text, { x: (lead - tail) / 2, y: lineY, w: Math.max(1, w - px(24) - lead - tail), h: cost ? h * 0.45 : h - px(6) }, UI_KIT.buttonFont);
        uiPlace(icon, { x: text ? -w / 2 + px(12) + iconSize / 2 : 0, y: lineY, w: iconSize, h: iconSize });
        if (shownIcon !== view.icon) { shownIcon = view.icon; void uiShowIcon(icon, view.icon); }

        const coin = cost?.icon ? px(14) : 0;
        const amount = cost ? cost.amount.toLocaleString('en-US') : '';
        uiWrite(price, !cost ? '' : cost.icon ? amount : `${uiString(cost.name)} ${amount}`, { x: coin / 2, y: -h * 0.22, w: Math.max(1, w - px(24) - coin), h: h * 0.4 }, UI_KIT.tagFont);
        drawShortTag(priceTag, short, w, h, estimateTextWidth(cost && !cost.icon ? `${uiString(cost.name)} ${amount}` : amount, px(UI_KIT.tagFont)) + coin);
        uiPlace(priceIcon, { x: -w * 0.22, y: -h * 0.22, w: coin, h: coin });
        if (shownPriceIcon !== cost?.icon) { shownPriceIcon = cost?.icon; void uiShowIcon(priceIcon, cost?.icon); }

        mark.clear();
        uiPlace(mark.node, { x: w / 2 - px(12) - markSize / 2, y: lineY, w: markSize, h: markSize });
        if (view.state?.kind === 'locked') uiDrawLock(mark, markSize);
        else if (view.state?.kind === 'busy') drawDots(mark, markSize);

        badge.clear();
        badge.node.active = !!view.badge;
        if (view.badge) {
            const size = view.badge.kind === 'count' ? px(20) : px(10);
            uiPlace(badge.node, { x: w / 2 - size * 0.35, y: h / 2 - size * 0.35, w: size, h: size });
            badge.fillColor = new Color().fromHEX(ALERT_RED);
            badge.circle(0, 0, size / 2);
            badge.fill();
            uiWrite(count, view.badge.kind === 'count' ? uiBadgeText(view.badge.value) : '', { x: 0, y: 0, w: size, h: size }, UI_KIT.tagFont);
            count.color = new Color(255, 255, 255, 255);
        }

        const plate = MaterialPlate.attach(node, {
            kind: danger ? 'sub' : uiButtonMaterial(view.selected ? 'primary' : view.role),
            material: danger ? 'porcelain' : uiMaterial(node),
            disabled: uiButtonLooksOff(view),
            // 自己上色的字要列在 keep，不然按下重畫會被材質墨色蓋掉
            keep: ['Icon', 'PriceIcon', 'PriceTag', 'Mark', 'Badge', ...(short ? ['Price'] : []), ...(danger ? ['Caption'] : [])],
        });
        if (short) price.color = new Color(255, 255, 255, 255);
        if (!danger) return;
        caption.color = new Color().fromHEX(DANGER_INK);
        caption.isBold = true;
        void plate?.refresh().then(() => {
            const art = node.isValid ? node.getChildByName(MATERIAL_PLATE_NODE)?.getComponent(Sprite) : null;
            if (art) art.color = new Color().fromHEX(DANGER_TINT);
        });
    };
    const destroy = uiLifetime(parent, node, draw, () => { alive = false; release(); });

    return {
        node,
        update: (next) => { view = next; draw(); },
        place: (x, y, width, height = 0) => {
            box = { width, height };
            node.setPosition(x, y, 0);
            draw();
        },
        destroy,
    };
}

function drawShortTag(g: Graphics, shown: boolean, w: number, h: number, textWidth: number): void {
    g.clear();
    g.node.active = shown;
    if (!shown) return;
    const tagW = Math.min(w - uiPx(16), textWidth + uiPx(16));
    const tagH = h * 0.4;
    uiPlace(g.node, { x: 0, y: -h * 0.22, w: tagW, h: tagH });
    g.fillColor = new Color().fromHEX(SHORT_TAG);
    g.roundRect(-tagW / 2, -tagH / 2, tagW, tagH, tagH / 2);
    g.fill();
}

function drawDots(g: Graphics, size: number): void {
    g.fillColor = MARK_GRAY;
    for (const x of [-0.36, 0, 0.36]) g.circle(x * size, 0, size * 0.12);
    g.fill();
}

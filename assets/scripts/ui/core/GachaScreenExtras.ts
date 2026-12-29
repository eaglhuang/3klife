// @spec-source → 轉蛋系統.md §貨幣系統（PROG-2-9117：轉蛋畫面顯示可消耗資源、「詳情 ›」按鈕）
/**
 * 轉蛋畫面補件（依賴 cc）：資源列與「詳情 ›」按鈕綁定。
 * 判斷與文字都在 core/gacha/GachaButtonRules.ts，這裡只管節點。
 *
 * 手機記憶體：資源列只有一個 Label 節點，重用、不隨切池或抽卡重建；字不走字元快取（CHAR），不佔圖集。
 *
 * Unity 對照：HUD 上一個 TextMeshPro，每次錢包變動只改 text。
 */
import { Button, Color, Label, Node, UITransform, Widget } from 'cc';
import type { UITemplateBinder } from './UITemplateBinder';
import { formatGachaWalletStrip, GACHA_WALLET_DISPLAY_ORDER, GACHA_WALLET_PRIMARY } from '../../core/gacha/GachaButtonRules';
import { services } from '../../core/managers/ServiceLoader';
import { currentScreenCssScale } from './ReadableText';
import type { GachaWalletDto } from '../../core/gacha/GachaApi';
import { SolidBackground } from '../components/SolidBackground';
import { GACHA_NODES } from './GachaScreenNodes';
import { fitGachaLabelInFrame, isGachaFrameFitNode } from './GachaFrameFit';
import { setBannerHeadRoom } from './GachaPortraitBaseline';
import { peekOrientation } from './OrientationManager';
import { findFreeSlot, rateEntrySize, type Rect } from '../../core/gacha/InstructorRatePage';

/**
 * A plain text button for the entries added at runtime. Built from scratch so that the return button
 * is never used as a clone source (its return events and art stay its own).
 */
export function createGachaPlainButton(parent: Node, name: string, text: string, width: number, height: number): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.parent = parent;
    node.addComponent(UITransform).setContentSize(width, height);
    const widget = node.addComponent(Widget);
    widget.isAlignTop = true;
    widget.top = 24;
    widget.alignMode = Widget.AlignMode.ALWAYS;
    node.addComponent(SolidBackground).color = new Color(36, 44, 62, 235);
    node.addComponent(Button).transition = Button.Transition.NONE;
    const labelNode = new Node('Label');
    labelNode.layer = node.layer;
    labelNode.parent = node;
    labelNode.addComponent(UITransform).setContentSize(width, height);
    const label = labelNode.addComponent(Label);
    label.string = text;
    label.fontSize = 22;
    label.color = Color.WHITE;
    label.overflow = Label.Overflow.SHRINK;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    return node;
}

export const GACHA_WALLET_STRIP_NODE = 'GachaWalletStrip';
export const GACHA_POOL_DETAIL_NODE = 'BtnPoolDetail';

/**
 * 直屏轉蛋頁的上方三排（畫面寬 1080，直拿手機約縮到 0.36 倍，所以字至少 33、按鈕至少 122）。
 * 其餘節點的直屏位置寫在 screens/gacha-ds3.json 的 portraitOverrides；這裡只管執行期才加上的節點。
 */
export const GACHA_PORTRAIT_TOP = {
    /** 第一排：返回、傭兵（池名與詳情在版面檔） */
    back: { left: 24, width: 250, height: 122, fontSize: 33 },
    mercenary: { left: 216, width: 130, height: 122, fontSize: 38 },
    /** Second row: main currencies and the "more" button. */
    wallet: { top: 148, width: 1032, height: 92, fontSize: 33, lineHeight: 42 },
    /** 第三排：天命商店入口 */
    briefTop: 272,
    /** 大卡上緣 396＋框內留白，扣掉橫屏原本就留的 24 */
    headRoom: 396 + 20 - 24,
} as const;

/** 返回、傭兵、天命入口是大廳用橫屏尺寸加上或移動的，直屏要改大、改位置；重複呼叫結果相同 */
function arrangeGachaPortraitTop(host: Node): void {
    const portrait = peekOrientation() === 'portrait';
    setBannerHeadRoom(portrait ? GACHA_PORTRAIT_TOP.headRoom : 0);
    if (!portrait) return;
    const resize = (name: string, box: { left: number; width: number; height: number; fontSize: number }): void => {
        const node = host.getChildByName(name);
        if (!node) return;
        node.getComponent(UITransform)?.setContentSize(box.width, box.height);
        const widget = node.getComponent(Widget);
        if (widget) { widget.left = box.left; widget.updateAlignment(); }
        const label = node.getChildByName('Label')?.getComponent(Label);
        if (!label) return;
        label.node.getComponent(UITransform)?.setContentSize(box.width, box.height);
        label.fontSize = box.fontSize;
        label.lineHeight = Math.round(box.fontSize * 1.25);
    };
    resize('GachaReturnToLobby', GACHA_PORTRAIT_TOP.back);
    // The leave button is fixed to the top-right corner (right-anchored, see LobbyScene._ensureGachaReturnButton).
    const back = host.getChildByName('GachaReturnToLobby')?.getComponent(Widget);
    if (back) { back.isAlignLeft = false; back.isAlignRight = true; back.right = 24; back.updateAlignment(); }
    resize('GachaMercenaryEntry', GACHA_PORTRAIT_TOP.mercenary);
    const brief = host.getChildByPath(`GachaDs3/GachaDs3_body/${GACHA_NODES.poolBrief}`)?.getComponent(Widget);
    if (brief) { brief.top = GACHA_PORTRAIT_TOP.briefTop; brief.updateAlignment(); }
}

const WALLET_MORE_BUTTON = 'BtnWalletMore';
const WALLET_PANEL = 'GachaWalletPanel';
/** Smallest touch target in CSS pixels. */
const WALLET_TOUCH_CSS = 44;

function walletText(node: Node, name: string, fontSize: number): Label {
    let child = node.getChildByName(name);
    if (!child) {
        child = new Node(name);
        child.layer = node.layer;
        child.parent = node;
        child.addComponent(UITransform);
        const label = child.addComponent(Label);
        label.color = new Color(255, 233, 166, 255);
        label.enableOutline = true;
        label.outlineColor = new Color(42, 24, 2, 255);
        label.outlineWidth = 2;
        label.isBold = true;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        label.cacheMode = Label.CacheMode.NONE;
    }
    const label = child.getComponent(Label)!;
    label.fontSize = fontSize;
    label.lineHeight = Math.round(fontSize * 1.35);
    return label;
}

/**
 * Wallet row of the gacha page: spirit jade and summon tickets, plus a "more" button that opens
 * the full list. Nodes are built once; later calls only rewrite the text.
 */
export function updateGachaWalletStrip(host: Node | null, wallet: Readonly<Partial<GachaWalletDto>>): void {
    if (!host?.isValid) return;
    arrangeGachaPortraitTop(host);
    const portrait = peekOrientation() === 'portrait';
    const wide = GACHA_PORTRAIT_TOP.wallet;
    const width = portrait ? wide.width : 540;
    const fontSize = portrait ? wide.fontSize : 24;
    const touch = Math.ceil(WALLET_TOUCH_CSS / currentScreenCssScale());
    const height = Math.max(portrait ? wide.height : 60, touch);
    let node = host.getChildByName(GACHA_WALLET_STRIP_NODE);
    if (!node) {
        node = new Node(GACHA_WALLET_STRIP_NODE);
        node.layer = host.layer;
        node.parent = host;
        node.addComponent(UITransform);
        const widget = node.addComponent(Widget);
        if (portrait) {
            widget.isAlignHorizontalCenter = true;
            widget.horizontalCenter = 0;
        } else {
            widget.isAlignRight = true;
            widget.right = 30;
        }
        widget.isAlignTop = true;
        widget.top = portrait ? wide.top : 600;
        widget.alignMode = Widget.AlignMode.ALWAYS;
    }
    node.getComponent(UITransform)?.setContentSize(width, height);

    const buttonWidth = Math.max(touch, fontSize * 4);
    const items = walletText(node, 'Primary', fontSize);
    items.node.getComponent(UITransform)?.setContentSize(width - buttonWidth * 2, height);
    items.string = formatGachaWalletStrip(wallet, GACHA_WALLET_PRIMARY);

    let button = node.getChildByName(WALLET_MORE_BUTTON);
    if (!button) {
        button = new Node(WALLET_MORE_BUTTON);
        button.layer = node.layer;
        button.parent = node;
        button.addComponent(UITransform);
        button.addComponent(SolidBackground).color = new Color(54, 84, 108, 235);
        button.addComponent(Button).transition = Button.Transition.NONE;
        const strip = node;
        button.on(Button.EventType.CLICK, () => {
            const panel = strip.getChildByName(WALLET_PANEL);
            if (panel) panel.active = !panel.active;
            raiseGachaWalletStrip(strip.parent);
        });
    }
    button.getComponent(UITransform)?.setContentSize(buttonWidth, height);
    button.setPosition((width - buttonWidth) / 2, 0, 0);
    const caption = walletText(button, 'Label', fontSize);
    caption.node.getComponent(UITransform)?.setContentSize(buttonWidth, height);
    caption.string = services().i18n.tr('ui.gacha.wallet.more', '更多');

    let panel = node.getChildByName(WALLET_PANEL);
    if (!panel) {
        panel = new Node(WALLET_PANEL);
        panel.layer = node.layer;
        panel.parent = node;
        panel.addComponent(UITransform);
        panel.addComponent(SolidBackground).color = new Color(10, 14, 22, 245);
        panel.addComponent(Button).transition = Button.Transition.NONE;
        const opened = panel;
        panel.on(Button.EventType.CLICK, () => { opened.active = false; });
        panel.active = false;
    }
    const rows = GACHA_WALLET_DISPLAY_ORDER.length;
    const panelHeight = Math.round(fontSize * 1.35) * rows + 32;
    const panelWidth = Math.min(width, fontSize * 14);
    panel.getComponent(UITransform)?.setContentSize(panelWidth, panelHeight);
    // Portrait opens downwards over the banner; landscape opens upwards to stay on screen.
    panel.setPosition((width - panelWidth) / 2, (portrait ? -1 : 1) * (height + panelHeight) / 2, 0);
    const all = walletText(panel, 'All', fontSize);
    all.node.getComponent(UITransform)?.setContentSize(panelWidth, panelHeight);
    all.string = formatGachaWalletStrip(wallet).split('　').join('\n');
    raiseGachaWalletStrip(host);
}

/** 切池、載入立繪後把資源列再拉回最上層，避免被後掛上的池子內容蓋住。 */
export function raiseGachaWalletStrip(host: Node | null): void {
    const node = host?.isValid ? host.getChildByName(GACHA_WALLET_STRIP_NODE) : null;
    if (node && node.getSiblingIndex() !== host!.children.length - 1) node.setSiblingIndex(host!.children.length - 1);
}

/** 各池右側內容都有「詳情 ›」（切池時重新載入），每次切池後重綁；off 再 on，不疊加監聽。 */
export function bindGachaPoolDetail(getNode: (name: string) => Node | null, onClick: () => void, owner: object): void {
    const node = getNode(GACHA_POOL_DETAIL_NODE);
    if (!node) return;
    const button = node.getComponent(Button) ?? node.addComponent(Button);
    button.interactable = true;
    node.off(Button.EventType.CLICK, undefined, owner);
    node.off('touch-end', undefined, owner);
    node.on(Button.EventType.CLICK, onClick, owner);
    node.on('touch-end', onClick, owner);
}

/**
 * 文字節點本身是外框（panel）、字寫在子 Label 時（限定池橫幅名字、紅顏池標籤與保底），
 * 直接對外框 setTexts 寫不進去，畫面會留著原稿示意字（例如限定池寫「呂 布」卻是趙雲，PROG-2-9118）。
 * 這裡找出實際放字的 Label：節點自己有就用自己，否則取第一個子孫 Label。
 */
export function textLabelOf(node: Node | null): Label | null {
    if (!node) return null;
    return node.getComponent(Label) ?? node.getComponentInChildren(Label);
}

/**
 * 寫入轉蛋畫面動態文字：外框節點改寫到內部 Label；寫入的 Label 一律關字元快取（CHAR 沒出現過的字畫不出來）。
 * 節點本身就是 Label 的照舊交給 binder，維持原行為。
 */
export function setGachaTexts(binder: Pick<UITemplateBinder, 'getNode' | 'setTexts'>, texts: Record<string, string>): void {
    const direct: Record<string, string> = {};
    for (const [name, text] of Object.entries(texts)) {
        const node = binder.getNode(name);
        if (node && !node.getComponent(Label)) {
            const label = textLabelOf(node);
            if (label) {
                label.cacheMode = Label.CacheMode.NONE;
                label.string = text;
                continue;
            }
        }
        direct[name] = text;
    }
    binder.setTexts(direct);
    // 字收進框內（PROG-2-12389）：保底字、餘額、十連原價在寫完字後量父框重算寬度與縮放
    for (const name of Object.keys(texts)) {
        if (isGachaFrameFitNode(name)) fitGachaLabelInFrame(binder.getNode(name), name);
    }
}

export const GACHA_INSTRUCTOR_RATE_NODE = 'BtnInstructorRates';

/**
 * 教官池「機率」入口鈕（PROG-2-12618）。旗標關或不是教官池時藏起來；開啟時在畫面上量出所有文字與按鈕的外框，
 * 找一塊不碰任何東西的空位（優先靠近「詳情 ›」），找不到就不顯示（寧可沒有入口也不重疊）。節點只建一次，之後只改位置與字。
 */
export function syncInstructorRateEntry(host: Node | null, show: boolean, label: string, onClick: () => void, owner: object): void {
    if (!host?.isValid) return;
    let node = host.getChildByName(GACHA_INSTRUCTOR_RATE_NODE);
    if (!show) { if (node) node.active = false; return; }
    const portrait = peekOrientation() === 'portrait';
    const size = rateEntrySize(portrait);
    const hostUi = host.getComponent(UITransform);
    if (!hostUi) return;
    if (node) node.active = false; // 量測時不把自己算進去
    const hostBox = hostUi.getBoundingBoxToWorld();
    const bounds = { x: hostBox.x, y: hostBox.y, w: hostBox.width, h: hostBox.height };
    const avoid: Rect[] = [];
    let near = { x: bounds.x + bounds.w * 0.85, y: bounds.y + bounds.h * 0.2 };
    const walk = (n: Node): void => {
        if (!n.activeInHierarchy || n.name === GACHA_INSTRUCTOR_RATE_NODE) return;
        const ui = n.getComponent(UITransform);
        // 只算文字與按鈕（大背景、橫幅、立繪不算，否則整個畫面都沒空位）
        if (ui && (n.getComponent(Label) || n.getComponent(Button))) {
            const b = ui.getBoundingBoxToWorld();
            if (b.width < bounds.w * 0.8 && b.height < bounds.h * 0.5) {
                avoid.push({ x: b.x, y: b.y, w: b.width, h: b.height });
                if (n.name === GACHA_POOL_DETAIL_NODE) near = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
            }
        }
        n.children.forEach(walk);
    };
    walk(host);
    const slot = findFreeSlot(bounds, avoid, size, near);
    if (!slot) return;
    if (!node) {
        node = new Node(GACHA_INSTRUCTOR_RATE_NODE);
        node.layer = host.layer;
        node.parent = host;
        node.addComponent(UITransform);
        node.addComponent(SolidBackground).color = new Color(54, 84, 108, 235);
        // 底色與文字不能放同一個節點（同節點兩個渲染元件，只會畫出底色）
        const textNode = new Node('Label');
        textNode.layer = host.layer;
        textNode.parent = node;
        textNode.addComponent(UITransform);
        const text = textNode.addComponent(Label);
        text.enableWrapText = false;
        text.color = new Color(245, 210, 122, 255);
        text.horizontalAlign = Label.HorizontalAlign.CENTER;
        text.verticalAlign = Label.VerticalAlign.CENTER;
        text.overflow = Label.Overflow.SHRINK;
        text.cacheMode = Label.CacheMode.NONE;
        node.addComponent(Button);
    }
    node.getComponent(UITransform)?.setContentSize(size.w, size.h);
    const text = node.getChildByName('Label')?.getComponent(Label);
    text?.node.getComponent(UITransform)?.setContentSize(size.w, size.h);
    if (text) { text.string = label; text.fontSize = size.font; text.lineHeight = Math.round(size.font * 1.25); }
    node.setWorldPosition(slot.x + slot.w / 2, slot.y + slot.h / 2, node.worldPosition.z);
    node.off(Button.EventType.CLICK, undefined, owner);
    node.off('touch-end', undefined, owner);
    node.on(Button.EventType.CLICK, onClick, owner);
    node.on('touch-end', onClick, owner);
    node.active = true;
    node.setSiblingIndex(host.children.length - 1);
}

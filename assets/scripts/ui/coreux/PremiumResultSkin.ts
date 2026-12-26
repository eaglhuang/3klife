// @spec-source → 戰果頁新版型（PROG-2-12455）；尊爵外觀（樣稿甲）
/**
 * PremiumResultSkin — 戰果頁畫完後套尊爵共用元件：按鈕材質、面板金框、經驗條。
 * 只管外觀：按鈕事件與文字仍是 UxPainter 的節點；共用元件載不到時保留原本畫面。
 */
import { Graphics, Label, Node, UITransform } from 'cc';
import { PremiumButton } from '../components/PremiumButton';
import { PremiumFrame } from '../components/PremiumFrame';
import { PremiumKit } from '../components/PremiumKit';
import { PremiumProgressBar } from '../components/PremiumProgressBar';
import { premiumPlateFit } from '../core/PremiumKitLogic';
import { currentScreenCssScale } from '../core/ReadableText';
import { RESULT_PANEL_PAINT } from './BattleResultLayout';
import type { UxFrame, UxItem, UxRect } from './UxDraw';

const OVERLAY = 'PremiumOverlay';
const ART = 'PremiumResultArt';

function child(parent: Node, name: string): Node {
    let node = parent.getChildByName(name);
    if (!node) {
        node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform);
        parent.addChild(node);
    }
    return node;
}

/** 依 UxDraw 座標（左上原點）放一個節點；元件尺寸是設計單位，所以節點縮回 1/scale */
function place(node: Node, f: UxFrame, r: UxRect): { width: number; height: number } {
    node.active = true;
    node.setPosition(r.x + r.w / 2 - f.w / 2, f.h / 2 - r.y - r.h / 2, 0);
    node.setScale(1 / f.scale, 1 / f.scale, 1);
    return { width: r.w * f.scale, height: r.h * f.scale };
}

function dressButton(painter: Node, f: UxFrame, item: Extract<UxItem, { k: 'button' }>): void {
    const node = painter.children.find((n) => n.active && n.name === item.name);
    if (!node) return;
    const graphics = node.getComponent(Graphics);
    if (graphics) graphics.enabled = false;
    const art = child(node, ART);
    art.setSiblingIndex(0);
    const fit = premiumPlateFit(item.w * f.scale, item.h * f.scale, currentScreenCssScale());
    art.setScale(fit.scale / f.scale, fit.scale / f.scale, 1);
    const kind = item.style === 'gold' ? 'primary' : 'secondary';
    PremiumButton.attach(art, { kind, width: fit.width, height: fit.height, disabled: item.disabled, interactive: false });
}

export async function dressBattleResult(painter: Node, frame: UxFrame, items: readonly UxItem[], stillCurrent: () => boolean): Promise<void> {
    const kit = await PremiumKit.load();
    if (!kit || !painter.isValid || !stillCurrent()) return;
    const overlay = child(painter, OVERLAY);
    overlay.setSiblingIndex(painter.children.length - 1);
    let frames = 0;
    let bars = 0;
    items.forEach((item, i) => {
        if (item.k === 'button') {
            dressButton(painter, frame, item);
            for (const label of painter.children.find((n) => n.active && n.name === item.name)?.getComponentsInChildren(Label) ?? []) {
                if (label.node.name === 'Text') kit.styleLabel(label, `premium.text.${item.style === 'gold' ? 'primary' : 'secondary'}`);
            }
        } else if (item.k === 'box' && item.paint === RESULT_PANEL_PAINT) {
            const node = child(overlay, `Frame${frames++}`);
            PremiumFrame.attach(node, place(node, frame, item));
        } else if (item.k === 'box' && item.style === 'bar') {
            const next = items[i + 1];
            const ratio = next && next.k === 'box' && next.style === 'barFill' ? next.w / item.w : 0;
            const node = child(overlay, `Bar${bars++}`);
            PremiumProgressBar.attach(node, { ratio, fill: 'gold', ...place(node, frame, item) });
        }
    });
    for (const node of overlay.children) {
        const [, kind, index] = /^(Frame|Bar)(\d+)$/.exec(node.name) ?? [];
        if (kind && Number(index) >= (kind === 'Frame' ? frames : bars)) node.active = false;
    }
}

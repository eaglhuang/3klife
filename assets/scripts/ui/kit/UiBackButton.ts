// @spec-source → docs/ui-ux/spec-back-button.md
/**
 * UiBackButton — 全遊戲共用的返回鈕，固定右上角（12/23 定案）。
 * 44×44 css 白瓷方鈕＋細金邊：上面左箭頭、下面小字「返回」（翻譯鍵 ui.kit.back）。
 * 位置走共用安全區（uiHostInsets）：右緣＝安全區右＋8，上緣＝安全區上＋8（直拿多 −2，即 6）。
 * 同一角有選單鈕時，選單放在 backButtonCenter(...).x 再往左 BACK_BUTTON_EDGE_CSS，間距 8。
 *
 * 用法：
 *   const back = mountBackButton(host, () => ports.back());  // host＝畫面根節點（要有 UITransform 尺寸）
 *   back.destroy();                                          // 重畫、離開前先呼叫，再重新 mount
 *
 * 只能掛在右上角；彈窗的關閉 × 不是返回鈕，不用這個。
 */
import { Color, Graphics, Node } from 'cc';
import { MaterialPlate } from '../components/MaterialPlate';
import type { UiInsets, UiSize } from './UiKitLogic';
import { uiHostInsets, uiHostSize, uiInk, uiLabel, uiMaterial, uiNode, uiPlace, uiPress, uiPx, uiString, uiWrite } from './UiKitNodes';
import type { UiText } from './UiKitTypes';

export const BACK_BUTTON_CSS = 44;
/** 返回鈕到畫面右緣、上緣的距離（css px）；選單鈕與返回鈕的間距也是這個值 */
export const BACK_BUTTON_EDGE_CSS = 8;
const BACK_TOP_PORTRAIT_CSS = 6;
const BACK_TEXT: UiText = { key: 'ui.kit.back', zhTW: '返回' };
const ARROW_INK = new Color(23, 68, 90, 255);

export interface UiBackButtonHandle {
    readonly node: Node;
    destroy(): void;
}

/**
 * 返回鈕中心在 host 座標裡的位置（host 中心為原點，設計單位）。
 * 直拿上緣 6、橫拿上緣 8，都從安全區上緣量。
 */
export function backButtonCenter(host: UiSize, insets: UiInsets): { x: number; y: number } {
    const landscape = host.width > host.height;
    const half = uiPx(BACK_BUTTON_CSS) / 2;
    const top = uiPx(landscape ? BACK_BUTTON_EDGE_CSS : BACK_TOP_PORTRAIT_CSS);
    return {
        x: host.width / 2 - insets.right - uiPx(BACK_BUTTON_EDGE_CSS) - half,
        y: host.height / 2 - insets.top - top - half,
    };
}

/** 掛上返回鈕；id 決定節點名 `UiButton:<id>`（預設 hub.back，UI 測試以此找鈕） */
export function mountBackButton(host: Node, onTap: () => void, id = 'hub.back'): UiBackButtonHandle {
    const px = uiPx;
    const size = px(BACK_BUTTON_CSS);
    const node = uiNode(host, `UiButton:${id}`);
    const center = backButtonCenter(uiHostSize(host), uiHostInsets(host));
    uiPlace(node, { x: 0, y: 0, w: size, h: size });
    node.setPosition(center.x, center.y, 0);

    const art = uiNode(node, 'Icon').addComponent(Graphics);
    art.strokeColor = ARROW_INK;
    art.lineWidth = px(3);
    art.moveTo(px(4), px(9));
    art.lineTo(-px(4), px(3));
    art.lineTo(px(4), px(-3));
    art.stroke();

    const label = uiLabel(node, 'Text');
    uiWrite(label, uiString(BACK_TEXT), { x: 0, y: -px(12), w: size - px(4), h: px(14) }, 12);
    const material = uiMaterial(host);
    uiInk(label, material);
    MaterialPlate.attach(node, { kind: 'plate', material, keep: ['Icon'] });

    const release = uiPress(node, { tap: onTap, longPress: () => undefined, wantsLongPress: () => false, stopPropagation: true });
    return {
        node,
        destroy: () => {
            release();
            if (node.isValid) node.destroy();
        },
    };
}

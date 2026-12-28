/**
 * RedLetterViewKit — 紅顏往來 B 段共用小件（Cocos 畫面端）。
 * 文字由呼叫端用 Translate 代入；本檔不含任何顯示用文字。
 * 底圖一律 SLICED 拉伸，不用固定比例，長短信不變形。
 */
import { Color, Label, Node, Sprite } from 'cc';
import { hexToColor, makeBox, makeLabel, newUiNode, onTapButton, placeBox, setBoxColor, fitLabel, makeButtonLabel } from './LifeUiKit';
import { RED_LETTER_BUTTON_MIN_HEIGHT, type RedLetterPaperStyle } from '../RedLetterUiModel';

export interface RedLetterRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export const RED_LETTER_INK = '#3B2A2E';
export const RED_LETTER_BUTTON_FILL = '#E58FA8';
export const RED_LETTER_BUTTON_OFF = '#BDB5B8';
export const RED_LETTER_DOT = '#D9342B';
export const RED_LETTER_PICKED = '#B5446E';

export function placeRect(n: Node, r: RedLetterRect): void {
    placeBox(n, r.x, r.y, r.w, r.h);
}

/** 可拉伸底圖：Sprite 改為 SLICED，尺寸由 placeRect 決定 */
export function makeStretchPaper(parent: Node, name: string, style: RedLetterPaperStyle, r: RedLetterRect): Node {
    const n = makeBox(parent, name, hexToColor(style.fill));
    const sp = n.getComponent(Sprite);
    if (sp) sp.type = Sprite.Type.SLICED;
    placeRect(n, r);
    return n;
}

/** 佔位方塊（頭像、花紋、角落小印用） */
export function makePlaceholderBlock(parent: Node, name: string, hex: string, r: RedLetterRect): Node {
    const n = makeBox(parent, name, hexToColor(hex));
    placeRect(n, r);
    return n;
}

/** 按鈕：高度不小於 RED_LETTER_BUTTON_MIN_HEIGHT；enabled 為 false 時灰色且不觸發 */
export function makeRedLetterButton(
    parent: Node,
    name: string,
    text: string,
    r: RedLetterRect,
    enabled: boolean,
    onTap: () => void,
): Node {
    const h = Math.max(r.h, RED_LETTER_BUTTON_MIN_HEIGHT);
    const btn = makeBox(parent, name, hexToColor(enabled ? RED_LETTER_BUTTON_FILL : RED_LETTER_BUTTON_OFF));
    placeBox(btn, r.x, r.y, r.w, h);
    makeButtonLabel(btn, hexToColor(RED_LETTER_INK), text, r.w, h, 30, 8);
    if (enabled) onTapButton(btn, () => onTap());
    return btn;
}

/** 多行文字（長信）：用 Label 撐滿區塊，不換行時自動縮字 */
export function makeTextBlock(parent: Node, name: string, text: string, r: RedLetterRect, fontSize: number): Label {
    const lb = makeLabel(parent, name, fontSize, hexToColor(RED_LETTER_INK), 'left');
    lb.enableWrapText = true;
    lb.overflow = Label.Overflow.RESIZE_HEIGHT;
    fitLabel(lb, r.w, r.h, 12);
    lb.string = text;
    return lb;
}

export function setFill(n: Node, hex: string): void {
    setBoxColor(n, hexToColor(hex));
}

export function colorOf(hex: string, alpha = 255): Color {
    return hexToColor(hex, alpha);
}

/** 容器節點（不畫底色，只分組） */
export function makeGroup(parent: Node, name: string, r: RedLetterRect): Node {
    const n = newUiNode(name, parent);
    placeRect(n, r);
    return n;
}

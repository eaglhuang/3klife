// @spec-source → PROG-2-12794（第一封信：有你的信小卡）
/**
 * OpeningLetterHintCard — 「有你的信」小卡（大廳疊層，右上角；非模態）
 *
 *  - 只有一小塊節點，不蓋全屏、不放遮罩：不擋推進一季、前往等按鈕。
 *  - 點左邊本體 → 先收掉自己，再呼叫 onOpen（呼叫端開讀信頁）。
 *  - 右上「×」：收掉，呼叫 onClose（呼叫端只記本次大廳不再掛，不存檔）。
 *  - 顯示與否全在 OpeningStory.letterHintVisible，這裡只畫與接線。
 */
import { Color, Node, UITransform } from 'cc';
import { hexToColor, makeBox, makeButtonLabel, makeLabel, newUiNode, onTapButton, placeBox } from './LifeUiKit';

const HINT_W = 300;
const HINT_H = 120;
/** 離右邊與上邊的距離；上面留給大廳頂列 */
const MARGIN = 24;
const TOP_MARGIN = 150;
const CLOSE_W = 44;
const INK = new Color(52, 36, 22, 255);
const CREAM = new Color(255, 250, 236, 245);
const EDGE = new Color(150, 112, 62, 255);
const CLOSE_FILL = hexToColor('D6C49E');

export interface OpeningLetterHintHandlers {
    /** 點本體：卡已收掉，呼叫端開讀信頁 */
    readonly onOpen: () => void;
    /** 點「×」：卡已收掉，呼叫端記本次不再掛 */
    readonly onClose: () => void;
}

/** 右上角的位置（canvas 本地座標；節點錨點左下） */
function cornerOf(canvas: UITransform): { x: number; y: number } {
    const W = canvas.width;
    const H = canvas.height;
    return {
        x: -W * canvas.anchorX + W - HINT_W - MARGIN,
        y: -H * canvas.anchorY + H - HINT_H - TOP_MARGIN,
    };
}

/** 大廳重排（直橫屏切換）：只改位置，不重建節點 */
export function relayoutOpeningLetterHintCard(root: Node): void {
    const cui = root.parent?.getComponent(UITransform);
    if (!cui || !root.isValid) return;
    const p = cornerOf(cui);
    root.setPosition(p.x, p.y, 0);
}

/** 掛上「有你的信」小卡；canvas 量不到就回 null。卡本身會在點擊時自己 destroy */
export function openOpeningLetterHintCard(canvas: Node, handlers: OpeningLetterHintHandlers): Node | null {
    const cui = canvas.getComponent(UITransform);
    if (!cui) return null;
    const root = newUiNode('OpeningLetterHint', canvas);
    placeBox(root, 0, 0, HINT_W, HINT_H);
    relayoutOpeningLetterHintCard(root);

    // 本體（左邊，不跟「×」重疊，避免同一下觸到兩邊）
    const tap = makeBox(root, 'Tap', CREAM);
    placeBox(tap, 0, 0, HINT_W - CLOSE_W - 12, HINT_H);
    const edge = makeBox(root, 'Edge', EDGE);
    placeBox(edge, 0, 0, HINT_W, 3);
    const title = makeLabel(tap, 'Title', 32, INK);
    placeBox(title.node, 16, HINT_H / 2 - 4, HINT_W - CLOSE_W - 44, 48);
    title.string = '有你的信';
    const sub = makeLabel(tap, 'Sub', 22, INK, 'left');
    placeBox(sub.node, 16, 16, HINT_W - CLOSE_W - 44, 36);
    sub.string = '點一下看信';
    onTapButton(tap, () => {
        if (root.isValid) root.destroy();
        handlers.onOpen();
    });

    const close = makeBox(root, 'Close', CLOSE_FILL);
    placeBox(close, HINT_W - CLOSE_W - 6, HINT_H - CLOSE_W - 6, CLOSE_W, CLOSE_W);
    makeButtonLabel(close, INK, '×', CLOSE_W, CLOSE_W, 28);
    onTapButton(close, () => {
        if (root.isValid) root.destroy();
        handlers.onClose();
    });
    return root;
}

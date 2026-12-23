/**
 * LifeStreetEventLayout — 街頭小事彈窗的尺寸與版面（純函式，不依賴 cc）
 *  - 寬高上限為設計尺寸 720×580；畫布窄（直式手機）時縮到畫布內側留 PAD，不超出左右；
 *  - 座標約定：panel 節點自己以左下為原點（anchor 0,0），以下 streetPanelLayout 回傳的 rect 都是 panel 內的左下座標；
 *  - 父節點原點可能在中心（場景根）或左下角，用 streetPanelCenter 算出「父節點中心」位置再把 panel 置中，不依賴父節點 anchor；
 *  - 文字換行由 Label 的 enableWrapText 負責，寬度縮了字就換行。
 */
export const STREET_PANEL_MAX_W = 720;
export const STREET_PANEL_MAX_H = 580;
export const STREET_PANEL_PAD = 16;

export interface StreetPanelSize { readonly w: number; readonly h: number }

/** 依父節點（畫布）尺寸決定彈窗尺寸：不超過設計上限，也不超過畫布扣掉 PAD */
export function streetPanelSize(rootW: number, rootH: number): StreetPanelSize {
    const w = Math.max(160, Math.min(STREET_PANEL_MAX_W, rootW - STREET_PANEL_PAD * 2));
    const h = Math.max(200, Math.min(STREET_PANEL_MAX_H, rootH - STREET_PANEL_PAD * 2));
    return { w, h };
}

export interface StreetRect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

export interface StreetPanelLayout {
    readonly title: StreetRect;
    readonly line: StreetRect;
    readonly reply: StreetRect;
    readonly hint: StreetRect;
    readonly choices: readonly StreetRect[];
    readonly close: StreetRect;
}

export const STREET_CHOICE_COUNT = 3;

// 設計值（高度 580 時的尺寸）；矮畫布整體等比縮小
const TOP = 18;
const BOTTOM = 16;
const TITLE_H = 44;
const LINE_H = 120;
const REPLY_H = 50;
const HINT_H = 28;
const CHOICE_H = 56;
const CLOSE_H = 44;
const CLOSE_W = 200;
const GAP_TITLE = 10;
const GAP_LINE = 8;
const GAP_REPLY = 8;
const GAP_HINT = 16;
const GAP_CHOICE = 14;
const GAP_CLOSE = 16;
/** 設計總高（由上到下，含上下邊距）；超過時整體縮放 */
export const STREET_LAYOUT_DESIGN_H = TOP + TITLE_H + GAP_TITLE + LINE_H + GAP_LINE + REPLY_H + GAP_REPLY + HINT_H + GAP_HINT
    + STREET_CHOICE_COUNT * CHOICE_H + (STREET_CHOICE_COUNT - 1) * GAP_CHOICE + GAP_CLOSE + CLOSE_H + BOTTOM;

/**
 * 彈窗內各區塊的位置（panel 左下為原點）。直式與橫式都由上而下排，
 * 高度不足時整體等比縮小，內容垂直置中；寬度兩側留邊，選項與離開鈕不超出。
 */
export function streetPanelLayout(w: number, h: number): StreetPanelLayout {
    const s = Math.min(1, h / STREET_LAYOUT_DESIGN_H);
    const side = Math.min(30, w * 0.06);
    const textW = w - side * 2;
    const inset = Math.min(40, w * 0.1);
    const choiceW = w - inset * 2;
    const stackH = STREET_LAYOUT_DESIGN_H * s;
    const base = (h - stackH) / 2;
    const rect = (x: number, top: number, rw: number, rh: number): StreetRect => ({ x, y: top - rh, w: rw, h: rh });

    let cur = h - base - TOP * s;
    const title = rect(side, cur, textW, TITLE_H * s);
    cur -= (TITLE_H + GAP_TITLE) * s;
    const line = rect(side, cur, textW, LINE_H * s);
    cur -= (LINE_H + GAP_LINE) * s;
    const reply = rect(side, cur, textW, REPLY_H * s);
    cur -= (REPLY_H + GAP_REPLY) * s;
    const hint = rect(side, cur, textW, HINT_H * s);
    cur -= (HINT_H + GAP_HINT) * s;
    const choices: StreetRect[] = [];
    for (let i = 0; i < STREET_CHOICE_COUNT; i++) {
        choices.push(rect(inset, cur, choiceW, CHOICE_H * s));
        cur -= CHOICE_H * s;
        if (i < STREET_CHOICE_COUNT - 1) cur -= GAP_CHOICE * s;
    }
    const closeW = Math.min(CLOSE_W, w - side * 2);
    const close = rect((w - closeW) / 2, base + (BOTTOM + CLOSE_H) * s, closeW, CLOSE_H * s);
    return { title, line, reply, hint, choices, close };
}

/**
 * 父節點中心在父節點本地座標的位置（父節點 anchor 決定原點位置：中心原點為 0,0；左下原點為 -W/2,-H/2 的反向）。
 * 彈窗的根節點放在這裡，panel 再往左下偏 PW/2、PH/2，就會以畫面中心置中。
 */
export function streetPanelCenter(rootW: number, rootH: number, anchorX: number, anchorY: number): { x: number; y: number } {
    return { x: rootW * (0.5 - anchorX), y: rootH * (0.5 - anchorY) };
}

/**
 * LifeBondsPanelLayout — 知己／結親小面板的版面計算（純函式，無 Cocos 依賴、無中文字串）
 *
 * 依可用寬高換算，不寫死設計單位。u＝每個 CSS px 佔的設計單位（見 StreetPanelLayout.unitsPerCss）。
 * 座標：面板中心為原點、y 往上（與 StreetPanelLayout 同一套）；子元素 rect 以面板左下角為原點。
 * 規則：觸控鈕高 ≥ 44 CSS px，字級 ≥ 12 CSS px（標題 ≥ 16）。放不下時只縮留白（s），字與鈕高不縮。
 */
import { unitsPerCss, MIN_FONT_CSS, MIN_TOUCH_CSS } from './StreetPanelLayout';

export interface BondsRect { x: number; y: number; w: number; h: number }

export interface BondsPanelLayout {
    /** 每個 CSS px 的設計單位數 */
    u: number;
    panelW: number;
    panelH: number;
    /** 留白縮放係數 0～1（1＝完整留白） */
    spacing: number;
    titleFont: number;
    pairFont: number;
    hintFont: number;
    btnFont: number;
    closeFont: number;
    title: BondsRect;
    pair: BondsRect;
    hint: BondsRect;
    /** 與 offerCount 一一對應 */
    buttons: BondsRect[];
    close: BondsRect;
    /** 面板是否完整落在畫面內 */
    fitsView: boolean;
}

/** 以下皆為 CSS px（乘上 u 後才是設計單位） */
const PANEL_MAX_W_CSS = 420;
const SIDE_RATIO = 0.92;
const VIEW_H_RATIO = 0.94;
const PAD_X = 16;
const PAD_Y = 16;
const TITLE_H = 28;
const TITLE_FONT = 18;
const PAIR_H = 26;
const PAIR_FONT = 16;
const HINT_H = 24;
const HINT_FONT = 14;
const BTN_H = 48;
const BTN_MAX_W = 220;
const BTN_GAP = 12;
const BTN_FONT = 16;
const CLOSE_H = 44;
const CLOSE_W = 140;
const CLOSE_FONT = 16;
const GAP_TITLE = 8;
const GAP_PAIR = 6;
const GAP_HINT = 14;
const GAP_BTN = 14;

/** 不能縮的高度（CSS）與可縮的留白（CSS） */
const FIXED_H_CSS = TITLE_H + PAIR_H + HINT_H + BTN_H + CLOSE_H;
const FLEX_H_CSS = PAD_Y * 2 + GAP_TITLE + GAP_PAIR + GAP_HINT + GAP_BTN;

export function computeBondsPanelLayout(viewW: number, viewH: number, offerCount: number): BondsPanelLayout {
    const u = unitsPerCss(viewW, viewH);
    const vw = Math.max(1, viewW);
    const vh = Math.max(1, viewH);
    const n = Math.max(0, Math.floor(offerCount));

    // 留白縮放：先看高度夠不夠，不夠就只縮留白
    const availH = vh * VIEW_H_RATIO;
    const fixedU = FIXED_H_CSS * u;
    const flexU = FLEX_H_CSS * u;
    const spacing = Math.max(0, Math.min(1, (availH - fixedU) / flexU));

    const panelW = Math.floor(Math.min(PANEL_MAX_W_CSS * u, vw * SIDE_RATIO));
    const panelH = fixedU + flexU * spacing;
    const padX = PAD_X * u;
    const contentW = Math.max(0, panelW - padX * 2);

    // 由上往下排（y 從面板底算起）
    let top = panelH;
    const place = (h: number, gapBefore: number, flexGap: boolean): BondsRect => {
        top -= (flexGap ? gapBefore * spacing : gapBefore) * u;
        const r = { x: padX, y: top - h * u, w: contentW, h: h * u };
        top = r.y;
        return r;
    };
    // 頂部留白在第一個元素前
    top -= PAD_Y * spacing * u;
    const title = place(TITLE_H, 0, false);
    const pair = place(PAIR_H, GAP_TITLE, true);
    const hint = place(HINT_H, GAP_PAIR, true);
    const btnRowY = hint.y - GAP_HINT * spacing * u - BTN_H * u;

    const btnW = n > 0 ? Math.max(0, Math.min(BTN_MAX_W * u, (contentW - (n - 1) * BTN_GAP * u) / n)) : 0;
    const rowW = n * btnW + Math.max(0, n - 1) * BTN_GAP * u;
    const buttons: BondsRect[] = [];
    for (let i = 0; i < n; i++) {
        buttons.push({ x: (panelW - rowW) / 2 + i * (btnW + BTN_GAP * u), y: btnRowY, w: btnW, h: BTN_H * u });
    }

    const closeY = btnRowY - GAP_BTN * spacing * u - CLOSE_H * u;
    const closeW = Math.min(CLOSE_W * u, contentW);
    const close: BondsRect = { x: (panelW - closeW) / 2, y: closeY, w: closeW, h: CLOSE_H * u };

    const fitsView = panelW <= vw && panelH <= vh && closeY >= -1e-6;

    return {
        u,
        panelW,
        panelH,
        spacing,
        titleFont: Math.round(TITLE_FONT * u),
        pairFont: Math.round(PAIR_FONT * u),
        hintFont: Math.round(HINT_FONT * u),
        btnFont: Math.round(BTN_FONT * u),
        closeFont: Math.round(CLOSE_FONT * u),
        title,
        pair,
        hint,
        buttons,
        close,
        fitsView,
    };
}

/** 版面是否符合最低規格（測試與除錯用）：鈕高 ≥ 44 CSS、字 ≥ 12 CSS */
export function bondsLayoutMeetsMinimums(L: BondsPanelLayout): boolean {
    const minTouch = MIN_TOUCH_CSS * L.u;
    const minFont = MIN_FONT_CSS * L.u;
    const btnOk = L.buttons.every((b) => b.h >= minTouch - 0.5) && L.close.h >= minTouch - 0.5;
    const fontOk = [L.pairFont, L.hintFont, L.btnFont, L.closeFont].every((f) => f >= minFont - 0.5) && L.titleFont >= 16 * L.u - 0.5;
    return btnOk && fontOk;
}

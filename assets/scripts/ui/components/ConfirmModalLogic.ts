// @spec-source → 共用確認視窗（學府修業中提示；之後「請轉橫」等共用）；PROG-2-12366
/**
 * ConfirmModalLogic — 共用確認視窗的純邏輯（不依賴 cc，可單元測試）。
 *
 * - ConfirmOnce：同一個視窗的按鈕只會生效一次，連點不會重複執行回呼。
 * - confirmPanelWidth：面板寬度依畫面寬收斂，橫式與直式都不超出畫面。
 * - confirmButtonLayout：兩顆鈕放得下就並排，放不下才上下排。
 * - confirmModalNodeName：同一個 key 的視窗只會有一個節點（防止疊兩層）。
 *
 * Unity 對照：像一個 Confirm Popup 的 ViewModel，按鈕只呼叫一次 onClick，
 * 視窗是否已開由 key 決定，畫面元件只負責顯示。
 */

export const CONFIRM_PANEL_MAX_WIDTH = 560;
/** 面板與畫面左右各留的邊距 */
export const CONFIRM_SCREEN_MARGIN = 20;
/** 並排兩鈕時，每顆鈕的最小寬度（低於這個就改上下排） */
export const CONFIRM_BUTTON_MIN_WIDTH = 200;
export const CONFIRM_BUTTON_GAP = 20;

/** 面板寬度：不超過 560，且兩側各留 20 邊距（寧可變窄也不超出畫面）；畫面寬未知（<=0）時用上限 */
export function confirmPanelWidth(screenWidth: number): number {
    if (!(screenWidth > 0)) return CONFIRM_PANEL_MAX_WIDTH;
    return Math.max(1, Math.min(CONFIRM_PANEL_MAX_WIDTH, screenWidth - CONFIRM_SCREEN_MARGIN * 2));
}

/** 面板放大倍率：沒給或不合理時為 1；最大放到兩側仍各留邊距 */
export function confirmPanelScale(wanted: number | undefined, panelW: number, panelH: number, screenW: number, screenH: number): number {
    if (!(wanted !== undefined && wanted > 1)) return 1;
    const fit = Math.min((screenW - CONFIRM_SCREEN_MARGIN * 2) / panelW, (screenH - CONFIRM_SCREEN_MARGIN * 2) / panelH);
    return Math.max(1, Math.min(wanted, fit));
}

export type ConfirmButtonLayout = 'row' | 'stack';

/** 兩顆鈕並排時每顆鈕能拿到的寬度夠不夠；不夠就上下排 */
export function confirmButtonLayout(panelWidth: number, buttonCount: number): ConfirmButtonLayout {
    if (buttonCount <= 1) return 'row';
    const each = (panelWidth - CONFIRM_BUTTON_GAP * (buttonCount - 1) - CONFIRM_SCREEN_MARGIN * 2) / buttonCount;
    return each >= CONFIRM_BUTTON_MIN_WIDTH ? 'row' : 'stack';
}

/** 同一個 key 的確認視窗節點名稱（用來偵測是否已經開著） */
export function confirmModalNodeName(key: string): string {
    return `ConfirmModal:${key}`;
}

export interface TouchBlock { y: number; w: number; h: number; font: number }

export interface ConfirmTouchMetrics {
    panelW: number;
    panelH: number;
    title: TouchBlock;
    body: TouchBlock;
    buttons: { x: number; y: number; w: number; h: number }[];
    buttonFont: number;
}

/** 觸控版面（存檔相關彈窗用）：以下皆為 CSS px */
const TOUCH = { panelW: 360, margin: 12, pad: 16, titleH: 32, titleGap: 12, bodyH: 88, bodyGap: 20, buttonH: 48, buttonGap: 12, rowMin: 130 };

/**
 * 照 CSS px 排版再換回設計單位：鈕高 48（下限 44）、內文與鈕之間留白。
 * cssPerUnit＝每設計單位幾 CSS px；換算不出來回 null（呼叫端沿用原版面）。
 */
export function confirmTouchMetrics(screenW: number, screenH: number, cssPerUnit: number, buttonCount: number): ConfirmTouchMetrics | null {
    if (!(cssPerUnit > 0 && screenW > 0 && screenH > 0)) return null;
    const panelW = Math.min(TOUCH.panelW, screenW * cssPerUnit - TOUCH.margin * 2);
    const inner = panelW - TOUCH.pad * 2;
    const stack = buttonCount > 1 && (inner - TOUCH.buttonGap * (buttonCount - 1)) / buttonCount < TOUCH.rowMin;
    const rows = buttonCount === 0 ? 0 : stack ? buttonCount : 1;
    const buttonsH = rows === 0 ? 0 : TOUCH.bodyGap + rows * TOUCH.buttonH + (rows - 1) * TOUCH.buttonGap;
    const panelH = TOUCH.pad * 2 + TOUCH.titleH + TOUCH.titleGap + TOUCH.bodyH + buttonsH;
    const top = panelH / 2;
    const titleY = top - TOUCH.pad - TOUCH.titleH / 2;
    const bodyY = titleY - TOUCH.titleH / 2 - TOUCH.titleGap - TOUCH.bodyH / 2;
    const width = stack || buttonCount === 1 ? inner : (inner - TOUCH.buttonGap * (buttonCount - 1)) / buttonCount;
    const u = (css: number): number => css / cssPerUnit;
    const buttons = Array.from({ length: buttonCount }, (_, i) => ({
        x: u(stack ? 0 : -inner / 2 + width / 2 + i * (width + TOUCH.buttonGap)),
        y: u(-top + TOUCH.pad + TOUCH.buttonH / 2 + (stack ? (buttonCount - 1 - i) * (TOUCH.buttonH + TOUCH.buttonGap) : 0)),
        w: u(width),
        h: u(TOUCH.buttonH),
    }));
    return {
        panelW: u(panelW), panelH: u(panelH),
        title: { y: u(titleY), w: u(inner), h: u(TOUCH.titleH), font: u(19) },
        body: { y: u(bodyY), w: u(inner), h: u(TOUCH.bodyH), font: u(16) },
        buttons, buttonFont: u(17),
    };
}

/** 讓同一個視窗的動作只生效一次：第一次 run 會執行並回傳 true，之後都回傳 false */
export class ConfirmOnce {
    private fired = false;

    /** 還沒按過時執行 action 並回傳 true；已按過回傳 false 且不執行 */
    run(action: () => void): boolean {
        if (this.fired) return false;
        this.fired = true;
        action();
        return true;
    }

    get done(): boolean {
        return this.fired;
    }
}

// ── 玉石瓷換算（方案 A）：以下皆為 CSS px；呼叫端用 currentScreenCssScale 換回設計單位 ──

export type Rgba = [number, number, number, number];

export const CONFIRM_SKIN = {
    /** 面板與鈕的材質（同大廳彈窗：白瓷 porcelain） */
    material: 'porcelain',
    maxWidth: 560,
    /** 橫屏面板寬約螢幕的 84%，再封頂 maxWidth */
    widthRatio: 0.84,
    /** 直屏面板寬約螢幕九成（5483） */
    portraitWidthRatio: 0.9,
    /** 面板高上限：超過就縮到字級下限，仍放不下的內文改為框內收縮（不出框） */
    maxHeightRatio: 0.7,
    fallbackScreen: [390, 844] as const,
    pad: 20,
    /** 金框寬（外框露出的細金線） */
    rim: 2,
    titleGap: 8,
    bodyPad: 8,
    buttonsGap: 16,
    buttonGap: 12,
    buttonMinH: 44,
    buttonPad: 16,
    /** 並排時每顆鈕的最小寬；低於就上下排 */
    buttonMinRowW: 120,
    /** 直屏內文先用 17；長文放不下面板時才縮到 minBodyFont（15） */
    portraitBodyFont: 17,
    minBodyFont: 15,
    /** 直屏標題固定 21（不隨內文變） */
    portraitTitleFont: 21,
    /** 直屏鈕字 16 */
    portraitButtonFont: 16,
    minTitleFont: 18,
    minButtonFont: 16,
    titleLead: 1.35,
    bodyLead: 1.5,
    buttonLead: 1.3,
    frame: [201, 162, 86, 255] as Rgba,
    fill: [246, 242, 234, 255] as Rgba,
    ink: [43, 34, 26, 255] as Rgba,
    /** 材質未載入時的退路色；大廳主鈕貼圖本身為深藍綠，這裡只當退路 */
    primaryFill: [31, 78, 95, 255] as Rgba,
    primaryInk: [255, 255, 255, 255] as Rgba,
    /** 白玉石次鈕 */
    secondaryFill: [250, 248, 243, 255] as Rgba,
} as const;

function clampN(v: number, lo: number, hi: number): number {
    return Math.min(hi, Math.max(lo, v));
}

function isWideChar(cp: number): boolean {
    return cp >= 0x2e80 && cp <= 0xffef;
}

/**
 * 估行數（不量字，粗估）：中日韓與全形一字一個字級，其餘約 0.55 字級；
 * 另乘 1.08 保留換詞浪費。換行符 \n 強制換行。至少 1 行。
 */
export function estimateTextLines(text: string, width: number, fontSize: number): number {
    if (!(width > 0) || !(fontSize > 0)) return 1;
    let lines = 0;
    for (const seg of text.split('\n')) {
        let units = 0;
        for (const ch of seg) units += isWideChar(ch.codePointAt(0) ?? 0) ? fontSize : fontSize * 0.55;
        lines += Math.max(1, Math.ceil((units * 1.08) / width));
    }
    return Math.max(1, lines);
}

/** 材質沒給或沒載到時：仍回傳不透明底色（skin＝null 表示不套材質，保留底色） */
export function confirmSurface(material: string | null | undefined): { fill: Rgba; frame: Rgba; ink: Rgba; skin: string | null } {
    const skin = typeof material === 'string' && material.length > 0 ? material : null;
    return { fill: [...CONFIRM_SKIN.fill] as Rgba, frame: [...CONFIRM_SKIN.frame] as Rgba, ink: [...CONFIRM_SKIN.ink] as Rgba, skin };
}

export interface SkinBlock { y: number; w: number; h: number; font: number; lines: number }
export interface SkinButton { x: number; y: number; w: number; h: number }
/**
 * 確認鈕高的下限（CSS px）。直屏：至少 88 設計單位（TouchTargetMath.MIN_TOUCH_TARGET，換成 CSS 為 88×css）；
 * 橫屏維持 CONFIRM_SKIN.buttonMinH（44）。
 */
export function confirmButtonFloorCss(screenW: number, screenH: number, cssPerUnit: number): number {
    const base = CONFIRM_SKIN.buttonMinH;
    if (!(cssPerUnit > 0) || !(screenW > 0) || !(screenH > 0) || screenW > screenH) return base;
    return Math.max(base, PORTRAIT_TOUCH_UNITS * cssPerUnit);
}

/** 直屏點擊下限（設計單位）；與 ui/core/TouchTargetMath.ts 的 MIN_TOUCH_TARGET 同值 */
const PORTRAIT_TOUCH_UNITS = 88;

export interface ConfirmSkinLayout {
    panelW: number;
    panelH: number;
    innerW: number;
    innerH: number;
    rim: number;
    title: SkinBlock;
    body: SkinBlock;
    buttons: SkinButton[];
    buttonFont: number;
    layout: ConfirmButtonLayout;
    /** 內文超過螢幕 70%：面板已封頂，內文框縮到下限、其餘由框內收縮 */
    clipped: boolean;
}

/**
 * 玉石瓷版面（CSS px，原點在面板中心，y 向上）。
 * 寬＝螢幕 84%（橫屏封頂 560）；直屏字級固定（內文 17、標題 21、鈕 16），內文放不下才縮到 15；橫屏字級隨寬度；
 * 鈕高至少 44；內文依行數增高，總高封頂螢幕 70%。
 */
export function confirmSkinLayout(
    screenW: number,
    screenH: number,
    buttonCount: number,
    title: string,
    body: string,
    buttonLabels: readonly string[] = [],
    minButtonCss: number = CONFIRM_SKIN.buttonMinH,
): ConfirmSkinLayout {
    const sw = screenW > 0 ? screenW : CONFIRM_SKIN.fallbackScreen[0];
    const sh = screenH > 0 ? screenH : CONFIRM_SKIN.fallbackScreen[1];
    const wide = sw * CONFIRM_SKIN.widthRatio;
    const panelW = sw > sh ? Math.min(CONFIRM_SKIN.maxWidth, wide) : sw * CONFIRM_SKIN.portraitWidthRatio;
    const rim = CONFIRM_SKIN.rim;
    const contentW = panelW - rim * 2 - CONFIRM_SKIN.pad * 2;
    const count = Math.max(0, Math.floor(buttonCount));
    const labelOf = (i: number): string => buttonLabels[i] ?? '';
    const gap = CONFIRM_SKIN.buttonGap;
    const maxH = sh * CONFIRM_SKIN.maxHeightRatio;
    const portrait = sw <= sh;
    // 直屏：內文先 17，放不下才縮到 15；橫屏維持原本依寬度換算的字級
    const bodyCandidates = portrait
        ? [CONFIRM_SKIN.portraitBodyFont, CONFIRM_SKIN.minBodyFont]
        : [clampN(Math.round(sw / 26), CONFIRM_SKIN.minBodyFont, 18)];

    const measure = (bodyFont: number) => {
        const titleFont = portrait ? CONFIRM_SKIN.portraitTitleFont : clampN(bodyFont + 6, CONFIRM_SKIN.minTitleFont, 24);
        const buttonFont = portrait ? CONFIRM_SKIN.portraitButtonFont : clampN(bodyFont + 1, CONFIRM_SKIN.minButtonFont, 20);
        const eachW = count > 1 ? (contentW - gap * (count - 1)) / count : contentW;
        const rowFits = count <= 1 || (eachW >= CONFIRM_SKIN.buttonMinRowW
            && Array.from({ length: count }, (_, i) => estimateTextLines(labelOf(i), eachW - CONFIRM_SKIN.buttonPad, buttonFont)).every((n) => n <= 2));
        const layout: ConfirmButtonLayout = rowFits ? 'row' : 'stack';
        const btnW = layout === 'row' ? eachW : contentW;
        const btnHs = Array.from({ length: count }, (_, i) => Math.max(
            minButtonCss,
            estimateTextLines(labelOf(i), btnW - CONFIRM_SKIN.buttonPad, buttonFont) * buttonFont * CONFIRM_SKIN.buttonLead + 12,
        ));
        const btnsH = count === 0 ? 0 : layout === 'row' ? Math.max(...btnHs) : btnHs.reduce((a, b) => a + b, 0) + gap * (count - 1);
        const titleLines = estimateTextLines(title, contentW, titleFont);
        const bodyLines = estimateTextLines(body, contentW, bodyFont);
        const titleH = titleLines * titleFont * CONFIRM_SKIN.titleLead;
        const bodyNeed = bodyLines * bodyFont * CONFIRM_SKIN.bodyLead + CONFIRM_SKIN.bodyPad;
        const contentH = CONFIRM_SKIN.pad + titleH + CONFIRM_SKIN.titleGap + bodyNeed + (count > 0 ? CONFIRM_SKIN.buttonsGap + btnsH : 0) + CONFIRM_SKIN.pad;
        const wantH = contentH + rim * 2;
        return { bodyFont, titleFont, buttonFont, eachW, layout, btnHs, btnsH, titleLines, bodyLines, titleH, bodyNeed, wantH };
    };
    const picked = bodyCandidates.map(measure).find((m) => m.wantH <= maxH) ?? measure(bodyCandidates[bodyCandidates.length - 1]);
    const { bodyFont, titleFont, buttonFont, eachW, layout, btnHs, btnsH, titleLines, bodyLines, titleH, bodyNeed, wantH } = picked;
    const clipped = wantH > maxH;
    const panelH = clipped ? maxH : wantH;
    const bodyH = clipped ? Math.max(bodyFont * CONFIRM_SKIN.bodyLead, bodyNeed - (wantH - maxH)) : bodyNeed;

    const titleTop = panelH / 2 - rim - CONFIRM_SKIN.pad;
    const titleY = titleTop - titleH / 2;
    const bodyTop = titleTop - titleH - CONFIRM_SKIN.titleGap;
    const bodyY = bodyTop - bodyH / 2;
    const bottom = -panelH / 2 + rim + CONFIRM_SKIN.pad;
    const buttons: SkinButton[] = [];
    if (layout === 'row') {
        const y = bottom + btnsH / 2;
        for (let i = 0; i < count; i++) {
            buttons.push({ x: -contentW / 2 + eachW / 2 + i * (eachW + gap), y, w: eachW, h: btnsH });
        }
    } else {
        let cursor = bottom + btnsH;
        for (let i = 0; i < count; i++) {
            buttons.push({ x: 0, y: cursor - btnHs[i] / 2, w: contentW, h: btnHs[i] });
            cursor -= btnHs[i] + gap;
        }
    }
    return {
        panelW,
        panelH,
        innerW: panelW - rim * 2,
        innerH: panelH - rim * 2,
        rim,
        title: { y: titleY, w: contentW, h: titleH, font: titleFont, lines: titleLines },
        body: { y: bodyY, w: contentW, h: bodyH, font: bodyFont, lines: bodyLines },
        buttons,
        buttonFont,
        layout,
        clipped,
    };
}

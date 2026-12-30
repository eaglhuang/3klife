// @spec-source → PROG-2-10988：生活圈版面審查未修風險（點擊熱區、字級下限、欠薪徽章位置與寬度）
/**
 * LifeLayoutMetrics — 生活圈畫面的版面數學（純函式，不依賴 cc，tests 直接跑）。
 *
 * 原則：版面全走父節點寬高比例；只有「點擊熱區下限」與「可讀字級下限」是實體尺寸約束，集中在這裡。
 * Cocos 端（cocos/LifeMarketSellPanel.ts、components/SalaryArrearsBadge.ts、components/TreasuryStatusWidget.ts）只套用結果。
 */

/** 點擊熱區下限（物理像素語意，對齊手機可點的最小尺寸）；視覺可以比它小。 */
export const MIN_TOUCH_PX = 44;
/** 可讀字級下限；任何玩家可見文字不得縮到這以下。 */
export const MIN_READABLE_FONT_PX = 11;

export interface Size {
    readonly w: number;
    readonly h: number;
}

export interface Rect {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
}

// ---------- 點擊熱區 ----------

/** 熱區尺寸：不小於視覺尺寸，也不小於 minTouch。 */
export function touchAreaSize(visualW: number, visualH: number, minTouch: number = MIN_TOUCH_PX): Size {
    return { w: Math.max(visualW, minTouch), h: Math.max(visualH, minTouch) };
}

/** 熱區矩形（與視覺同中心）：回傳相對於視覺左下角的 x、y，方便掛在同一父節點下。 */
export function touchAreaRect(visual: Rect, minTouch: number = MIN_TOUCH_PX): Rect {
    const hit = touchAreaSize(visual.w, visual.h, minTouch);
    return {
        x: visual.x + visual.w / 2 - hit.w / 2,
        y: visual.y + visual.h / 2 - hit.h / 2,
        w: hit.w,
        h: hit.h,
    };
}

// ---------- 出售面板版面（雜貨鋪） ----------

/** 出售面板比例（相對於面板根節點；原點左下）。卡片、標題、列、腳列都是比例。 */
export const SELL_PANEL_RATIO = {
    cardW: 0.92,
    cardH: 0.96,
    titleH: 0.10,
    footH: 0.14,
    rowFill: 0.92,
    btnFill: 0.9,
    closeFill: 0.7,
} as const;

export interface SellPanelLayout {
    readonly cardW: number;
    readonly cardH: number;
    readonly cardX: number;
    readonly cardY: number;
    /** 列距（相鄰列中心距）：由列區高度平分，保證不小於 MIN_TOUCH_PX（能放下時） */
    readonly rowPitch: number;
    readonly rowH: number;
    readonly footH: number;
    readonly titleH: number;
    readonly listTop: number;
}

/** 依面板寬高算出卡片與列距（卡片內座標，原點左下）。rows 為列數上限。 */
export function sellPanelLayout(panelW: number, panelH: number, rows: number): SellPanelLayout {
    const cardW = panelW * SELL_PANEL_RATIO.cardW;
    const cardH = panelH * SELL_PANEL_RATIO.cardH;
    const titleH = cardH * SELL_PANEL_RATIO.titleH;
    const footH = cardH * SELL_PANEL_RATIO.footH;
    const listTop = cardH - titleH;
    const listH = listTop - footH;
    const rowPitch = listH / Math.max(1, rows);
    return {
        cardW,
        cardH,
        cardX: (panelW - cardW) / 2,
        cardY: (panelH - cardH) / 2,
        rowPitch,
        rowH: rowPitch * SELL_PANEL_RATIO.rowFill,
        footH,
        titleH,
        listTop,
    };
}

// ---------- 文字寬度與徽章 ----------

const CJK_RE = /[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/;

/** 粗估文字寬（CJK 一字約一個字級，拉丁數字約 0.6 個字級，空白約 0.3）。僅用於徽章寬度估算。 */
export function estimateTextWidth(text: string, fontSize: number): number {
    let w = 0;
    for (let i = 0; i < text.length; i++) {
        const ch = text.charAt(i);
        if (CJK_RE.test(ch)) w += fontSize;
        else if (ch === ' ') w += fontSize * 0.3;
        else w += fontSize * 0.6;
    }
    return w;
}

/** 徽章寬度隨文字：文字寬加左右內距，夾在 [minW, maxW]。maxW 小於 minW 時以 minW 為準。 */
export function fitBadgeWidth(text: string, fontSize: number, padX: number, minW: number, maxW: number): number {
    const want = estimateTextWidth(text, fontSize) + padX * 2;
    return Math.min(Math.max(want, minW), Math.max(minW, maxW));
}

/** 欠薪徽章頂距：放在府庫條下方（府庫條頂距＋府庫條高＋間距）；府庫條展開時高度變大，徽章跟著下移。 */
export function badgeTopBelowPanel(panelTop: number, panelHeight: number, gap: number): number {
    return panelTop + panelHeight + gap;
}

// ---------- 生活圈府庫條（右上角，貼在時段徽章正下方） ----------

/** 府庫條與時段徽章之間的間距佔短邊比例（最小 4 物理像素）。 */
const TREASURY_GAP_RATIO = 0.012;
/** 府庫條字級：隨畫面短邊縮放，夾在 [16, 22]，不低於 MIN_READABLE_FONT_PX。 */
const TREASURY_FONT_MIN = 16;
const TREASURY_FONT_MAX = 22;
const TREASURY_PAD_X = 12;
/** 府庫條最寬不超過畫面寬的一半，避免蓋住左側的除錯鈕與人物。 */
const TREASURY_MAX_WIDTH_RATIO = 0.5;

export interface TreasuryBarLayout {
    readonly fontSize: number;
    /** 數字條（黃金、銀兩）；右緣與時段徽章右緣對齊 */
    readonly bar: Rect;
    /** 欠薪小紅點與季數（有欠薪才給）；排在數字條左側、同一列 */
    readonly arrears: Rect | null;
}

/** 府庫條字級：依畫面短邊，夾在 [TREASURY_FONT_MIN, TREASURY_FONT_MAX]。 */
export function treasuryBarFontSize(viewW: number, viewH: number): number {
    const short = Math.min(viewW, viewH);
    return Math.min(TREASURY_FONT_MAX, Math.max(TREASURY_FONT_MIN, short * 0.045));
}

/**
 * 府庫條版面（座標原點左下，與 ResolvedLifeLayout 相同）。
 * badge 為時段徽章矩形；府庫條放在它正下方、右緣對齊，寬度隨文字、夾在 [徽章寬, 畫面寬 × 0.5]。
 * 欠薪（arrearsText 非 null）排在數字條左側同一列，不增加列高，不往下占到抽屜頂緣。
 */
export function treasuryBarLayout(
    badge: Rect,
    viewW: number,
    viewH: number,
    barText: string,
    arrearsText: string | null,
): TreasuryBarLayout {
    const fontSize = treasuryBarFontSize(viewW, viewH);
    const gap = Math.max(4, Math.min(viewW, viewH) * TREASURY_GAP_RATIO);
    const barH = fontSize * 1.7;
    const barW = fitBadgeWidth(barText, fontSize, TREASURY_PAD_X, badge.w, viewW * TREASURY_MAX_WIDTH_RATIO);
    const right = badge.x + badge.w;
    const barTop = badge.y - gap;
    const bar: Rect = { x: right - barW, y: barTop - barH, w: barW, h: barH };
    let arrears: Rect | null = null;
    if (arrearsText !== null) {
        const dotSpace = fontSize * 0.9;
        const aW = fitBadgeWidth(arrearsText, fontSize, TREASURY_PAD_X, fontSize * 3, viewW * 0.25) + dotSpace;
        arrears = { x: bar.x - gap - aW, y: bar.y, w: aW, h: barH };
    }
    return { fontSize, bar, arrears };
}

/** 府庫數字變動方向：數字第一次出現或沒變化不算變動。prev 為 null 表示尚未有值（不放大）。 */
export function treasuryChangeKind(prev: number | null, next: number | null): 'none' | 'up' | 'down' {
    if (prev === null || next === null || prev === next) return 'none';
    return next > prev ? 'up' : 'down';
}

/** 變動放大：時間軸 0→duration 內先放大到 peak 再縮回 1，超過 duration 為 1。 */
export function treasuryPulseScale(elapsed: number, duration: number, peak: number): number {
    if (duration <= 0 || elapsed >= duration || elapsed < 0) return 1;
    const t = elapsed / duration;
    const tri = t < 0.5 ? t * 2 : (1 - t) * 2;
    return 1 + (peak - 1) * tri;
}

// ---------- 出售面板空狀態引導（雜貨鋪庫房無成品時） ----------

/** 空狀態區比例（卡片內座標，原點左下）：文字區與引導按鈕置於卡片中段，不碰標題與腳列。 */
export const SELL_EMPTY_GUIDE_RATIO = {
    textX: 0.05,
    textW: 0.90,
    textY: 0.40,
    textH: 0.16,
    btnY: 0.22,
    btnH: 0.12,
    btnW: 0.34,
} as const;

export interface SellEmptyGuideLayout {
    readonly text: Rect;
    /** 視覺按鈕（熱區請再套 touchAreaRect） */
    readonly btn: Rect;
}

export function sellEmptyGuideLayout(cardW: number, cardH: number): SellEmptyGuideLayout {
    const R = SELL_EMPTY_GUIDE_RATIO;
    const btnW = cardW * R.btnW;
    return {
        text: { x: cardW * R.textX, y: cardH * R.textY, w: cardW * R.textW, h: cardH * R.textH },
        btn: { x: (cardW - btnW) / 2, y: cardH * R.btnY, w: btnW, h: cardH * R.btnH },
    };
}

// ---------- 街上小面板（店面、無人可練等）：標題、內文、狀態字、按鈕列 ----------

/** 小面板每列最多放幾顆按鈕；超過就換列，避免 5 顆擠在同一列把字縮到看不見。 */
export const INFO_PANEL_MAX_PER_ROW = 3;
/** 小面板內文最小高度：兩行 28 字級（行高 1.2）。 */
export const INFO_PANEL_BODY_MIN_H = 64;

export interface InfoPanelLayout {
    readonly cardW: number;
    readonly cardH: number;
    /** 以下矩形都在卡片內座標（原點左下） */
    readonly title: Rect;
    readonly body: Rect;
    /** 沒有狀態字時為 null */
    readonly status: Rect | null;
    /** 依傳入順序，左到右、上到下 */
    readonly buttons: readonly Rect[];
}

/**
 * 街上小面板的版面（純函式）。
 * 舊版把標題與內文用 fitLabel 重設成卡片左下角，結果字壓在按鈕列上（12/07 實測 1920x1080 與 812x375 都中）；
 * 這裡把每個區塊的位置一次算好：標題在上、內文在中、狀態字在按鈕列上方、按鈕列在最下。
 * 按鈕高度不低於 MIN_TOUCH_PX；按鈕多時分列，每列最多 INFO_PANEL_MAX_PER_ROW 顆。
 */
export function infoPanelLayout(viewW: number, viewH: number, buttonCount: number, hasStatus: boolean): InfoPanelLayout {
    const cardW = Math.max(360, Math.min(viewW * 0.5, 760));
    const pad = cardW * 0.06;
    const innerW = cardW - pad * 2;
    const gap = Math.max(8, cardW * 0.02);
    const count = Math.max(1, Math.floor(buttonCount));
    const rows = Math.ceil(count / INFO_PANEL_MAX_PER_ROW);
    const btnH = Math.max(MIN_TOUCH_PX, Math.min(64, viewH * 0.075));
    const titleH = Math.max(34, viewH * 0.06);
    const statusH = hasStatus ? Math.max(26, viewH * 0.04) : 0;
    const bottomPad = pad * 0.8;
    const btnBlockH = rows * btnH + (rows - 1) * gap;
    const needH = bottomPad + btnBlockH + gap + (hasStatus ? statusH + gap : 0) + INFO_PANEL_BODY_MIN_H + gap + titleH + bottomPad;
    const cardH = Math.min(Math.max(240, viewH * 0.42, needH), Math.max(needH, viewH * 0.92));

    const buttons: Rect[] = [];
    for (let i = 0; i < count; i++) {
        const row = Math.floor(i / INFO_PANEL_MAX_PER_ROW);
        const inRow = Math.min(INFO_PANEL_MAX_PER_ROW, count - row * INFO_PANEL_MAX_PER_ROW);
        const col = i - row * INFO_PANEL_MAX_PER_ROW;
        const w = (innerW - gap * (inRow - 1)) / inRow;
        buttons.push({ x: pad + col * (w + gap), y: bottomPad + (rows - 1 - row) * (btnH + gap), w, h: btnH });
    }
    let cursor = bottomPad + btnBlockH + gap; // 按鈕列上緣再加間距
    let status: Rect | null = null;
    if (hasStatus) {
        status = { x: pad, y: cursor, w: innerW, h: statusH };
        cursor += statusH + gap;
    }
    const title: Rect = { x: pad, y: cardH - bottomPad - titleH, w: innerW, h: titleH };
    const bodyTop = title.y - gap;
    const body: Rect = { x: pad, y: cursor, w: innerW, h: bodyTop - cursor };
    return { cardW, cardH, title, body, status, buttons };
}

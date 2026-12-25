/**
 * LineageTreeCellLayout — 傳承頁 7 格的尺寸與字級（純資料、不依賴 cc，方便單元測試）。
 *
 * 格位置來自 LineageTreePageModel 的錨點比例（xFrac／yFrac）；本檔只負責把比例換成像素。
 * 格寬取「相鄰欄距」的比例，並設上限，保證同一排相鄰兩格不會互相蓋住（欄距 = 0.25 × 可排版寬，格寬 ≤ 0.18 × 宿主寬）。
 * 左側留 LINEAGE_LEFT_RESERVE_FRAC 給功能鈕欄，格位置整體右移。
 * 字級跟著格高、格寬走（相對比例），不寫死單一寬度；窄螢幕時格與字等比縮小。
 */

/** 格寬、格高的上限（設計像素）；寬螢幕不會把格放到過大 */
export const LINEAGE_CELL_MAX_W = 260;
export const LINEAGE_CELL_MAX_H = 240;
/**
 * 左側保留寬（佔宿主寬）：武將詳情左側功能鈕欄（武將日誌／寄宿戰魂／版本圖鑑／總 TP／專家）蓋在這一帶，
 * 格位置一律從這條線右側開始排，避免第一排前輩格被鈕遮住（PROG-2-10839 前後修正）。
 */
export const LINEAGE_LEFT_RESERVE_FRAC = 0.2;
/** 格寬、格高佔宿主的比例；寬 0.18 < 欄距 0.25 × 0.8 = 0.20，保證同排不重疊 */
export const LINEAGE_CELL_W_FRAC = 0.18;
export const LINEAGE_CELL_H_FRAC = 0.22;

export interface LineageCellSize {
    width: number;
    height: number;
    /** 人名字級（相對格高） */
    nameFont: number;
    /** 頭銜與摘要字級（相對格高） */
    subFont: number;
    /** 道場卡：稱呼、名字、摘要、師恩各占四分之一高，矮卡也不互相蓋住 */
    slots?: boolean;
}

/** 依宿主寬高算出一格的尺寸與字級。宿主尺寸為 0 時回傳 0 尺寸（呼叫端自行略過）。 */
export function lineageCellSize(hostWidth: number, hostHeight: number): LineageCellSize {
    const width = Math.max(0, Math.min(LINEAGE_CELL_MAX_W, hostWidth * LINEAGE_CELL_W_FRAC));
    const height = Math.max(0, Math.min(LINEAGE_CELL_MAX_H, hostHeight * LINEAGE_CELL_H_FRAC));
    return {
        width,
        height,
        nameFont: Math.round(height * 0.2),
        subFont: Math.round(height * 0.14),
    };
}

/** 錨點比例（0～1，整個宿主寬）→ 相對宿主中心的像素座標（x 向右、y 向上為正）；x 先平移到左側保留寬之後。 */
export function lineageCellCenter(xFrac: number, yFrac: number, hostWidth: number, hostHeight: number, reserve: number = LINEAGE_LEFT_RESERVE_FRAC): { x: number; y: number } {
    const xOnHost = reserve + xFrac * (1 - reserve);
    return { x: (xOnHost - 0.5) * hostWidth, y: (0.5 - yFrac) * hostHeight };
}

/** 傳承／道場整頁的分區尺寸（畫布單位） */
export interface LineagePageMetrics {
    portrait: boolean;
    /** 左側保留寬比例：直拿沒有功能鈕欄，不保留 */
    reserve: number;
    tabH: number;
    tabButtonH: number;
    tabW: number;
    footerH: number;
    footerButtonH: number;
    /** 頁尾按鈕列、門第文字列的中心（相對頁面下緣往上） */
    footerButtonY: number;
    clanY: number;
    footerFont: number;
    hintFont: number;
    pagerH: number;
    cell: LineageCellSize;
}

/** 直拿的最低字級（360 寬手機上 40 設計單位約 13～14px） */
export const LINEAGE_PORTRAIT_MIN_FONT = 44;

/**
 * 依整頁宿主寬高分直橫算分區與字級；高度遠大於寬度才算直式。
 * findRow：道場頁要放找人鈕，頁尾加高——直拿在按鈕列上方多一列，橫拿與按鈕同一列。
 */
export function lineagePageMetrics(width: number, height: number, findRow = false): LineagePageMetrics {
    if (height > width * 1.2) {
        const k = Math.min(1, height / 1900);
        const tabH = 210 * k;
        const buttonBar = 200 * k;
        // 找人鈕（共用元件，直式高約 166、底距 39）避開按鈕列後往上一格，整顆落在這一列
        const clanRow = findRow ? 200 : 70 * k;
        const footerH = buttonBar + clanRow;
        const bodyH = height - tabH - footerH;
        return {
            portrait: true, reserve: 0,
            tabH, tabButtonH: 180 * k, tabW: width * 0.27,
            footerH, footerButtonH: 180 * k, footerButtonY: buttonBar / 2, clanY: buttonBar + clanRow / 2,
            footerFont: LINEAGE_PORTRAIT_MIN_FONT, hintFont: LINEAGE_PORTRAIT_MIN_FONT,
            pagerH: 180 * k,
            cell: { width: width * 0.232, height: Math.min(340, bodyH * 0.2), nameFont: 56, subFont: LINEAGE_PORTRAIT_MIN_FONT },
        };
    }
    // 橫拿：手機高度的畫面（≥900）把分頁鈕與頁尾鈕墊高到好按
    const tall = height >= 900;
    const tabH = tall ? 140 : height * 0.09;
    const footerH = findRow ? 170 : tall ? 120 : height * 0.05;
    // 找人鈕固定在右下（底距約 39、高約 127），頁尾鈕與它同一條水平線
    const footerY = findRow ? 102 : footerH / 2;
    const bodyH = height - tabH - footerH;
    const base = lineageCellSize(width, bodyH);
    const cell = tall
        ? { width: base.width, height: Math.min(LINEAGE_CELL_MAX_H, bodyH * 0.26), nameFont: 44, subFont: 36 }
        : base;
    return {
        portrait: false, reserve: LINEAGE_LEFT_RESERVE_FRAC,
        tabH, tabButtonH: tabH * (tall ? 0.9 : 0.75), tabW: width * 0.16,
        footerH, footerButtonH: findRow ? 110 : footerH * (tall ? 0.9 : 0.8), footerButtonY: footerY, clanY: footerY,
        footerFont: tall || findRow ? 36 : Math.round(footerH * 0.45), hintFont: tall ? 36 : Math.round(bodyH * 0.026),
        pagerH: tall ? 100 : bodyH * 0.07,
        cell,
    };
}

/** 道場頁各排中心 y（內容區中心原點，向上為正）與卡高 */
export interface LineageHouseRows {
    cardH: number;
    parentY: number;
    selfY: number;
    spousePagerY: number;
    childY: number;
    childPagerY: number;
    candidatesY: number;
}

/** 由上往下堆：父母、本人、[配偶換批]、子女、[子女換批]、[候補名單]；卡高吃剩下的空間，整疊垂直置中 */
export function lineageHouseRows(
    bodyH: number, cardMaxH: number, pagerH: number, spousePager: boolean, childPager: boolean, candidatesH: number,
): LineageHouseRows {
    const gap = 12;
    const extras = [spousePager ? pagerH : 0, childPager ? pagerH : 0, candidatesH].filter((h) => h > 0);
    const gaps = gap * (2 + extras.length);
    const cardH = Math.max(0, Math.min(cardMaxH, (bodyH - gaps - extras.reduce((a, b) => a + b, 0)) / 3));
    let edge = (cardH * 3 + extras.reduce((a, b) => a + b, 0) + gaps) / 2;
    const take = (h: number): number => {
        if (h <= 0) return 0;
        const center = edge - h / 2;
        edge -= h + gap;
        return center;
    };
    const parentY = take(cardH);
    const selfY = take(cardH);
    const spousePagerY = take(spousePager ? pagerH : 0);
    const childY = take(cardH);
    const childPagerY = take(childPager ? pagerH : 0);
    return { cardH, parentY, selfY, spousePagerY, childY, childPagerY, candidatesY: take(candidatesH) };
}

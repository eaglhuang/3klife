/**
 * WorkMiniGameLayout — 打工小遊戲（鐵匠／釣魚）畫面版面的純函式（不依賴 cc）。
 *
 * 輸入實際視窗尺寸（設計單位，view.getVisibleSize），輸出各元件矩形（原點在畫面中心，y 向上）。
 * 畫面 WorkMiniGame.ts 直接用這裡的結果排版；測試用同一份算法驗證。
 * 四邊都留 WORK_MINI_SAFE 安全邊距（瀏海、圓角、觸控邊緣）；元件必須落在安全框內。
 * 直式（高 ≥ 寬）與橫式（寬 > 高）各一套排法：
 *   直式：返回鍵右上；上方標題＋一行玩法；中間玩法區；下方大按鈕與結果。
 *   橫式：左欄標題／玩法／結果，右欄玩法區與大按鈕；返回鍵在右上角、位於右欄上方。
 */

export interface WorkMiniRect {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
}

export interface WorkMiniLayout {
    readonly orientation: 'portrait' | 'landscape';
    /** 上方進度標題 */
    readonly top: WorkMiniRect;
    /** 一行玩法＋工錢說明 */
    readonly info: WorkMiniRect;
    /** 玩法區（鐵砧條／水面） */
    readonly visual: WorkMiniRect;
    /** 結算／提示文字 */
    readonly result: WorkMiniRect;
    /** 大按鈕（錘／收竿） */
    readonly hit: WorkMiniRect;
    /** 返回鍵（右上） */
    readonly leave: WorkMiniRect;
}

/** 觸控最小邊長（設計單位） */
export const WORK_MINI_TOUCH_MIN = 44;
/** 四邊安全邊距（設計單位）：不貼邊，避開瀏海與圓角 */
export const WORK_MINI_SAFE = 24;
/** 按鈕文字與按鈕邊的最小留白（每側） */
export const WORK_MINI_LABEL_PAD = 10;

/**
 * 估算單行文字寬度（設計單位）：CJK／全形約 1 個字級，ASCII 約 0.6 個字級，空白 0.3。
 * 用來檢查按鈕文字放得進去（超出時 Label 以 SHRINK 縮放）。
 */
export function workMiniTextWidth(text: string, fontSize: number): number {
    let em = 0;
    for (const ch of text) {
        const cp = ch.codePointAt(0) ?? 0;
        if (cp === 0x20) em += 0.3;
        else if (cp < 0x80) em += 0.6;
        else em += 1;
    }
    return em * fontSize;
}

/**
 * 文字字級自動縮放（C 規範）：預留 1.5 倍字寬，寬度不夠就縮字，最小 12。
 * 用 workMiniTextWidth 估寬；boxW 為文字框寬（設計單位）。
 */
export function workMiniFitFont(text: string, boxW: number, maxSize: number): number {
    const perEm = workMiniTextWidth(text, 1) * 1.5;
    if (perEm <= 0) return maxSize;
    const fit = Math.floor(boxW / perEm);
    return Math.max(12, Math.min(maxSize, fit));
}

function rect(x: number, y: number, w: number, h: number): WorkMiniRect {
    return { x, y, w, h };
}

export function workMiniLayout(vw: number, vh: number): WorkMiniLayout {
    const hw = vw / 2;
    const hh = vh / 2;
    const S = WORK_MINI_SAFE;
    if (vh >= vw) {
        const leave = rect(hw - S - 70, hh - S - 28, 140, 56);
        const top = rect(0, hh - 130, vw - 2 * S, 90);
        const info = rect(0, top.y - 45 - S / 2 - 55, vw - 2 * S, 110);
        const hit = rect(0, -hh + S + 60, Math.min(vw - 2 * S, 320), 120);
        const result = rect(0, hit.y + 60 + S / 2 + 40, vw - 2 * S, 80);
        const visTop = info.y - 55 - S / 2;
        const visBottom = result.y + 40 + S / 2;
        const visual = rect(0, (visTop + visBottom) / 2, vw - 2 * S, visTop - visBottom);
        return { orientation: 'portrait', top, info, visual, result, hit, leave };
    }
    // 橫式：左欄 [-hw+S, -GAP]，右欄 [GAP, hw-S]
    const GAP = 8;
    const leave = rect(hw - S - 70, hh - S - 28, 140, 56);
    const rightL = GAP;
    const rightR = hw - S;
    const rightCx = (rightL + rightR) / 2;
    const rightW = rightR - rightL;
    const hit = rect(rightCx, -hh + S + 60, Math.min(200, rightW), 120);
    const leftL = -hw + S;
    const leftR = -GAP;
    const leftW = leftR - leftL;
    const leftCx = (leftL + leftR) / 2;
    // 左欄由上而下：標題、玩法、結果；上下都在安全框內
    const topY = hh - S;
    const top = rect(leftCx, topY - 40, leftW, 80);
    const info = rect(leftCx, top.y - 40 - GAP - 85, leftW, 170);
    const result = rect(leftCx, -hh + S + 35, leftW, 70);
    // 右欄玩法區：介於返回鍵下緣與大按鈕上緣之間
    const visTop = leave.y - leave.h / 2 - 12;
    const visBottom = hit.y + hit.h / 2 + 12;
    const visual = rect(rightCx, (visTop + visBottom) / 2, rightW - 40, visTop - visBottom);
    return { orientation: 'landscape', top, info, visual, result, hit, leave };
}

/** 文字字級（設計單位）：直式沿用原值；橫式 info 37、top／result 40（畫面縮放約 0.38）。 */
export interface WorkMiniFontSizes { readonly top: number; readonly info: number; readonly result: number }

export function workMiniFontSizes(orientation: 'portrait' | 'landscape'): WorkMiniFontSizes {
    return orientation === 'landscape'
        ? { top: 40, info: 37, result: 40 }
        : { top: 34, info: 26, result: 34 };
}

/** 矩形是否完全在視窗內（含邊界） */
export function rectInside(r: WorkMiniRect, vw: number, vh: number): boolean {
    return r.x - r.w / 2 >= -vw / 2 && r.x + r.w / 2 <= vw / 2 &&
        r.y - r.h / 2 >= -vh / 2 && r.y + r.h / 2 <= vh / 2;
}

/** 矩形是否完全在安全框內（視窗四邊各內縮 WORK_MINI_SAFE） */
export function rectInSafe(r: WorkMiniRect, vw: number, vh: number): boolean {
    return rectInside(r, vw - 2 * WORK_MINI_SAFE, vh - 2 * WORK_MINI_SAFE);
}

/** 兩矩形是否重疊（邊相接不算） */
export function rectsOverlap(a: WorkMiniRect, b: WorkMiniRect): boolean {
    return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
}

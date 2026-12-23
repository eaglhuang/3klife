/**
 * WorkMiniGameLayout — 打工小遊戲（鐵匠／釣魚）畫面版面的純函式（不依賴 cc）。
 *
 * 輸入實際視窗尺寸（像素），輸出各元件矩形（原點在畫面中心，y 向上）。
 * 畫面 WorkMiniGame.ts 直接用這裡的結果排版；測試用同一份算法驗證。
 * 直式（高 ≥ 寬）與橫式（寬 > 高）各一套排法：
 *   直式：返回鍵右上；上方標題＋一行玩法；中間玩法區；下方大按鈕與結果。
 *   橫式：左欄文字與結果、右欄玩法區與大按鈕；返回鍵右上。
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

/** 觸控最小邊長（像素） */
export const WORK_MINI_TOUCH_MIN = 44;

function rect(x: number, y: number, w: number, h: number): WorkMiniRect {
    return { x, y, w, h };
}

export function workMiniLayout(vw: number, vh: number): WorkMiniLayout {
    const hw = vw / 2;
    const hh = vh / 2;
    if (vh >= vw) {
        const m = 16;
        const leave = rect(hw - m - 60, hh - m - 28, 120, 56);
        const top = rect(0, hh - 130, vw - 2 * m, 90);
        const info = rect(0, top.y - 45 - m - 55, vw - 2 * m, 110);
        const hit = rect(0, -hh + m + 60, Math.min(vw - 2 * m, 320), 120);
        const result = rect(0, hit.y + 60 + m + 40, vw - 2 * m, 80);
        const visTop = info.y - 55 - m;
        const visBottom = result.y + 40 + m;
        const visual = rect(0, (visTop + visBottom) / 2, vw - 2 * m, visTop - visBottom);
        return { orientation: 'portrait', top, info, visual, result, hit, leave };
    }
    const m = 12;
    const leave = rect(hw - m - 55, hh - m - 25, 110, 50);
    const hit = rect(hw - m - 100, -hh + m + 60, 200, 120);
    const leftX0 = -hw + m;
    const leftX1 = hit.x - hit.w / 2 - m;
    const leftW = leftX1 - leftX0;
    const leftX = (leftX0 + leftX1) / 2;
    const top = rect(leftX, hh - m - 45, leftW, 90);
    const info = rect(leftX, top.y - 45 - m - 55, leftW, 110);
    const result = rect(leftX, -hh + m + 40, leftW, 80);
    const visTop = leave.y - 25 - m;
    const visBottom = hit.y + 60 + m;
    const visual = rect(hit.x, (visTop + visBottom) / 2, 200, visTop - visBottom);
    return { orientation: 'landscape', top, info, visual, result, hit, leave };
}

/** 矩形是否完全在視窗內（含邊界） */
export function rectInside(r: WorkMiniRect, vw: number, vh: number): boolean {
    return r.x - r.w / 2 >= -vw / 2 && r.x + r.w / 2 <= vw / 2 &&
        r.y - r.h / 2 >= -vh / 2 && r.y + r.h / 2 <= vh / 2;
}

/** 兩矩形是否重疊（邊相接不算） */
export function rectsOverlap(a: WorkMiniRect, b: WorkMiniRect): boolean {
    return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
}

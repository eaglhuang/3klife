// @spec-source → 主戰場UI規格書.md §4.1 Toast 提示（doc_ui_0001，PROG-2-10311）
/**
 * ToastPlacement — 全遊戲提示（toast）的位置與等級設定（純邏輯，不依賴 cc）。
 *
 * 一處設定：所有 SHOW_TOAST 都由 ToastMessage 顯示，位置與等級規則都在這裡。
 * - 一般提示（normal）：畫面中上方（離頂端約 28% 高度）、水平置中。
 * - 整頁或彈窗開著：不分等級，停在頁首列正下方的空白處，不蓋標題、內文與按鈕（toastBelowHeader）。
 * - 重要提示（important）：整個畫面蓋半透明黑幕，提示停在畫面中央；點一下或時間到消失。
 * 位置一律用「畫面比例」，不寫死像素與橫式，日後改直式只換這份資料。
 *
 * Unity 對照：像 ScriptableObject 設定檔＋一個 NotificationLevel enum。
 */

export type ToastLevel = 'normal' | 'important';

export interface ToastPlacementConfig {
    /** 一般提示中心離畫面頂端的距離（佔畫面高度比例） */
    normalTopRatio: number;
    /** 直式畫面（高>寬）的一般提示位置：放高一點，避開大廳上方的按鈕列 */
    portraitNormalTopRatio: number;
    /** 重要提示中心離畫面頂端的距離（0.5＝正中央） */
    importantTopRatio: number;
    /** 水平偏移（佔畫面寬度比例，正右負左；0＝置中） */
    xOffsetRatio: number;
    /** 重要提示的黑幕顏色（RGBA 0～255） */
    dim: { r: number; g: number; b: number; a: number };
    /** 重要提示最短停留（秒）：避免一出現就被連點跳過 */
    importantMinHoldSec: number;
    /** 呼叫端沒給時長時，重要提示的停留秒數 */
    importantDefaultHoldSec: number;
    /** 重要提示的字級放大倍率 */
    importantScale: number;
}

export const TOAST_PLACEMENT: Readonly<ToastPlacementConfig> = Object.freeze({
    normalTopRatio: 0.28,
    portraitNormalTopRatio: 0.17,
    importantTopRatio: 0.5,
    xOffsetRatio: 0,
    dim: { r: 0, g: 0, b: 0, a: 170 },
    importantMinHoldSec: 0.6,
    importantDefaultHoldSec: 3,
    importantScale: 1.15,
});

/** 學府手機直式時一般提示中心離頂端的比例（只在學府手機版開著時使用，全域常數不動） */
export const ACADEMY_MOBILE_PORTRAIT_TOP_RATIO = 0.25;

/** 學府手機版是否正在畫面上（由學府頁面設定；離開學府時還原為 false） */
let academyMobileToastOn = false;
export function setAcademyMobileToastOn(on: boolean): void { academyMobileToastOn = on; }
/** 學府手機直式一般提示的中心比例（由學府版面算出；沒設定時用 ACADEMY_MOBILE_PORTRAIT_TOP_RATIO） */
let academyMobileToastRatio = ACADEMY_MOBILE_PORTRAIT_TOP_RATIO;
export function setAcademyMobileToastTopRatio(r: number): void {
    if (Number.isFinite(r) && r > 0 && r < 1) academyMobileToastRatio = r;
}
export function academyMobileToastTopRatioNow(): number { return academyMobileToastRatio; }
export function isAcademyMobileToastOn(): boolean { return academyMobileToastOn; }

/** 把事件傳來的等級字串收斂成合法值；未知一律當一般提示 */
export function toastLevelOf(level: unknown): ToastLevel {
    return level === 'important' ? 'important' : 'normal';
}

/**
 * 提示中心相對「容器中心」的偏移（x 向右為正、y 向上為正）。
 * 容器尺寸無效時回傳 (0, 0)（呼叫端沿用現有位置）。
 */
export function toastOffsetFromCenter(
    level: ToastLevel,
    containerWidth: number,
    containerHeight: number,
    config: Readonly<ToastPlacementConfig> = TOAST_PLACEMENT,
    academyMobile = false,
): { x: number; y: number } {
    if (!(containerWidth > 0) || !(containerHeight > 0)) return { x: 0, y: 0 };
    const portrait = containerHeight > containerWidth;
    let normalRatio = portrait ? config.portraitNormalTopRatio : config.normalTopRatio;
    // 學府手機直式：一般提示下移，避開頂部說明卡，也不蓋底部按鈕（只影響一般提示）
    if (academyMobile && portrait && level === 'normal') normalRatio = academyMobileToastRatio;
    const topRatio = level === 'important' ? config.importantTopRatio : normalRatio;
    return { x: containerWidth * config.xOffsetRatio, y: containerHeight * (0.5 - topRatio) };
}

/** Boards a normal toast must not cover: when one is on screen the toast sits right below it */
export const TOAST_KEEP_CLEAR: readonly string[] = ['Year1GoalsCard', 'PortraitHudIcons'];

/** Toast centre (y up, from the container centre) that clears a board whose bottom edge is at `boardBottom` */
export function toastBelowBoard(preferredY: number, toastHeight: number, boardTop: number, boardBottom: number, gap: number): number {
    const overlaps = preferredY - toastHeight / 2 < boardTop + gap && preferredY + toastHeight / 2 > boardBottom - gap;
    return overlaps ? boardBottom - gap - toastHeight / 2 : preferredY;
}

/** 畫面上一塊文字或按鈕；x 從容器左緣、y 從容器頂端往下算 */
export interface ToastObstacle { left: number; right: number; top: number; bottom: number }

export interface ToastArea { width: number; top: number; bottom: number; gap: number }

/**
 * 整頁或彈窗開著時提示的中心：離頁首列底最近、放得下整條提示的空白處；置中放不下就試靠左、靠右。
 * 完全沒有空白就置中貼著頁首列底；沒有任何文字或按鈕回傳 null（沿用一般位置）。
 */
export function toastBelowHeader(
    obstacles: readonly ToastObstacle[], toast: { width: number; height: number }, area: ToastArea,
): { x: number; y: number } | null {
    const { gap } = area;
    const rows = obstacles
        .map((o) => ({ ...o, top: Math.max(area.top, o.top), bottom: Math.min(area.bottom, o.bottom) }))
        .filter((o) => o.bottom > o.top && o.right > 0 && o.left < area.width)
        .sort((a, b) => a.top - b.top);
    if (rows.length === 0) return null;
    // 頁首列＝最上面那塊，加上跟它同一排的（返回鈕、資源數字）
    const first = rows[0];
    const middle = (first.top + first.bottom) / 2;
    const header = rows.reduce((low, o) => (o.top <= middle ? Math.max(low, o.bottom) : low), first.bottom);
    const wanted = header + gap + toast.height / 2;
    const side = gap + toast.width / 2;
    let best: { x: number; y: number } | null = null;
    let bestCost = Infinity;
    for (const x of [area.width / 2, side, area.width - side]) {
        const inWay = rows.filter((o) => o.right + gap > x - toast.width / 2 && o.left - gap < x + toast.width / 2);
        const y = nearestGap(inWay, toast.height, area, wanted);
        // 靠邊要比置中近得多才值得
        const cost = y === null ? Infinity : Math.abs(y - wanted) + (x === area.width / 2 ? 0 : toast.height);
        if (y !== null && cost < bestCost) { best = { x, y }; bestCost = cost; }
    }
    return best ?? { x: area.width / 2, y: wanted };
}

/** rows 依上緣排序；回傳離 wanted 最近、放得下的中心，沒有回傳 null */
function nearestGap(rows: readonly ToastObstacle[], height: number, area: ToastArea, wanted: number): number | null {
    const { gap } = area;
    let best: number | null = null;
    let from = area.top;
    for (const to of [...rows, { top: area.bottom, bottom: area.bottom }]) {
        if (to.top - from >= height + gap * 2) {
            const at = Math.min(to.top - gap - height / 2, Math.max(from + gap + height / 2, wanted));
            if (best === null || Math.abs(at - wanted) < Math.abs(best - wanted)) best = at;
        }
        from = Math.max(from, to.bottom);
    }
    return best;
}

/** 橫拿大廳兩側的任務列；提示條要排在它們中間，不可蓋住（可以點） */
export const TOAST_HALL_COLUMNS: readonly [string, string] = ['LobbyHallScreen_section_1', 'LobbyHallScreen_section_2'];
export const TOAST_MAX_LINES = 3;

/** 由大到小試字級，回傳第一個排得進 maxLines 行的；都排不下就用最小字級，超出的收成「…」 */
export function fitToastLines(fonts: readonly number[], maxLines: number, wrap: (font: number) => string): { font: number; lines: string } {
    for (const font of fonts) {
        const lines = wrap(font);
        if (lines.split('\n').length <= maxLines) return { font, lines };
    }
    const font = fonts[fonts.length - 1];
    const kept = wrap(font).split('\n').slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].slice(0, -1)}…`;
    return { font, lines: kept.join('\n') };
}

/** 一行放不下、兩行放得下的中文提示：在標點後斷行，不把詞拆開；沒有合適的標點回傳 null */
export function toastClauseBreak(text: string, room: number): string | null {
    if (text.length <= room || text.includes('\n')) return null;
    let best: string | null = null;
    let bestLongest = room + 1;
    for (const { index } of text.matchAll(/[，。；！？～：]/g)) {
        const cut = (index ?? 0) + 1;
        const longest = Math.max(cut, text.length - cut);
        if (longest < bestLongest && cut < text.length) { best = `${text.slice(0, cut)}\n${text.slice(cut)}`; bestLongest = longest; }
    }
    return best;
}

/** 重要提示實際停留秒數（不少於下限；未指定用預設） */
export function importantHoldSec(duration: number | undefined, config: Readonly<ToastPlacementConfig> = TOAST_PLACEMENT): number {
    if (duration === undefined || !Number.isFinite(duration)) return config.importantDefaultHoldSec;
    return Math.max(config.importantMinHoldSec, duration);
}

/** 點擊是否可以收掉重要提示：出現滿最短停留才算 */
export function canDismissImportant(shownAtMs: number, nowMs: number, config: Readonly<ToastPlacementConfig> = TOAST_PLACEMENT): boolean {
    return nowMs - shownAtMs >= config.importantMinHoldSec * 1000;
}

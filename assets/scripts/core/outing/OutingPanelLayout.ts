/**
 * OutingPanelLayout — 出巡面板版面算式（純函式，不 import 'cc'）。
 *
 * 面板內部用「版面單位」排版（內文 18）；k＝每 1 版面單位在螢幕上幾個 CSS px。
 * 直版：寬佔螢幕 92%、內文 15px（擠時最小 14px）；橫版：寬最多 94%、雙欄（左圖文、右選項）、內文 13.5px（最小 12px）。
 * 高度超出安全區時先縮上圖、再降到最小字級，仍放不下才整體再縮。
 */
export const OUTING_BODY_SIZE = 18;
export const OUTING_BODY_LINE = 26;
export const OUTING_BODY_PAD = 18;
export const OUTING_TITLE_HEIGHT = 64;
export const OUTING_IMAGE_HEIGHT = 180;
export const OUTING_TEAM_HEIGHT = 112;
export const OUTING_ROUTE_HEIGHT = 130;
export const OUTING_GAP = 10;

const IMAGE_MIN = 80;
const EDGE = 8;

export interface OutingScreenPx { w: number; h: number; safeTop: number; safeBottom: number; safeLeft: number; safeRight: number }
export interface OutingPanelContent { body: string; hasImage: boolean; hasTeam: boolean; hasRoute: boolean; rowHeights: readonly number[] }
export interface OutingPanelLayoutResult {
    /** 每版面單位的 CSS px */
    k: number;
    /** 以下皆版面單位 */
    width: number; height: number; columnWidth: number; imageHeight: number; bodyHeight: number;
    twoColumns: boolean;
}

/** 內文高度（粗估：每行字數＝寬度／字級，含換行） */
export function estimateBodyHeight(body: string, panelWidth: number): number {
    const perLine = Math.max(8, Math.floor((panelWidth - OUTING_BODY_PAD * 2) / OUTING_BODY_SIZE));
    const lines = body.split('\n').reduce((n, seg) => n + Math.max(1, Math.ceil(seg.length / perLine)), 0);
    return lines * OUTING_BODY_LINE + OUTING_BODY_PAD;
}

export function outingPanelLayout(screen: OutingScreenPx, content: OutingPanelContent): OutingPanelLayoutResult {
    const portrait = screen.h > screen.w;
    const widthPx = (screen.w - screen.safeLeft - screen.safeRight) * (portrait ? 0.92 : 0.94);
    const availPx = screen.h - screen.safeTop - screen.safeBottom - EDGE;
    const maxWidth = portrait ? 640 : 1200;
    const twoColumns = !portrait && content.rowHeights.length > 0;
    const rows = content.rowHeights.reduce((sum, h) => sum + h + OUTING_GAP, 0);
    const build = (k: number, imageHeight: number): OutingPanelLayoutResult => {
        const width = Math.min(maxWidth, widthPx / k);
        const columnWidth = twoColumns ? (width - OUTING_GAP) / 2 : width;
        const bodyHeight = estimateBodyHeight(content.body, columnWidth);
        const left = imageHeight + bodyHeight + (content.hasTeam ? OUTING_TEAM_HEIGHT : 0) + (content.hasRoute ? OUTING_ROUTE_HEIGHT : 0);
        const height = OUTING_TITLE_HEIGHT + (twoColumns ? Math.max(left, rows) : left + rows) + OUTING_GAP;
        return { k, width, height, columnWidth, imageHeight, bodyHeight, twoColumns };
    };
    const image = content.hasImage ? OUTING_IMAGE_HEIGHT : 0;
    let last = build(portrait ? 15 / OUTING_BODY_SIZE : 13.5 / OUTING_BODY_SIZE, image);
    for (const k of [last.k, (portrait ? 14 : 12) / OUTING_BODY_SIZE]) {
        last = build(k, image);
        const over = last.height * k - availPx;
        if (over <= 0) return last;
        if (image > 0) {
            const shrunk = image - Math.ceil(over / k);
            last = build(k, shrunk >= IMAGE_MIN ? shrunk : 0);
            if (last.height * k <= availPx) return last;
        }
    }
    return { ...last, k: Math.min(last.k, availPx / last.height) };
}

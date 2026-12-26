// @spec-source → 第 12 版修錯分工 1、5、7、9（PROG-2-12461）
/**
 * LobbyOverlayRules — 大廳浮層的互相讓位規則（純函式，不依賴 cc，可單元測試）。
 * 1. 出去逛逛鈕：商城子選單展開、任何整頁開著時不能蓋在上面（StreetEntryGate）。
 * 5. 首年目標條：只在大廳本頁出現，開任何整頁就收起（year1BarStep）。
 * 7. 進大廳一次只跳一個視窗：俘虜處置 → 必要通知 → 紅顏來信（offerGate）。
 * 9. 季報信箱入口：直屏要抬到底欄與推進一季那排上面（mailboxEntryAnchor）。
 * Unity 對照：一個 overlay 優先序管理器。
 */

import { STREET_ENTRY_LAYOUT, entryButtonLayout, honorBottomLandscape, type LobbyRect } from './LobbyEntryLayout';

/** 任務板、任務詳情、進行中這幾頁開著時逛逛鈕要收起（v63：鈕和任務卡疊在一起，想點逛逛卻點到卡） */
const MISSION_SCREEN_NODES: ReadonlySet<string> = new Set(['HallBoardHost', 'MissionBoardScreen', 'MissionDetailScreen', 'MissionRunningScreen']);

export function missionScreenOpen(children: ReadonlyArray<{ readonly name: string; readonly activeInHierarchy: boolean }>): boolean {
    return children.some((c) => MISSION_SCREEN_NODES.has(c.name) && c.activeInHierarchy);
}

/** 讓出去逛逛鈕暫時隱藏的理由登記簿：任何一個理由還在，鈕就收起 */
export class StreetEntryGate {
    private readonly _reasons = new Set<string>();

    public set(reason: string, on: boolean): void {
        if (on) this._reasons.add(reason); else this._reasons.delete(reason);
    }

    public get suppressed(): boolean {
        return this._reasons.size > 0;
    }

    public reasons(): string[] {
        return Array.from(this._reasons);
    }
}

/** 全域一份：LobbyScene 寫、LifeStreetEntryButton 讀 */
export const streetEntryGate = new StreetEntryGate();

export type Year1BarStep = 'hide' | 'show' | 'none';

/**
 * 首年目標條每次巡檢要做什麼：有面板開著就收起（只在目前顯示時才動作）；
 * 面板都關了而之前是被收起的，就叫回來（交給對帳流程重畫）。
 */
export function year1BarStep(panelOpen: boolean, barShown: boolean, hiddenByPanel: boolean): Year1BarStep {
    if (panelOpen) return barShown ? 'hide' : 'none';
    return hiddenByPanel ? 'show' : 'none';
}

export interface OfferGateInput {
    /** 其他面板／視窗（俘虜處置、必要通知…）開著 */
    otherPanelOpen: boolean;
    /** 大廳載入完成 */
    ready: boolean;
}

/** 紅顏來信現在能不能開：載入完成且沒有別的視窗開著 */
export function offerMayOpen(input: OfferGateInput): boolean {
    return input.ready && !input.otherPanelOpen;
}

export interface MailboxAnchor { bottom: number; right: number }

/** 直屏推進一季那排：下緣 166、高 120；信箱入口要抬到那排上面，不壓底欄「培育」 */
export const PORTRAIT_ACTION_ROW_BOTTOM = 166;
export const PORTRAIT_ACTION_ROW_HEIGHT = 120;
const MAILBOX_GAP = 16;

/** 入口鈕大小：橫屏與「出去逛逛」同高；寬度讓「季報信箱 9」在手機上排得成一行 */
export function mailboxEntrySize(portrait: boolean): { width: number; height: number } {
    return portrait ? { width: 270, height: 56 } : { width: 230, height: STREET_ENTRY_LAYOUT.height };
}

/** 橫屏：排在「出去逛逛」左邊同一列，不疊在它上面，也不碰上方的榮譽牆鈕與下方的推進一季 */
export function mailboxEntryAnchor(portrait: boolean, canvasW = 1920, canvasH = 1080, streetScale = 1, streetInset = 0, streetBottom = 0): MailboxAnchor {
    if (portrait) return { bottom: PORTRAIT_ACTION_ROW_BOTTOM + PORTRAIT_ACTION_ROW_HEIGHT + MAILBOX_GAP, right: 20 };
    const street = STREET_ENTRY_LAYOUT;
    return {
        // 逛逛鈕矮螢幕抬高時信箱跟著同一列（streetBottom > 0）
        bottom: streetBottom > 0 ? Math.round(streetBottom) : Math.round(street.bottomFrac * canvasH),
        // 逛逛鈕小視窗會放大：Widget 釘住放大後的右緣，整顆往左長，信箱要讓出放大後的全寬（倍率 1＝原值）
        right: Math.round(Math.max(street.rightFrac * canvasW, streetInset)) + Math.ceil(street.width * Math.max(1, streetScale)) + MAILBOX_GAP,
    };
}

/**
 * 橫屏右側按鈕矩形（左下原點、設計單位）：逛逛鈕（含放大與安全區）、榮譽牆入口（含新 bottom）、榮譽牆提示、信箱入口。
 * 供「兩兩不重疊」測試使用；逛逛鈕放大時右緣固定、往左長；上下取保守範圍。
 */
export function landscapeRightRects(canvasW: number, canvasH: number, streetScale: number, streetInset: number, honorGap: number, streetBottom = 0): { street: LobbyRect; honor: LobbyRect; hint: LobbyRect; mailbox: LobbyRect } {
    const st = STREET_ENTRY_LAYOUT;
    const s = Math.max(1, streetScale);
    const e = entryButtonLayout('landscape');
    const sx = canvasW - Math.max(st.rightFrac * canvasW, streetInset) - st.width;
    const sy = streetBottom > 0 ? streetBottom : st.bottomFrac * canvasH;
    const street = { x: sx - (s - 1) * st.width, y: sy - (s - 1) * st.height / 2, w: st.width * s, h: st.height * s };
    const honor = { x: canvasW - e.right - e.button.width, y: honorBottomLandscape(canvasH, s, honorGap, streetBottom), w: e.button.width, h: e.button.height };
    const hint = { x: honor.x + honor.w - e.hint.width, y: honor.y + honor.h + 4, w: e.hint.width, h: e.hint.height };
    const m = mailboxEntryAnchor(false, canvasW, canvasH, s, streetInset, streetBottom);
    const size = mailboxEntrySize(false);
    const mailbox = { x: canvasW - m.right - size.width, y: m.bottom, w: size.width, h: size.height };
    return { street, honor, hint, mailbox };
}

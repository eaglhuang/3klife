// @spec-source → 學府UI缺口清單 3、4、7（PROG-2-12595 卡 B）；事件三選項彈窗（AcademyEventView）、期中畫面（AcademyMidtermView）接線
/**
 * AcademyPopupWire — 學府打斷點改用「事件三選項彈窗」與「期中專用畫面」的純決策與 FlowView 組裝（不依賴 cc）。
 *
 * 1. 決定這次打斷點用哪個宿主：季事件 → 事件彈窗；期中 → 期中畫面；其餘維持原打斷彈窗。
 * 2. 旗標預設關閉：ACADEMY_EVENT_POPUP_ENABLED／ACADEMY_MIDTERM_SCREEN_ENABLED 為 false 時，
 *    所有打斷點都走原本的 academyInterruptView，既有流程不變。
 * 3. 把 snapshot 組成 AcademyEventView／AcademyMidtermView 的輸入，點選項時把版面按鈕索引換回 snapshot.interruptOptions 的 id。
 *
 * 校內事件（SCHOOL_EVENT／GAMBLE_EVENT）仍由修業畫面的 A／B 按鈕處理，不在這裡接線。
 *
 * Unity 對照：一個選擇 Popup 的路由表（Router），只決定哪個 View 接哪份 ViewModel，View 本身不知道流程。
 */
import type { AcademyInterruptKind, AcademyStateSnapshot } from '../../core/systems/nurture/AcademyTypes';
import { buildAcademyOutingResultModel, type AcademyOutingResultModel } from '../../core/systems/nurture/AcademyOutingResultModel';
import { academyEventView, seasonEventDataById, type AcademyEventData } from './AcademyEventView';
import { academyMidtermView, type AcademyMidtermViewModel } from './AcademyMidtermView';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';

/** 季事件三選項彈窗的入口旗標；關閉時季事件仍走原打斷彈窗 */
export const ACADEMY_EVENT_POPUP_ENABLED = false;
/** 期中專用畫面的入口旗標；關閉時期中仍走原打斷彈窗 */
export const ACADEMY_MIDTERM_SCREEN_ENABLED = false;

export interface AcademyPopupFlags {
    readonly event: boolean;
    readonly midterm: boolean;
}

export const ACADEMY_POPUP_DEFAULT_FLAGS: AcademyPopupFlags = {
    event: ACADEMY_EVENT_POPUP_ENABLED,
    midterm: ACADEMY_MIDTERM_SCREEN_ENABLED,
};

/** event：季事件彈窗；midterm：期中畫面；interrupt：原打斷彈窗（含占位框） */
export type AcademyPopupKind = 'event' | 'midterm' | 'interrupt';

/** 這次打斷點該用哪個宿主；旗標關閉或非季事件／期中一律回 interrupt */
export function academyPopupKind(kind: AcademyInterruptKind | null | undefined, flags: AcademyPopupFlags = ACADEMY_POPUP_DEFAULT_FLAGS): AcademyPopupKind {
    if (kind === 'SEASON_EVENT' && flags.event) return 'event';
    if (kind === 'MIDTERM' && flags.midterm) return 'midterm';
    return 'interrupt';
}

/** 事件彈窗的選項鈕索引（eventTrio0..2／eventDuo0..1）→ snapshot.interruptOptions 的 id；越界回 null */
export function academyEventPickOption(options: readonly string[], index: number): string | null {
    if (!Number.isInteger(index) || index < 0 || index >= options.length) return null;
    return options[index];
}

/** 季事件的 snapshot 片段；只取組裝彈窗需要的欄位 */
export interface AcademyPopupEventSnapshot {
    currentTurn: number;
    seasonEventPending?: string | null;
    interruptOptions: readonly string[];
}

/**
 * 季事件彈窗的 FlowView。查無季事件資料回 null（呼叫端退回原打斷彈窗）。
 * 季事件的選項數由資料決定（目前 42 筆都是兩選項，走置中的雙鈕列）。
 */
export function academyEventPopupView(
    snap: Readonly<AcademyPopupEventSnapshot>,
    lookup: AcademyFlowTextLookup,
    childName = '',
    helpOpen = false,
): AcademyFlowViewState | null {
    const event: AcademyEventData | null = seasonEventDataById(snap.seasonEventPending, lookup);
    if (!event) return null;
    return academyEventView({ event, turn: snap.currentTurn, childName, helpOpen }, lookup);
}

/** 三選項彈窗的通用版本：給任何已組好的事件資料（例如之後的校內事件）用，超過三個選項只顯示前三個 */
export function academyEventPopupViewFromData(
    event: Readonly<AcademyEventData>,
    turn: number,
    lookup: AcademyFlowTextLookup,
    childName = '',
): AcademyFlowViewState {
    return academyEventView({ event: { ...event, options: [...event.options] }, turn, childName }, lookup);
}

/** 期中畫面的 snapshot 片段 */
export interface AcademyPopupMidtermSnapshot {
    currentTurn: number;
    stats: AcademyMidtermViewModel['stats'];
    interruptOptions: readonly string[];
}

/** 期中畫面的 FlowView；picked 為玩家已點選的方針（未選為 null） */
export function academyMidtermPopupView(
    snap: Readonly<AcademyPopupMidtermSnapshot>,
    lookup: AcademyFlowTextLookup,
    picked: string | null,
): AcademyFlowViewState {
    return academyMidtermView({
        turn: snap.currentTurn,
        stats: snap.stats,
        options: snap.interruptOptions,
        picked: picked !== null && snap.interruptOptions.indexOf(picked) >= 0 ? picked : null,
    }, lookup);
}

/**
 * 外出結果小視窗的入口旗標（總PM 12/22 裁定開啟）。關閉時 academyOutingResultPopupOf 一律回 null，外出流程與舊版完全相同。
 * 網址 ?acadOutingResult=1 也可臨時打開（截圖測試用），=0 強制關。畫面在 coreux/AcademyOutingResultLayout，由 AcademyFlowController 掛上。
 */
export const ACADEMY_OUTING_RESULT_POPUP: { enabled: boolean } = { enabled: true };

export const ACADEMY_OUTING_RESULT_URL_PARAM = 'acadOutingResult';

/** 旗標與網址參數合併後，小視窗是否啟用；search 可傳入方便測試，預設讀目前網址 */
export function academyOutingResultOn(search?: string): boolean {
    let q = search;
    if (q === undefined) q = typeof location !== 'undefined' ? location.search : '';
    const m = new RegExp('[?&]' + ACADEMY_OUTING_RESULT_URL_PARAM + '=([01])').exec(q);
    if (m) return m[1] === '1';
    return ACADEMY_OUTING_RESULT_POPUP.enabled;
}

/**
 * 外出動作剛結算完（前後快照比對）才回傳小視窗資料；旗標關、不是外出、或沒有新外出結果回 null。
 * 同一次外出只有一次轉換，所以只會出現一次；讀檔重進沒有前後轉換，不會重跳。
 */
export function academyOutingResultPopupOf(
    prev: Readonly<AcademyStateSnapshot>,
    next: Readonly<AcademyStateSnapshot>,
    search?: string,
): AcademyOutingResultModel | null {
    if (!academyOutingResultOn(search)) return null;
    return buildAcademyOutingResultModel(prev, next);
}

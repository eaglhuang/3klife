// @spec-source → 學府UI缺口清單 1、2、10（PROG-2-12589）；12/20 UI 原則「文字收進？說明鈕」
/**
 * AcademyHelpButton — 學府共用「？說明鈕」的純邏輯（不依賴 cc）。
 *
 * 做三件事：
 * 1. 說明內容資料驅動：每個畫面一組 i18n 鍵（標題＋內文），文字一律經 AcademyFlowTextLookup 查語系，
 *    本檔不含任何寫死的中文。語系缺譯時 academyTextOf 會退回鍵名，文字走 i18n-requests 申請。
 * 2. 同一時間最多開一個說明面板：toggleAcademyHelp 負責開關與互斥。
 * 3. 產出按鈕與面板的畫面資料，AcademyStagePanel／AcademyOutingMenuView 照單繪製。
 *
 * Unity 對照：一個只管開關狀態的 Presenter，MonoBehaviour 只負責點擊與顯示。
 */
import { academyTextOf, type AcademyFlowTextLookup } from './AcademyFlowView';

/** 目前有說明鈕的畫面；新增畫面時在 ACADEMY_HELP_ENTRIES 補一筆即可 */
export type AcademyHelpId = 'stage' | 'outing' | 'event' | 'session';

export const ACADEMY_HELP_IDS: readonly AcademyHelpId[] = ['stage', 'outing', 'event', 'session'];

export interface AcademyHelpEntry {
    readonly id: AcademyHelpId;
    /** 面板標題的 i18n 鍵 */
    readonly titleKey: string;
    /** 面板內文的 i18n 鍵（可含 {0} 等佔位符，由呼叫端帶入參數） */
    readonly bodyKey: string;
}

/** 說明內容表（資料驅動）：鍵名對應 i18n-requests（stage／outing 在 PROG-2-12589.json，event 在 PROG-2-12595.json） */
export const ACADEMY_HELP_ENTRIES: Readonly<Record<AcademyHelpId, AcademyHelpEntry>> = {
    stage: {
        id: 'stage',
        titleKey: 'ui.academy.help.stage.title',
        bodyKey: 'ui.academy.help.stage.body',
    },
    outing: {
        id: 'outing',
        titleKey: 'ui.academy.help.outing.title',
        bodyKey: 'ui.academy.help.outing.body',
    },
    event: {
        id: 'event',
        titleKey: 'ui.academy.help.event.title',
        bodyKey: 'ui.academy.help.event.body',
    },
    // 修業頁右上「？」：內文數字由 AcademySessionHelp.ts 帶入（鍵名在 PROG-2-12624.json）
    session: {
        id: 'session',
        titleKey: 'ui.academy.help.session.title',
        bodyKey: 'ui.academy.help.session.body',
    },
};

/** ？鈕上的符號；符號本身不是文字，不走語系 */
export const ACADEMY_HELP_BUTTON_LABEL = '?';

export interface AcademyHelpPanelModel {
    readonly id: AcademyHelpId;
    readonly buttonLabel: string;
    readonly open: boolean;
    readonly title: string;
    readonly body: string;
}

/**
 * 產出某個說明鈕的畫面資料。open 表示面板是否展開；面板關閉時仍回傳文字，方便預先載入。
 * args 只套用在內文，標題不帶參數。
 */
export function academyHelpModel(
    id: AcademyHelpId,
    lookup: AcademyFlowTextLookup,
    open: boolean,
    ...args: (string | number)[]
): AcademyHelpPanelModel {
    const entry = ACADEMY_HELP_ENTRIES[id];
    return {
        id,
        buttonLabel: ACADEMY_HELP_BUTTON_LABEL,
        open,
        title: academyTextOf(lookup, entry.titleKey),
        body: academyTextOf(lookup, entry.bodyKey, ...args),
    };
}

/**
 * 點 ？ 鈕的狀態轉移：目前開著同一個就關閉；開著別的就切換；沒開就打開。
 * 回傳新的開啟中說明 id，null 表示全部收起。
 */
export function toggleAcademyHelp(current: AcademyHelpId | null, pressed: AcademyHelpId): AcademyHelpId | null {
    return current === pressed ? null : pressed;
}

/**
 * AcademyBondPopup — 羈絆彈窗資料模型與排隊（純邏輯，不依賴 cc，不接畫面）。
 *
 * 做三件事：
 * 1. buildAcademyBondPopupModel：把 settleSupportBondStep 結算出的一段羈絆事件（BondChainStep）
 *    加上它所屬的支援卡，整理成彈窗資料：頭像鍵、一句台詞鍵、數值變化（只列不為 0 的五維，依 str/lea/int/pol/cha）、
 *    羈絆變化、關閉鈕鍵。
 * 2. enqueueBondPopups：把一批（事件, 支援卡）依序排進佇列，回傳新佇列。
 * 3. popShowable：一次只取出一個要顯示的彈窗（current），其餘留在 rest，確保彈窗不重疊。
 *
 * 本檔尚未接入 AcademyFlowController；由接線端決定何時排隊與開啟彈窗（下一張卡）。
 * 所有函式都是純函式：不修改傳入的資料。
 */
import type { AcademyStatKey } from './AcademyTypes';
import type { BondChainStep, SupportBondMentor } from './AcademySupportBondChain';

/** 數值變化的顯示順序（同夏訓面板：武統智政魅） */
const STAT_ORDER: readonly AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];

/** 關閉鈕沿用通用語系鍵 common.close */
export const ACADEMY_BOND_POPUP_CLOSE_KEY = 'common.close';

/** 彈窗自有文字鍵（新增於 i18n-requests/academy-bond-popup-1216.json） */
export const ACADEMY_BOND_POPUP_HEADING_KEY = 'ui.academy.bondpopup.heading';
/** 數值標題、無數值文字、數值列格式沿用既有鍵（同文同鍵，避免重複） */
export const ACADEMY_BOND_POPUP_STATS_TITLE_KEY = 'ui.academy.summerpopup.statsTitle';
export const ACADEMY_BOND_POPUP_NO_STATS_KEY = 'ui.academy.summerpopup.noStats';
export const ACADEMY_BOND_POPUP_STAT_ENTRY_KEY = 'ui.academy.flow.sess.stat';

/** 語系檔還沒載入時的繁中後備字；測試會確認每個用到的鍵都有值 */
export const ACADEMY_BOND_POPUP_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [ACADEMY_BOND_POPUP_HEADING_KEY]: '羈絆事件',
    [ACADEMY_BOND_POPUP_STATS_TITLE_KEY]: '數值變化',
    [ACADEMY_BOND_POPUP_NO_STATS_KEY]: '這次沒有數值變化',
    [ACADEMY_BOND_POPUP_STAT_ENTRY_KEY]: '{0} {1}',
    [ACADEMY_BOND_POPUP_CLOSE_KEY]: '關閉',
    'ui.academy.summercampview.stat.str': '武',
    'ui.academy.summercampview.stat.lea': '統',
    'ui.academy.summercampview.stat.int': '智',
    'ui.academy.summercampview.stat.pol': '政',
    'ui.academy.summercampview.stat.cha': '魅',
};

/** 支援卡頭像鍵：呼叫端可傳入專屬頭像鍵；沒有就用支援卡 cardId 當鍵 */
export interface AcademyBondPopupMentor extends SupportBondMentor {
    readonly portraitKey?: string;
}

export interface AcademyBondPopupStatRow {
    readonly stat: AcademyStatKey;
    readonly delta: number;
}

export interface AcademyBondPopupModel {
    readonly eventId: string;
    /** 支援卡 cardId */
    readonly mentorId: string;
    /** 支援卡武將頭像鍵 */
    readonly portraitKey: string;
    /** 台詞語系鍵（事件的 bodyKey） */
    readonly lineKey: string;
    /** 數值變化（只含不為 0 的五維，依 STAT_ORDER） */
    readonly statRows: readonly AcademyBondPopupStatRow[];
    /** 羈絆變化（事件的 bondGain） */
    readonly bondDelta: number;
    /** 關閉鈕語系鍵 */
    readonly closeKey: string;
}

/** 佇列裡的一筆：一段羈絆事件 + 它所屬的支援卡 */
export interface AcademyBondPopupEntry {
    readonly step: BondChainStep;
    readonly mentor: AcademyBondPopupMentor;
}

/** 由一段羈絆事件與其支援卡建立彈窗資料。不修改傳入的物件。 */
export function buildAcademyBondPopupModel(
    step: Readonly<BondChainStep>,
    mentor: Readonly<AcademyBondPopupMentor>,
): AcademyBondPopupModel {
    const statRows: AcademyBondPopupStatRow[] = [];
    for (const stat of STAT_ORDER) {
        const delta = step.statGain[stat];
        if (delta !== undefined && delta !== 0) statRows.push({ stat, delta });
    }
    return {
        eventId: step.eventId,
        mentorId: mentor.cardId,
        portraitKey: mentor.portraitKey ?? mentor.cardId,
        lineKey: step.bodyKey,
        statRows,
        bondDelta: step.bondGain,
        closeKey: ACADEMY_BOND_POPUP_CLOSE_KEY,
    };
}

/**
 * 把一批羈絆事件依序排進佇列，回傳新佇列（不修改舊佇列）。
 * 同一批內保留輸入順序；已在佇列中的項目保留在前面。
 */
export function enqueueBondPopups(
    queue: readonly AcademyBondPopupModel[],
    entries: readonly AcademyBondPopupEntry[],
): AcademyBondPopupModel[] {
    const next: AcademyBondPopupModel[] = [...queue];
    for (const entry of entries) next.push(buildAcademyBondPopupModel(entry.step, entry.mentor));
    return next;
}

/** 一次只顯示一個：current 為佇列第一筆（沒有則 null），rest 為其後的所有項目（新陣列）。 */
export function popShowable(queue: readonly AcademyBondPopupModel[]): {
    current: AcademyBondPopupModel | null;
    rest: AcademyBondPopupModel[];
} {
    if (queue.length === 0) return { current: null, rest: [] };
    return { current: queue[0], rest: queue.slice(1) };
}

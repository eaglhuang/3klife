/**
 * AcademySummerEventPopupView — 夏訓事件彈窗（獨立元件，純邏輯，不依賴 cc）。
 *
 * 做三件事：
 * 1. 把 AcademySummerEventPick（AcademySummerEventPicker 抽出的結果）整理成彈窗資料：
 *    事件標題、內容、數值變化（只列不為 0 的五維，固定順序武統智政魅）、心情變化。
 * 2. 轉成畫面節點內容（文字、顯示、可點），節點 id 見 academy-summer-event-popup-main.json。
 * 3. 按「確定」只呼叫 onClose 收起彈窗；不改存檔、不套用數值。
 *
 * 本檔尚未接入 AcademyFlowController；由接線端決定何時開啟與套用數值。
 * 所有函式都是純函式：不修改傳入的資料。
 */
import type { AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';
import type { AcademySummerEventPick } from '../../core/systems/nurture/AcademySummerEventPicker';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';

const K = 'ui.academy.summerpopup.';

/** 數值變化的顯示順序（同夏訓面板：武統智政魅） */
const STAT_ORDER: readonly AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];

/** 語系檔還沒載入時的繁中後備字（與 SUMMERPOP 分檔的 zh-TW 同值，測試會對照） */
export const ACADEMY_SUMMER_EVENT_POPUP_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}heading`]: '夏訓事件',
    [`${K}statsTitle`]: '數值變化',
    [`${K}moodTitle`]: '心情變化',
    [`${K}noStats`]: '這次沒有數值變化',
    [`${K}stat.entry`]: '{0} {1}',
    [`${K}confirm`]: '確定',
    'ui.academy.summercampview.stat.str': '武',
    'ui.academy.summercampview.stat.lea': '統',
    'ui.academy.summercampview.stat.int': '智',
    'ui.academy.summercampview.stat.pol': '政',
    'ui.academy.summercampview.stat.cha': '魅',
};

export interface AcademySummerEventPopupStatRow {
    readonly stat: AcademyStatKey;
    readonly delta: number;
}

export interface AcademySummerEventPopupModel {
    readonly eventId: string;
    /** 事件標題語系鍵（來自事件池） */
    readonly titleKey: string;
    /** 事件內容語系鍵（來自事件池） */
    readonly lineKey: string;
    /** 數值變化（只含不為 0 的五維，依 STAT_ORDER） */
    readonly statRows: readonly AcademySummerEventPopupStatRow[];
    /** 心情變化 */
    readonly moodDelta: number;
}

/** 由抽到的夏訓事件建立彈窗資料。不修改傳入的事件。 */
export function buildAcademySummerEventPopupModel(pick: Readonly<AcademySummerEventPick>): AcademySummerEventPopupModel {
    const statRows: AcademySummerEventPopupStatRow[] = [];
    for (const stat of STAT_ORDER) {
        const delta = pick.statDelta[stat];
        if (delta !== undefined && delta !== 0) statRows.push({ stat, delta });
    }
    return {
        eventId: pick.id,
        titleKey: pick.titleKey,
        lineKey: pick.lineKey,
        statRows,
        moodDelta: pick.moodDelta,
    };
}

function textOf(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_SUMMER_EVENT_POPUP_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

function signed(n: number): string {
    return n > 0 ? `+${n}` : String(n);
}

/** 把彈窗資料轉成畫面節點內容 */
export function academySummerEventPopupView(
    model: Readonly<AcademySummerEventPopupModel>,
    lookup: AcademyFlowTextLookup,
): AcademyFlowViewState {
    const statLines = model.statRows.map((row) =>
        textOf(lookup, `${K}stat.entry`, textOf(lookup, `ui.academy.summercampview.stat.${row.stat}`), signed(row.delta)),
    );
    const texts: Record<string, string> = {
        summerEventHeading: textOf(lookup, `${K}heading`),
        summerEventTitle: textOf(lookup, model.titleKey),
        summerEventLine: textOf(lookup, model.lineKey),
        summerEventStatsTitle: textOf(lookup, `${K}statsTitle`),
        summerEventStats: statLines.length > 0 ? statLines.join('　') : textOf(lookup, `${K}noStats`),
        // 心情沒有變化時不顯示這一列（避免畫面出現孤單的「0」）
        summerEventMoodTitle: model.moodDelta === 0 ? '' : textOf(lookup, `${K}moodTitle`),
        summerEventMood: model.moodDelta === 0 ? '' : signed(model.moodDelta),
        summerEventConfirmLabel: textOf(lookup, `${K}confirm`),
    };
    return {
        texts,
        actives: {},
        enabled: { summerEventConfirm: true },
    };
}

/** 按下「確定」：呼叫 onClose 收起彈窗，回傳 true。不改存檔、不套用數值。 */
export function confirmAcademySummerEventPopup(onClose: () => void): boolean {
    onClose();
    return true;
}

// @spec-source → 學府「校內事件／季事件」專用畫面的資料組裝（純邏輯，不依賴 cc）
/**
 * AcademyEventPageModel — 把打斷快照組成 AcademyEventPageView（給 coreux/AcademyEventPageLayout 排版）。
 *
 * 文字順序：語系鍵有值就用；查不到才退回事件表的 zh-TW（校內事件）或既有季事件的語系鍵（季事件）。
 * 只接兩個選項：選項數不是 2 回 null，呼叫端照舊走原打斷彈窗。
 */
import { findSummerGradEvent } from '../../core/systems/nurture/AcademySummerGradEvents';
import { ACADEMY_SCHOOL_EVENTS } from '../../core/systems/nurture/AcademyTrainingEngine';
import { academyTextOf, type AcademyFlowTextLookup } from './AcademyFlowView';
import type { AcademyEventPageView } from '../coreux/AcademyEventPageLayout';

const FLOW_K = 'ui.academy.flow.';
/** 校內事件的小標語系鍵；語系檔還沒收前退回這裡的繁中 */
export const ACADEMY_EVENT_PAGE_KICKER_SCHOOL_KEY = 'ui.academy.event_page.kicker.school';
export const ACADEMY_EVENT_PAGE_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [ACADEMY_EVENT_PAGE_KICKER_SCHOOL_KEY]: '校內事件',
};

export interface AcademyEventPageSnapshot {
    readonly pendingInterrupt?: string | null;
    readonly seasonEventPending?: string | null;
    readonly schoolEventPending?: string | null;
    readonly interruptOptions: readonly string[];
}

/** 語系鍵有值用語系；查不到用 fallback（zh-TW） */
function textOf(lookup: AcademyFlowTextLookup, key: string | undefined, fallback: string): string {
    if (!key) return fallback;
    const localized = lookup(key);
    return localized === key || localized === '' ? fallback : localized;
}

function zhTwOf(map: Readonly<Record<string, string>> | undefined): string {
    return map?.['zh-TW'] ?? Object.values(map ?? {})[0] ?? '';
}

function pickedIndexOf(snap: Readonly<AcademyEventPageSnapshot>, picked: string | null): 0 | 1 | null {
    if (picked === null) return null;
    const i = snap.interruptOptions.indexOf(picked);
    return i === 0 || i === 1 ? i : null;
}

/** 季事件（選擇型，先點選再確認）或校內事件（點了就結算）的畫面資料；不是這兩種或選項不是 2 個就回 null */
export function academyEventPageViewOf(
    snap: Readonly<AcademyEventPageSnapshot>,
    lookup: AcademyFlowTextLookup,
    picked: string | null,
    studentPaths: readonly string[],
    studentShadow: string,
): AcademyEventPageView | null {
    if (snap.interruptOptions.length !== 2) return null;
    const picks = { picked: pickedIndexOf(snap, picked) };
    if (snap.pendingInterrupt === 'SEASON_EVENT') {
        const id = snap.seasonEventPending ?? '';
        const sg = findSummerGradEvent(id);
        const title = sg ? academyTextOf(lookup, sg.titleKey) : academyTextOf(lookup, `${FLOW_K}season.${id}.title`);
        const labels = snap.interruptOptions.map((opt) => (sg
            ? academyTextOf(lookup, sg.options.find((o) => o.id === opt)?.labelKey ?? '')
            : academyTextOf(lookup, `${FLOW_K}season.${id}.${opt.toLowerCase()}`))) as [string, string];
        return {
            mode: 'pick',
            kicker: academyTextOf(lookup, `${FLOW_K}int.kind.SEASON_EVENT`),
            title,
            scene: '',
            hint: academyTextOf(lookup, 'ui.academy.int.hint.choice'),
            labels,
            ...picks,
            confirmLabel: academyTextOf(lookup, 'ui.academy.int.btn.choose'),
            studentPaths,
            studentShadow,
        };
    }
    if (snap.pendingInterrupt === 'SCHOOL_EVENT') {
        const ev = ACADEMY_SCHOOL_EVENTS.find((e) => e.id === snap.schoolEventPending);
        if (!ev || ev.options.length !== 2) return null;
        return {
            mode: 'direct',
            kicker: textOf(lookup, ACADEMY_EVENT_PAGE_KICKER_SCHOOL_KEY, ACADEMY_EVENT_PAGE_FALLBACK_ZH_TW[ACADEMY_EVENT_PAGE_KICKER_SCHOOL_KEY]),
            title: textOf(lookup, ev.titleKey, zhTwOf(ev.title)),
            scene: textOf(lookup, ev.descriptionKey, zhTwOf(ev.description)),
            hint: '',
            labels: [
                textOf(lookup, ev.options[0].labelKey, zhTwOf(ev.options[0].label)),
                textOf(lookup, ev.options[1].labelKey, zhTwOf(ev.options[1].label)),
            ],
            picked: null,
            confirmLabel: '',
            studentPaths,
            studentShadow,
        };
    }
    return null;
}

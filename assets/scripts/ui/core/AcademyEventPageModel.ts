// @spec-source → 學府「校內事件／季事件」專用畫面的資料組裝（純邏輯，不依賴 cc）
/**
 * AcademyEventPageModel — 把打斷快照組成 AcademyEventPageView（給 coreux/AcademyEventPageLayout 排版）。
 *
 * 文字順序：語系鍵有值就用；查不到才退回事件表的 zh-TW（校內事件）或既有季事件的語系鍵（季事件）。
 * 校內事件接兩或三個選項、季事件只接兩個；其他回 null，呼叫端照舊走原打斷彈窗。
 */
import { hideUnmetAmi } from '../../core/systems/AmiPresence';
import { findSummerGradEvent } from '../../core/systems/nurture/AcademySummerGradEvents';
import { ACADEMY_SCHOOL_EVENTS, clampAcademyStats } from '../../core/systems/nurture/AcademyTrainingEngine';
import { settleSchoolEvent, type SchoolEventOption, type SchoolRandomEvent } from '../../core/systems/nurture/AcademySchoolEventEngine';
import { ACADEMY_STAT_KEYS, type AcademyStats } from '../../core/systems/nurture/AcademyTypes';
import { clampMood } from '../../core/systems/nurture/AcademyGrowthRules';
import { earnSnapshotKnowledge, readSnapshotKnowledgeLedger } from '../../core/systems/nurture/AcademyKnowledgeLedger';
import { academyTextOf, statLabelText, type AcademyFlowTextLookup } from './AcademyFlowView';
import { academyFestivalNameOf } from '../coreux/AcademyFestivalLayout';
import catalogJson from '../../../resources/data/instructor-cards.json';
import type { AcademyEventPageView } from '../coreux/AcademyEventPageLayout';

const FLOW_K = 'ui.academy.flow.';
/** 校內事件的小標語系鍵；語系檔還沒收前退回這裡的繁中 */
export const ACADEMY_EVENT_PAGE_KICKER_SCHOOL_KEY = 'ui.academy.event_page.kicker.school';
export const ACADEMY_EVENT_PAGE_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [ACADEMY_EVENT_PAGE_KICKER_SCHOOL_KEY]: '校內事件',
};
const EFFECT_K = 'ui.academy.event_page.effect.';

export interface AcademyEventPageSnapshot {
    readonly pendingInterrupt?: string | null;
    readonly seasonEventPending?: string | null;
    readonly schoolEventPending?: string | null;
    readonly interruptOptions: readonly string[];
    /** 以下用來算選項的實際效果；缺值照引擎預設 */
    readonly stats?: Readonly<AcademyStats>;
    /** 本局學生；事件表裡的教官剛好是他本人時，好感那行不寫名字 */
    readonly childId?: string;
    readonly mood?: number;
    readonly currentTurn?: number;
    readonly knowledgeLedger?: unknown;
    readonly academyPoints?: unknown;
    readonly academyPointsMigrated?: boolean;
}

/** 語系鍵有值用語系；查不到用 fallback（zh-TW） */
function textOf(lookup: AcademyFlowTextLookup, key: string | undefined, fallback: string): string {
    if (!key) return hideUnmetAmi(fallback);
    const localized = lookup(key);
    return localized === key || localized === '' ? hideUnmetAmi(fallback) : localized;
}

function zhTwOf(map: Readonly<Record<string, string>> | undefined): string {
    return map?.['zh-TW'] ?? Object.values(map ?? {})[0] ?? '';
}

function pickedIndexOf(snap: Readonly<AcademyEventPageSnapshot>, picked: string | null): 0 | 1 | null {
    if (picked === null) return null;
    const i = snap.interruptOptions.indexOf(picked);
    return i === 0 || i === 1 ? i : null;
}

/** 事件表的教官 id 用底線；武將名冊用連字號，名冊沒有的（如吳起）查教官卡 */
function mentorNameOf(id: string): string {
    const general = academyFestivalNameOf(id.replace(/_/g, '-'), '');
    if (general) return general;
    const card = (catalogJson.cards as unknown as { personId?: string; name?: string }[]).find((c) => c.personId === id);
    return card?.name ?? '教官';
}

const signed = (n: number): string => (n < 0 ? `${n}` : `+${n}`);

/** 查不到語系就用中文備援並代入 {0}、{1}… */
function effectText(lookup: AcademyFlowTextLookup, key: string, fallback: string, ...args: string[]): string {
    return textOf(lookup, `${EFFECT_K}${key}`, fallback).replace(/\{(\d+)\}/g, (m, i) => args[Number(i)] ?? m);
}

/**
 * 一個選項結算後實際會變多少：用引擎同一支 settleSchoolEvent 算，再照引擎夾上限、夾心情、記學識點（只記增加）。
 * 有成敗判定的選項把成功與失敗兩種都列出來，不先透露結果。
 */
export function schoolOptionEffect(event: SchoolRandomEvent, option: SchoolEventOption, snap: Readonly<AcademyEventPageSnapshot>, lookup: AcademyFlowTextLookup): string {
    const before = snap.stats;
    const statParts = (delta: Readonly<Record<string, number>>): string[] => ACADEMY_STAT_KEYS
        .filter((k) => !!delta[k])
        .map((k) => {
            const applied = before ? clampAcademyStats({ ...before, [k]: before[k] + delta[k] })[k] - before[k] : delta[k];
            return `${statLabelText(lookup, k)} ${signed(applied)}`;
        });
    const balance = readSnapshotKnowledgeLedger(snap).balance;
    const settled = settleSchoolEvent({ ...event, options: [{ ...option, check: undefined }] }, option.id, {
        season: '', age: 0, childOrigin: null, doneEventIds: [], mentorBond: {}, stats: before ? { ...before } : {}, mood: snap.mood, knowledgePoints: balance,
    });
    const check = option.check;
    const parts: string[] = [];
    if (check) {
        // 成敗各自＝選項本身＋該結果，一起夾上限
        const branch = (extra: Readonly<Record<string, number>>): string => {
            const sum: Record<string, number> = { ...option.statDelta };
            for (const k of Object.keys(extra)) sum[k] = (sum[k] ?? 0) + extra[k];
            return statParts(sum).join('、') || effectText(lookup, 'none', '無變化');
        };
        const stat = statLabelText(lookup, check.stat as (typeof ACADEMY_STAT_KEYS)[number]);
        parts.push(
            effectText(lookup, 'success', '{0}成功：{1}', stat, branch(check.success.statDelta)),
            effectText(lookup, 'fail', '{0}失敗：{1}', stat, branch(check.fail.statDelta)),
        );
    } else {
        parts.push(...statParts(option.statDelta));
    }
    if (option.moodDelta) {
        const applied = snap.mood === undefined && !before ? option.moodDelta : clampMood(clampMood(snap.mood) + option.moodDelta) - clampMood(snap.mood);
        parts.push(effectText(lookup, 'mood', '心情 {0}', signed(applied)));
    }
    if (settled.knowledgeApplied > 0) {
        const earned = earnSnapshotKnowledge(snap, 'course', settled.knowledgeApplied, { refId: `school-event:${event.id}`, turn: snap.currentTurn }).balance - balance;
        parts.push(effectText(lookup, 'knowledge', '學識點 {0}', signed(earned)));
    }
    for (const [mentorId, amount] of Object.entries(option.mentorBondDelta)) {
        if (!amount) continue;
        parts.push(mentorId.replace(/_/g, '-') === snap.childId
            ? effectText(lookup, 'bond_self', '教官好感 {0}', signed(amount))
            : effectText(lookup, 'bond', '{0}好感 {1}', mentorNameOf(mentorId), signed(amount)));
    }
    return parts.join('\n') || effectText(lookup, 'none', '無變化');
}

/** 季事件（選擇型，先點選再確認）或校內事件（點了就結算）的畫面資料；不是這兩種或選項數不合（校內 2～3、季事件 2）就回 null */
export function academyEventPageViewOf(
    snap: Readonly<AcademyEventPageSnapshot>,
    lookup: AcademyFlowTextLookup,
    picked: string | null,
    studentPaths: readonly string[],
    studentShadow: string,
): AcademyEventPageView | null {
    const picks = { picked: pickedIndexOf(snap, picked) };
    if (snap.pendingInterrupt === 'SEASON_EVENT') {
        if (snap.interruptOptions.length !== 2) return null;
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
        // 引擎依年齡拿掉的選項不畫
        const options = ev?.options.filter((o) => snap.interruptOptions.indexOf(o.id) >= 0) ?? [];
        if (!ev || options.length < 2 || options.length > 3 || snap.interruptOptions.length !== options.length) return null;
        return {
            mode: 'direct',
            kicker: textOf(lookup, ACADEMY_EVENT_PAGE_KICKER_SCHOOL_KEY, ACADEMY_EVENT_PAGE_FALLBACK_ZH_TW[ACADEMY_EVENT_PAGE_KICKER_SCHOOL_KEY]),
            title: textOf(lookup, ev.titleKey, zhTwOf(ev.title)),
            scene: textOf(lookup, ev.descriptionKey, zhTwOf(ev.description)),
            hint: '',
            labels: options.map((o) => textOf(lookup, o.labelKey, zhTwOf(o.label))),
            picked: null,
            confirmLabel: '',
            effects: options.map((o) => schoolOptionEffect(ev, o, snap, lookup)),
            studentPaths,
            studentShadow,
        };
    }
    return null;
}

// @spec-source → 學府修業主畫面（巡檢-2218 左兩欄：第1季四週格、教官對話、三顆按鈕）；派工 12/17 傳承組
/**
 * AcademySessionPageModel — 學府修業主畫面的純資料模型（不依賴 cc）。
 *
 * 文字一律先用 i18n 鍵（ui.academy.session.*）查字串，查不到就用中文備援（讀取端缺譯顯示中文，見 i18n 規則）。
 * 輸入是修業狀態已算好的數字與名字，輸出是版面要畫的文字與按鈕狀態；版面排布在 AcademySessionLayout.ts。
 */

export const SESSION_WEEK_COUNT = 4;

export type SessionWeekState = 'done' | 'current' | 'todo';

/** 文字查詢：有譯文回譯文，沒有回 undefined（由呼叫端決定備援） */
export type SessionTextLookup = (key: string) => string | undefined;

export interface AcademySessionInput {
    /** 第幾季（從 1 起） */
    seasonNo: number;
    /** 本季第幾週（1～4） */
    currentWeek: number;
    /** 教官名；沒有教官時為 null */
    mentorName: string | null;
    /** 教官（或武將）這一句台詞，已由呼叫端取好文字 */
    dialogue: string;
    /** 能否訓練（修習）；本週已做過或不能操作時為 false */
    canTrain: boolean;
    /** 能否休息 */
    canRest: boolean;
}

/** 由流程控制器的唯讀快照（AcademySessionReadout 的結構）換成畫面輸入；快照為 null 時給安全預設 */
export function academySessionInputOf(r: { seasonNo: number; currentWeek: number; mentorName: string | null; lineText: string; canTrain: boolean; canRest: boolean } | null): AcademySessionInput {
    if (!r) return { seasonNo: 1, currentWeek: 1, mentorName: null, dialogue: '', canTrain: false, canRest: false };
    return { seasonNo: r.seasonNo, currentWeek: r.currentWeek, mentorName: r.mentorName, dialogue: r.lineText, canTrain: r.canTrain, canRest: r.canRest };
}

export interface SessionWeekView { label: string; stateLabel: string; state: SessionWeekState }

export interface SessionButtonView { label: string; enabled: boolean }

export interface AcademySessionPageView {
    title: string;
    weeks: SessionWeekView[];
    speakerLabel: string;
    dialogue: string;
    rest: SessionButtonView;
    train: SessionButtonView;
    leave: SessionButtonView;
}

/** 依鍵查譯文；查不到用備援，並把 {0}、{1} 換成參數 */
export function sessionText(lookup: SessionTextLookup, key: string, fallback: string, ...args: (string | number)[]): string {
    const raw = lookup(key) ?? fallback;
    return raw.replace(/\{(\d+)\}/g, (m, i) => (Number(i) < args.length ? String(args[Number(i)]) : m));
}

/** 週狀態：本週之前為已完成，本週為本週，之後為未到 */
export function sessionWeekStates(currentWeek: number): SessionWeekState[] {
    const cur = Math.min(SESSION_WEEK_COUNT, Math.max(1, Math.floor(currentWeek)));
    return Array.from({ length: SESSION_WEEK_COUNT }, (_, i) => (i + 1 < cur ? 'done' : i + 1 === cur ? 'current' : 'todo'));
}

export function academySessionPageView(input: AcademySessionInput, lookup: SessionTextLookup): AcademySessionPageView {
    const t = (key: string, fallback: string, ...args: (string | number)[]) => sessionText(lookup, key, fallback, ...args);
    const stateLabelOf: Record<SessionWeekState, string> = {
        done: t('ui.academy.session.week_done', '已完成'),
        current: t('ui.academy.session.week_now', '本週'),
        todo: t('ui.academy.session.week_todo', '未到'),
    };
    const weeks = sessionWeekStates(input.currentWeek).map((state, i) => ({
        label: t('ui.academy.session.week', '第 {0} 週', i + 1),
        stateLabel: stateLabelOf[state],
        state,
    }));
    return {
        title: t('ui.academy.session.title', '學府修業・第 {0} 季', input.seasonNo),
        weeks,
        speakerLabel: input.mentorName !== null
            ? t('ui.academy.session.mentor', '教官：{0}', input.mentorName)
            : t('ui.academy.session.mentor_none', '無教官'),
        dialogue: input.dialogue,
        rest: { label: t('ui.academy.session.btn_rest', '休息'), enabled: input.canRest },
        train: { label: t('ui.academy.session.btn_train', '修習'), enabled: input.canTrain },
        leave: { label: t('ui.academy.flow.leave', '暫離（進度保留）'), enabled: true },
    };
}

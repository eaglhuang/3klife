/**
 * AcademyReplacementNoticeModel — 「學府先生離開告示」的畫面資料（純邏輯，不依賴 cc）。
 *
 * 把 AcademyReplacementFlowState 與人選轉成顯示資料：標題、人選卡、代課提示、下方按鈕。
 * 文字只給 key 與參數，並附上繁中預設文字（語系檔還沒收前用）。
 * 紅點沿用 hasAcademyPendingBadge，不另立規則。
 * 說明頁、教學、更新說明不在本檔處理，也不解釋原因。
 */
import {
    ACADEMY_SUBSTITUTED_MARK,
    applyAcademyReplacementChoice,
    hasAcademyPendingBadge,
    type AcademyReplacementChoice,
    type AcademyReplacementFlowState,
} from '../../core/systems/nurture/AcademyReplacementFlow';
import {
    REPLACEMENT_CAPTION_MARK_STEADY,
    REPLACEMENT_TEACHER_MAX,
    type ReplacementTeacher,
} from '../../core/systems/nurture/AcademyReplacementTeacher';

const K = 'ui.academy.replacement_notice.';

/** 標題：{name} 已老死（唯一觸發原因） */
export const NOTICE_TITLE_KEY = `${K}title` as const;
/** 轉蛋教官卡小字：容貌如昔 */
export const NOTICE_CAPTION_STEADY_KEY = `${K}caption.steady_looks` as const;
/** 轉蛋教官卡年齡欄：年歲不詳 */
export const NOTICE_AGE_UNKNOWN_KEY = `${K}age.unknown_age` as const;
/** 退役教官年齡欄：{n} 歲 */
export const NOTICE_AGE_YEARS_KEY = `${K}age.years` as const;
/** 退役教官年事已高標記 */
export const NOTICE_NEAR_OLD_KEY = `${K}badge.near_old` as const;
/** 按鈕：請這位來（每張人選卡上） */
export const NOTICE_BTN_PICK_KEY = `${K}btn.pick` as const;
/** 按鈕：先請代課 */
export const NOTICE_BTN_SUBSTITUTE_KEY = `${K}btn.substitute` as const;
/** 小字連結：晚點再說 */
export const NOTICE_BTN_DEFER_KEY = `${K}btn.defer` as const;
/** 代課提示（沒有人選時） */
export const NOTICE_HINT_SUBSTITUTE_KEY = `${K}hint.substitute` as const;

/** 繁中預設文字（語系檔未收時使用；{0}、{name} 等為參數） */
export const ACADEMY_REPLACEMENT_NOTICE_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [NOTICE_TITLE_KEY]: '{name} 已老死，學府出缺一位教官。',
    [NOTICE_CAPTION_STEADY_KEY]: '容貌如昔',
    [NOTICE_AGE_UNKNOWN_KEY]: '年歲不詳',
    [NOTICE_AGE_YEARS_KEY]: '{n} 歲',
    [NOTICE_NEAR_OLD_KEY]: '年事已高',
    [NOTICE_BTN_PICK_KEY]: '請這位來',
    [NOTICE_BTN_SUBSTITUTE_KEY]: '先請代課',
    [NOTICE_BTN_DEFER_KEY]: '晚點再說',
    [NOTICE_HINT_SUBSTITUTE_KEY]: '可讓武將退役來教，或從轉蛋取得教官卡',
};

export type NoticeParamValue = string | number;

/** 一段文字：語系 key、參數、繁中預設（已代入參數） */
export interface NoticeText {
    readonly key: string;
    readonly params: Readonly<Record<string, NoticeParamValue>>;
    readonly fallback: string;
}

export type NoticeAction = 'PICK' | 'SUBSTITUTE' | 'DEFER';

export interface NoticeButton {
    readonly action: NoticeAction;
    /** PICK 才有：要請來的人選 id */
    readonly teacherId: string | null;
    readonly label: NoticeText;
    /** primary：實心鈕；link：小字連結 */
    readonly style: 'primary' | 'link';
}

export type NoticeAge =
    | { readonly mark: 'unknown'; readonly text: NoticeText }
    | { readonly mark: 'years'; readonly years: number; readonly text: NoticeText };

export interface NoticeCandidateCard {
    readonly teacherId: string;
    readonly kind: ReplacementTeacher['kind'];
    /** 小字：只有轉蛋教官卡（容貌如昔）；退役教官為 null */
    readonly caption: NoticeText | null;
    readonly age: NoticeAge;
    /** 退役教官的專長（原字串）；轉蛋卡為 null */
    readonly specialty: string | null;
    /** 年事已高標記：只有退役教官且 isNearOld 為真 */
    readonly nearOldBadge: NoticeText | null;
    readonly pickButton: NoticeButton;
}

export interface AcademyReplacementNoticeView {
    readonly departedTeacherId: string;
    readonly title: NoticeText;
    /** 人選卡（最多 REPLACEMENT_TEACHER_MAX 張，順序與 pickAcademyReplacementTeachers 一致） */
    readonly cards: readonly NoticeCandidateCard[];
    /** 代課提示：只有沒有人選時才有 */
    readonly hint: NoticeText | null;
    /** 下方選擇：有人選 → [先請代課, 晚點再說]；沒有人選 → 只有 [先請代課] */
    readonly bottomButtons: readonly NoticeButton[];
}

function fmt(template: string, params: Readonly<Record<string, NoticeParamValue>>): string {
    return template.replace(/\{([A-Za-z0-9_]+)\}/g, (whole, name: string) =>
        Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole,
    );
}

function textOf(key: string, params: Readonly<Record<string, NoticeParamValue>> = {}): NoticeText {
    const template = ACADEMY_REPLACEMENT_NOTICE_FALLBACK_ZH_TW[key] ?? key;
    return { key, params, fallback: fmt(template, params) };
}

function buttonOf(action: NoticeAction, key: string, style: NoticeButton['style'], teacherId: string | null = null): NoticeButton {
    return { action, teacherId, label: textOf(key), style };
}

function cardOf(t: ReplacementTeacher): NoticeCandidateCard {
    const pickButton = buttonOf('PICK', NOTICE_BTN_PICK_KEY, 'primary', t.id);
    if (t.kind === 'gacha_card') {
        return {
            teacherId: t.id,
            kind: t.kind,
            caption: t.captionMark === REPLACEMENT_CAPTION_MARK_STEADY ? textOf(NOTICE_CAPTION_STEADY_KEY) : null,
            age: { mark: 'unknown', text: textOf(NOTICE_AGE_UNKNOWN_KEY) },
            specialty: null,
            nearOldBadge: null,
            pickButton,
        };
    }
    return {
        teacherId: t.id,
        kind: t.kind,
        caption: null,
        age: { mark: 'years', years: t.age, text: textOf(NOTICE_AGE_YEARS_KEY, { n: t.age }) },
        specialty: t.specialty,
        nearOldBadge: t.isNearOld ? textOf(NOTICE_NEAR_OLD_KEY) : null,
        pickButton,
    };
}

/**
 * 告示是否要顯示。
 * - 無告示或已 FILLED：不顯示。
 * - OPEN 且未決定（decidedRound 為 null）：顯示。
 * - 已決定（請了人／代課／晚點再說）：不顯示，下一回合 tick 才釋出。
 * - 沒有人選的代課告示：引擎已記 decidedRound，但需由玩家按「先請代課」才關，故以延期小表的已請代課記錄判斷。
 */
export function isAcademyReplacementNoticeOpen(state: AcademyReplacementFlowState): boolean {
    const p = state.pending;
    if (p === null || p.status === 'FILLED') return false;
    if (p.decidedRound === null) return true;
    if (p.candidates.length > 0) return false;
    return state.deferrals[p.departedTeacherId] !== ACADEMY_SUBSTITUTED_MARK;
}

/**
 * 組出告示畫面資料。告示不顯示時回 null。
 * departedName：離任教官的顯示名（由呼叫端從武將資料取得）。
 */
export function buildAcademyReplacementNoticeView(
    state: AcademyReplacementFlowState,
    departedName: string,
): AcademyReplacementNoticeView | null {
    if (!isAcademyReplacementNoticeOpen(state)) return null;
    const p = state.pending!;
    const shown = p.candidates.slice(0, REPLACEMENT_TEACHER_MAX);
    const noCandidate = shown.length === 0;

    return {
        departedTeacherId: p.departedTeacherId,
        title: textOf(NOTICE_TITLE_KEY, { name: departedName }),
        cards: shown.map(cardOf),
        hint: noCandidate ? textOf(NOTICE_HINT_SUBSTITUTE_KEY) : null,
        bottomButtons: noCandidate
            ? [buttonOf('SUBSTITUTE', NOTICE_BTN_SUBSTITUTE_KEY, 'primary')]
            : [
                buttonOf('SUBSTITUTE', NOTICE_BTN_SUBSTITUTE_KEY, 'primary'),
                buttonOf('DEFER', NOTICE_BTN_DEFER_KEY, 'link'),
            ],
    };
}

/** 點擊轉發：按鈕 → 流程選擇（給呼叫端 applyAcademyReplacementChoice） */
export function choiceOfNoticeButton(button: NoticeButton): AcademyReplacementChoice {
    switch (button.action) {
        case 'PICK':
            return { kind: 'PICK', teacherId: button.teacherId ?? '' };
        case 'SUBSTITUTE':
            return { kind: 'SUBSTITUTE' };
        case 'DEFER':
            return { kind: 'DEFER' };
    }
}

/** 點擊後的新狀態（薄包裝，方便畫面層直接用） */
export function applyNoticeButton(state: AcademyReplacementFlowState, button: NoticeButton): AcademyReplacementFlowState {
    return applyAcademyReplacementChoice(state, choiceOfNoticeButton(button));
}

/** 紅點：沿用流程的 hasAcademyPendingBadge（只有晚點再說過才亮） */
export function academyReplacementRedDot(state: AcademyReplacementFlowState): boolean {
    return hasAcademyPendingBadge(state);
}

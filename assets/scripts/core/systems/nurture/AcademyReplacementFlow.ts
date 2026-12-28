/**
 * 學府先生補位流程（補位狀態、老死觸發、代課、延期提醒）— 純函式，不依賴 cc。
 * 不讀寫存檔、不讀寫本機儲存（延期的讀寫在 AcademyReplacementStore.ts，由呼叫端注入）、不做亂數、不改規則數值。
 *
 * 規則重點：
 *   1. 唯一觸發原因：退役武將教官老死（OLD_AGE）。戰死、被俘、投奔、調職、退役等一律不建立狀態。
 *   2. 離任教官有站位才觸發；同一位先生只觸發一次（triggeredIds 記錄已觸發的 id）。
 *   3. 有人選（AcademyReplacementTeacher 回傳 OK）→ 狀態 OPEN，列出人選；
 *      沒有人選 → 狀態 SUBSTITUTING（代課中），提示代碼 SUBSTITUTE_HINT，沒有人選卡，課不中斷但沒有專長加成。
 *   4. 玩家選擇（applyChoice）：PICK 指定人選（必須在候選內，否則拒絕並保持原狀態）、SUBSTITUTE 先請代課、DEFER 晚點再說。
 *   5. 延期：DEFER 記 deferredUntilRound = 當前回合 + ACADEMY_DEFER_ROUNDS，reminded=false。
 *      到達該回合時提醒一次（reminded=true、pendingBadge=true，回傳 REMINDER 事件）；之後不再跳窗，只維持 pendingBadge。
 *   6. 呼叫端須在每回合呼叫 tickRound 更新 round，再做觸發或選擇。
 */
import {
    pickAcademyReplacementTeachers,
    type ReplacementCandidateInput,
    type ReplacementTeacher,
} from './AcademyReplacementTeacher';

/** 唯一會觸發補位的離任原因 */
export const ACADEMY_TRIGGER_REASON_OLD_AGE = 'OLD_AGE' as const;

/** 晚點再說的延後回合數 */
export const ACADEMY_DEFER_ROUNDS = 4;

/** 代課中的提示文字代碼（文案由畫面層取；內容：可讓武將退役來教，或從轉蛋取得教官卡） */
export const SUBSTITUTE_HINT_CODE = 'SUBSTITUTE_HINT' as const;

/** 代課先生名稱的 i18n key（沿用開蒙的「無專長的學府先生」人物，只取名稱，不改開蒙） */
export const SUBSTITUTE_NAME_KEY = 'ui.kaimeng.observer_name' as const;
/** 名稱本地備援（i18n 缺 key 時使用） */
export const SUBSTITUTE_NAME_FALLBACK = '學府先生' as const;

/** 離任原因。只有 OLD_AGE 會觸發補位，其餘列出僅為讓呼叫端明確傳入。 */
export type AcademyDepartureReason =
    | 'OLD_AGE'
    | 'KIA'
    | 'CAPTURED'
    | 'DEFECTED'
    | 'TRANSFERRED'
    | 'RETIRED';

/** 延期紀錄（本機儲存的內容；不進存檔） */
export interface ReplacementDeferral {
    /** 延期對應的離任教官 id */
    teacherId: string;
    /** 到達此回合時提醒 */
    deferredUntilRound: number;
    /** 是否已提醒過一次 */
    reminded: boolean;
    /** 學府小紅點 */
    pendingBadge: boolean;
}

export interface SubstituteInfo {
    nameKey: typeof SUBSTITUTE_NAME_KEY;
    nameFallback: typeof SUBSTITUTE_NAME_FALLBACK;
    /** 代課先生沒有專長加成 */
    specialtyBonus: false;
}

/** OPEN：有人選待選；SUBSTITUTING：代課中；FILLED：已選定人選 */
export type ReplacementStatus = 'OPEN' | 'SUBSTITUTING' | 'FILLED';

export interface AcademyReplacementPending {
    departedTeacherId: string;
    status: ReplacementStatus;
    /** 人選（最多 3 位；沒有人選時為空陣列） */
    candidates: ReplacementTeacher[];
    /** 提示文字代碼：代課中為 SUBSTITUTE_HINT，其餘 null */
    hintCode: typeof SUBSTITUTE_HINT_CODE | null;
    /** 代課先生資訊（僅代課中；其餘 null） */
    substitute: SubstituteInfo | null;
    /** 玩家選定的人選 id（FILLED 時） */
    chosenTeacherId: string | null;
}

export interface AcademyReplacementFlowState {
    /** 目前回合（由 tickRound 更新） */
    round: number;
    /** 已觸發過補位的離任教官 id */
    triggeredIds: readonly string[];
    /** 目前補位狀態（無則 null） */
    pending: AcademyReplacementPending | null;
    /** 延期紀錄（無延期則 null） */
    deferral: ReplacementDeferral | null;
}

export type AcademyReplacementChoice =
    | { kind: 'PICK'; teacherId: string }
    | { kind: 'SUBSTITUTE' }
    | { kind: 'DEFER' };

export type AcademyReplacementEvent = { kind: 'REMINDER'; departedTeacherId: string };

export interface AcademyDepartureInput {
    departedTeacherId: string;
    reason: AcademyDepartureReason;
    /** 離任教官是否有站位 */
    hadSeat: boolean;
    /** 可用教官清單（交給 pickAcademyReplacementTeachers 篩選） */
    candidates: ReadonlyArray<ReplacementCandidateInput>;
}

const SUBSTITUTE_INFO: SubstituteInfo = {
    nameKey: SUBSTITUTE_NAME_KEY,
    nameFallback: SUBSTITUTE_NAME_FALLBACK,
    specialtyBonus: false,
};

/** 建立初始狀態（deferral 可由呼叫端從本機儲存讀回後傳入） */
export function createAcademyReplacementFlowState(
    round: number,
    deferral: ReplacementDeferral | null = null,
): AcademyReplacementFlowState {
    return { round, triggeredIds: [], pending: null, deferral };
}

/**
 * 老死觸發。以下情況回傳原狀態（同一物件，無變化）：
 * - 原因不是 OLD_AGE
 * - 離任教官沒有站位
 * - 此 id 已觸發過（同一位先生只觸發一次）
 * - 目前已有未結案的補位（OPEN 或 SUBSTITUTING；單一補位槽，不另開）
 */
export function triggerAcademyDeparture(
    state: AcademyReplacementFlowState,
    input: AcademyDepartureInput,
): AcademyReplacementFlowState {
    if (input.reason !== ACADEMY_TRIGGER_REASON_OLD_AGE) return state;
    if (!input.hadSeat) return state;
    if (state.triggeredIds.includes(input.departedTeacherId)) return state;
    if (state.pending !== null && state.pending.status !== 'FILLED') return state;

    const picked = pickAcademyReplacementTeachers({
        candidates: input.candidates,
        departedTeacherId: input.departedTeacherId,
    });
    const substituting = picked.teachers.length === 0;

    const pending: AcademyReplacementPending = {
        departedTeacherId: input.departedTeacherId,
        status: substituting ? 'SUBSTITUTING' : 'OPEN',
        candidates: picked.teachers,
        hintCode: substituting ? SUBSTITUTE_HINT_CODE : null,
        substitute: substituting ? SUBSTITUTE_INFO : null,
        chosenTeacherId: null,
    };

    return {
        ...state,
        triggeredIds: [...state.triggeredIds, input.departedTeacherId],
        pending,
        deferral: null,
    };
}

/**
 * 套用玩家選擇。回傳新狀態（不改傳入物件）。
 * - 無補位、或已 FILLED → 原狀態
 * - PICK：teacherId 不在候選內 → 拒絕，回原狀態；在候選內 → FILLED，清除延期
 * - SUBSTITUTE：改為代課中（SUBSTITUTING），清除延期
 * - DEFER：記 deferredUntilRound = round + ACADEMY_DEFER_ROUNDS，reminded=false，pendingBadge=false
 */
export function applyAcademyReplacementChoice(
    state: AcademyReplacementFlowState,
    choice: AcademyReplacementChoice,
): AcademyReplacementFlowState {
    const p = state.pending;
    if (p === null || p.status === 'FILLED') return state;

    switch (choice.kind) {
        case 'PICK': {
            if (p.status !== 'OPEN') return state;
            if (!p.candidates.some(t => t.id === choice.teacherId)) return state;
            return {
                ...state,
                pending: { ...p, status: 'FILLED', chosenTeacherId: choice.teacherId },
                deferral: null,
            };
        }
        case 'SUBSTITUTE': {
            return {
                ...state,
                pending: {
                    ...p,
                    status: 'SUBSTITUTING',
                    hintCode: SUBSTITUTE_HINT_CODE,
                    substitute: SUBSTITUTE_INFO,
                },
                deferral: null,
            };
        }
        case 'DEFER': {
            return {
                ...state,
                deferral: {
                    teacherId: p.departedTeacherId,
                    deferredUntilRound: state.round + ACADEMY_DEFER_ROUNDS,
                    reminded: false,
                    pendingBadge: false,
                },
            };
        }
    }
}

/**
 * 回合推進。更新 round；若有延期且已到期：
 * - 尚未提醒 → 提醒一次（reminded=true、pendingBadge=true），回傳 REMINDER 事件
 * - 已提醒 → 不再跳窗，只確保 pendingBadge=true，不回傳事件
 * 未到期、無延期、或補位已 FILLED → 不回傳事件。
 */
export function tickAcademyReplacementRound(
    state: AcademyReplacementFlowState,
    round: number,
): { state: AcademyReplacementFlowState; event: AcademyReplacementEvent | null } {
    const next: AcademyReplacementFlowState = { ...state, round };
    const p = next.pending;
    const d = next.deferral;
    if (p === null || p.status === 'FILLED' || d === null) {
        return { state: next, event: null };
    }
    if (round < d.deferredUntilRound) {
        return { state: next, event: null };
    }
    if (!d.reminded) {
        return {
            state: { ...next, deferral: { ...d, reminded: true, pendingBadge: true } },
            event: { kind: 'REMINDER', departedTeacherId: p.departedTeacherId },
        };
    }
    if (!d.pendingBadge) {
        return { state: { ...next, deferral: { ...d, pendingBadge: true } }, event: null };
    }
    return { state: next, event: null };
}

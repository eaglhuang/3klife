/**
 * 學府先生補位流程（補位狀態、老死觸發、代課、延期提醒、排隊）— 純函式，不依賴 cc。
 * 不讀寫存檔、不讀寫本機儲存（延期的讀寫在 AcademyReplacementStore.ts，由呼叫端注入）、不做亂數、不改規則數值。
 *
 * 規則重點：
 *   1. 唯一觸發原因：退役武將教官老死（OLD_AGE）。戰死、被俘、投奔、調職、退役等一律不建立狀態。
 *   2. 離任教官有站位才算數。「待補名單」不另存：由呼叫端每回合傳入「目前哪些先生位子是空的（由代課頂著）」推算。
 *   3. 單一告示槽、一次只跳一位：有未處理的告示時不跳下一位；處理完（請人／先請代課／晚點再說／關掉告示）後，
 *      下一回合 tick 才跳下一位。待補順序：先到期的延期提醒，再依空位順序。
 *   4. 有人選（AcademyReplacementTeacher 回傳 OK）→ 告示 OPEN，列出人選；
 *      沒有人選 → 告示 SUBSTITUTING（代課中），提示代碼 SUBSTITUTE_HINT，沒有人選卡，課不中斷但沒有專長加成。
 *   5. 玩家選擇（applyChoice）：PICK 指定人選（必須在候選內，否則拒絕並保持原狀態）；
 *      SUBSTITUTE 先請代課；DEFER 晚點再說；DISMISS 關掉告示沒選人（與 DEFER 同樣處理）。
 *   6. 延期小表 deferrals：位子編號 → 延期到的回合（deferredUntilRound = 當前回合 + ACADEMY_DEFER_ROUNDS）。
 *      最多 ACADEMY_DEFERRAL_MAX 筆，超過就丟最舊一筆（插入順序最前者）。
 *      到期回合 tick 時，該位子重新跳出告示（REMINDER 事件），並移出延期小表。
 *   7. 紅點：只要延期小表非空（有延期或關掉沒選的位子）即亮（hasAcademyPendingBadge）。
 *      跳出告示的當回合，該位子已移出延期表，所以不會重複亮紅點。位子補上（PICK 或被呼叫端視為不再空缺）後，待補與紅點都消失。
 *   8. 呼叫端須在每回合呼叫 tickAcademyReplacementRound（帶當回合的空位清單）更新 round，再做選擇。
 *      choice 的 decidedRound 為當回合；同一回合內不會跳下一位，要等下一回合 tick。
 *
 * 位子編號 = 離任教官 id（departedTeacherId）。位子編號請勿用純數字字串（物件鍵的排序規則會影響「最舊」判定）。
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

/** 延期小表的上限筆數（超過丟最舊一筆） */
export const ACADEMY_DEFERRAL_MAX = 6;

/** 延期小表中「已請代課」的記錄值（不是合法回合數，沿用同一張小表，不加新欄位）。重載後仍不再跳告示、不亮紅點 */
export const ACADEMY_SUBSTITUTED_MARK = -1 as const;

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

/** 延期小表：位子編號 → 延期到的回合（本機儲存的內容；不進存檔） */
export type AcademyDeferrals = Readonly<Record<string, number>>;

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
    /** 玩家做出選擇（PICK／SUBSTITUTE／DEFER／DISMISS）的回合；未選為 null。下一回合 tick 才釋出告示 */
    decidedRound: number | null;
}

export interface AcademyReplacementFlowState {
    /** 目前回合（由 tickRound 更新） */
    round: number;
    /** 已跳出過告示（或已處理）的離任教官 id */
    triggeredIds: readonly string[];
    /** 目前告示（無則 null） */
    pending: AcademyReplacementPending | null;
    /** 延期小表（位子編號 → 延期到的回合；最多 ACADEMY_DEFERRAL_MAX 筆） */
    deferrals: AcademyDeferrals;
}

export type AcademyReplacementChoice =
    | { kind: 'PICK'; teacherId: string }
    | { kind: 'SUBSTITUTE' }
    | { kind: 'DEFER' }
    | { kind: 'DISMISS' };

export type AcademyReplacementEvent = { kind: 'REMINDER'; departedTeacherId: string };

export interface AcademyDepartureInput {
    departedTeacherId: string;
    reason: AcademyDepartureReason;
    /** 離任教官是否有站位（空位清單中的項目須為 true） */
    hadSeat: boolean;
    /** 可用教官清單（交給 pickAcademyReplacementTeachers 篩選） */
    candidates: ReadonlyArray<ReplacementCandidateInput>;
}

const SUBSTITUTE_INFO: SubstituteInfo = {
    nameKey: SUBSTITUTE_NAME_KEY,
    nameFallback: SUBSTITUTE_NAME_FALLBACK,
    specialtyBonus: false,
};

function hasOwn(obj: object, key: string): boolean {
    return Object.prototype.hasOwnProperty.call(obj, key);
}

/** 超過上限時丟最舊（插入順序最前）的筆數，回傳新物件 */
export function capAcademyDeferrals(d: AcademyDeferrals): AcademyDeferrals {
    const keys = Object.keys(d);
    if (keys.length <= ACADEMY_DEFERRAL_MAX) return d;
    const out: Record<string, number> = {};
    for (const k of keys.slice(keys.length - ACADEMY_DEFERRAL_MAX)) out[k] = d[k];
    return out;
}

/** 此位子是否已記為「已請代課」 */
function isSubstitutedId(d: AcademyDeferrals, id: string): boolean {
    return hasOwn(d, id) && d[id] === ACADEMY_SUBSTITUTED_MARK;
}

function withDeferral(d: AcademyDeferrals, id: string, until: number): AcademyDeferrals {
    const rest: Record<string, number> = {};
    for (const k of Object.keys(d)) {
        if (k !== id) rest[k] = d[k];
    }
    rest[id] = until;
    return capAcademyDeferrals(rest);
}

function withoutDeferral(d: AcademyDeferrals, id: string): AcademyDeferrals {
    if (!hasOwn(d, id)) return d;
    const rest: Record<string, number> = {};
    for (const k of Object.keys(d)) {
        if (k !== id) rest[k] = d[k];
    }
    return rest;
}

/** 建立初始狀態（deferrals 可由呼叫端從本機儲存讀回後傳入） */
export function createAcademyReplacementFlowState(
    round: number,
    deferrals: AcademyDeferrals = {},
): AcademyReplacementFlowState {
    return { round, triggeredIds: [], pending: null, deferrals: capAcademyDeferrals(deferrals) };
}

/** 只有老死且有站位的離任才進入待補推算 */
function isQueueable(input: AcademyDepartureInput): boolean {
    return input.reason === ACADEMY_TRIGGER_REASON_OLD_AGE && input.hadSeat;
}

/**
 * 建立告示。沒有人選時直接是代課中，不需玩家選擇，因此 decidedRound = 當回合（下一回合 tick 釋出）。
 */
function buildPending(input: AcademyDepartureInput, round: number): AcademyReplacementPending {
    const picked = pickAcademyReplacementTeachers({
        candidates: input.candidates,
        departedTeacherId: input.departedTeacherId,
    });
    const substituting = picked.teachers.length === 0;
    return {
        departedTeacherId: input.departedTeacherId,
        status: substituting ? 'SUBSTITUTING' : 'OPEN',
        candidates: picked.teachers,
        hintCode: substituting ? SUBSTITUTE_HINT_CODE : null,
        substitute: substituting ? SUBSTITUTE_INFO : null,
        chosenTeacherId: null,
        decidedRound: substituting ? round : null,
    };
}

/**
 * 單一位子的跳窗（直接指定）。以下情況回傳原狀態（同一物件）：
 * - 原因不是 OLD_AGE、或沒有站位
 * - 此 id 已跳過（同一位先生只跳一次）
 * - 目前已有告示（OPEN、代課中或已決定但尚未釋出）：單一告示槽，不插隊；
 *   該位子仍是空位，會由下一回合的 tickAcademyReplacementRound 推算到，不會遺失。
 */
export function triggerAcademyDeparture(
    state: AcademyReplacementFlowState,
    input: AcademyDepartureInput,
): AcademyReplacementFlowState {
    if (!isQueueable(input)) return state;
    if (state.triggeredIds.includes(input.departedTeacherId)) return state;
    if (isSubstitutedId(state.deferrals, input.departedTeacherId)) return state;
    if (state.pending !== null) return state;

    return {
        ...state,
        triggeredIds: [...state.triggeredIds, input.departedTeacherId],
        pending: buildPending(input, state.round),
    };
}

/**
 * 待補名單（由空位推算，不另存）。回傳位子編號，依空位清單順序，已去重。
 * 包含：尚未跳過的空位、延期中的空位、目前告示（OPEN）的空位。
 * 不包含：已處理且仍由代課頂著的空位（請代課後／已決定的告示）。
 */
export function deriveAcademyReplacementQueue(
    state: AcademyReplacementFlowState,
    vacancies: ReadonlyArray<AcademyDepartureInput>,
): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const v of vacancies) {
        if (!isQueueable(v)) continue;
        const id = v.departedTeacherId;
        if (seen.has(id)) continue;
        seen.add(id);
        if (isSubstitutedId(state.deferrals, id)) continue;
        const waiting =
            hasOwn(state.deferrals, id) ||
            !state.triggeredIds.includes(id) ||
            (state.pending !== null && state.pending.status === 'OPEN' && state.pending.departedTeacherId === id);
        if (waiting) out.push(id);
    }
    return out;
}

/** 紅點：延期小表有「延期」紀錄即亮（晚點再說或關掉告示沒選人）；已請代課不亮 */
export function hasAcademyPendingBadge(state: AcademyReplacementFlowState): boolean {
    return Object.values(state.deferrals).some(v => v !== ACADEMY_SUBSTITUTED_MARK);
}

/**
 * 套用玩家選擇。回傳新狀態（不改傳入物件）。
 * - 無告示、或已 FILLED → 原狀態
 * - PICK：teacherId 不在候選內 → 拒絕，回原狀態；在候選內 → FILLED，移出延期表
 * - SUBSTITUTE：改為代課中（SUBSTITUTING），延期表記 ACADEMY_SUBSTITUTED_MARK（已請代課；不亮紅點、不再跳）
 * - DEFER / DISMISS：記 deferrals[位子] = round + ACADEMY_DEFER_ROUNDS；告示保留為已決定，下一回合 tick 釋出
 * 所有有效選擇都記 decidedRound = 當回合。
 */
export function applyAcademyReplacementChoice(
    state: AcademyReplacementFlowState,
    choice: AcademyReplacementChoice,
): AcademyReplacementFlowState {
    const p = state.pending;
    if (p === null || p.status === 'FILLED') return state;
    const id = p.departedTeacherId;

    switch (choice.kind) {
        case 'PICK': {
            if (p.status !== 'OPEN') return state;
            if (!p.candidates.some(t => t.id === choice.teacherId)) return state;
            return {
                ...state,
                pending: { ...p, status: 'FILLED', chosenTeacherId: choice.teacherId, decidedRound: state.round },
                deferrals: withoutDeferral(state.deferrals, id),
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
                    decidedRound: state.round,
                },
                deferrals: withDeferral(state.deferrals, id, ACADEMY_SUBSTITUTED_MARK),
            };
        }
        case 'DEFER':
        case 'DISMISS': {
            return {
                ...state,
                pending: { ...p, decidedRound: state.round },
                deferrals: withDeferral(state.deferrals, id, state.round + ACADEMY_DEFER_ROUNDS),
            };
        }
    }
}

/**
 * 回合推進。更新 round，並依空位清單推進待補：
 * 1. 空位清單沒有的位子（已補上）→ 移出延期表（待補與紅點都消失）。
 * 2. 告示若已處理（decidedRound 早於本回合）或其位子已不在空位清單 → 釋出。同回合處理的不釋出（下一回合才跳下一位）。
 * 3. 告示為空時，跳下一位：先到期的延期提醒（回傳 REMINDER 事件，並移出延期表），再依空位順序跳未跳過的位子。
 * 一次最多跳一位。
 */
export function tickAcademyReplacementRound(
    state: AcademyReplacementFlowState,
    round: number,
    vacancies: ReadonlyArray<AcademyDepartureInput>,
): { state: AcademyReplacementFlowState; event: AcademyReplacementEvent | null } {
    const valid = vacancies.filter(isQueueable);
    const validIds = new Set(valid.map(v => v.departedTeacherId));

    let deferrals: AcademyDeferrals = {};
    for (const k of Object.keys(state.deferrals)) {
        if (validIds.has(k)) deferrals = { ...deferrals, [k]: state.deferrals[k] };
    }

    let pending = state.pending;
    if (pending !== null) {
        const released =
            !validIds.has(pending.departedTeacherId) ||
            (pending.decidedRound !== null && pending.decidedRound < round);
        if (released) pending = null;
    }

    let triggeredIds: readonly string[] = state.triggeredIds;
    let event: AcademyReplacementEvent | null = null;

    if (pending === null) {
        const dueFirst = valid.find(v =>
            hasOwn(deferrals, v.departedTeacherId) &&
            !isSubstitutedId(deferrals, v.departedTeacherId) &&
            deferrals[v.departedTeacherId] <= round,
        );
        const fresh = valid.find(v =>
            !triggeredIds.includes(v.departedTeacherId) &&
            !isSubstitutedId(deferrals, v.departedTeacherId),
        );
        const next = dueFirst ?? fresh;
        if (next !== undefined) {
            const id = next.departedTeacherId;
            if (hasOwn(deferrals, id)) {
                event = { kind: 'REMINDER', departedTeacherId: id };
                deferrals = withoutDeferral(deferrals, id);
            } else {
                triggeredIds = [...triggeredIds, id];
            }
            pending = buildPending(next, round);
        }
    }

    return {
        state: { round, triggeredIds, pending, deferrals },
        event,
    };
}

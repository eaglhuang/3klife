/**
 * 學府先生空位告示：每回合推算（開關、空位、延期小表、告示推進）— 純函式，不依賴 cc。
 *
 * 規則（總PM 裁定）：
 *   1. 開關預設關。關閉時不推算、不跳、不亮紅點，也不讀寫延期表（結果與現在完全相同）。
 *   2. 開關與延期表都存本機儲存（注入式 AcademyReplacementStorageLike），不進存檔、不改 SAVE_VERSION。
 *   3. 空位由 computeMentorVacancies 推算；同一回合只推一次（以 prev.round === turn 當快取鍵）。
 *   4. 分不出死或離開，所有空位一律以 OLD_AGE（唯一可補位原因）餵給流程；教官卡永不列入（computeMentorVacancies 已排除）。
 *   5. 名冊判斷：查無（null）＝不在名冊；status 為 dead ＝不在名冊；被俘、出征、借調＝在位。
 *   6. 重開畫面時延期表讀回；延期中與已請代課的位子視為已跳過，不重跳新告示。
 */
import { computeMentorVacancies } from '../../core/systems/nurture/AcademyMentorVacancy';
import {
    ACADEMY_TRIGGER_REASON_OLD_AGE,
    createAcademyReplacementFlowState,
    hasAcademyPendingBadge,
    tickAcademyReplacementRound,
    type AcademyDepartureInput,
    type AcademyReplacementEvent,
    type AcademyReplacementFlowState,
} from '../../core/systems/nurture/AcademyReplacementFlow';
import {
    createKeyValueStoreFromStorage,
    readAcademyDeferrals,
    writeAcademyDeferrals,
    type AcademyReplacementKeyValueStore,
    type AcademyReplacementStorageLike,
} from '../../core/systems/nurture/AcademyReplacementStore';
import type { ReplacementCandidateInput } from '../../core/systems/nurture/AcademyReplacementTeacher';
import type { ReplacementGeneralFact } from '../../core/systems/nurture/AcademyReplacementCandidateSource';
import type { AcademyReplacementNoticeView, NoticeButton } from './AcademyReplacementNoticeModel';

/** 開關的本機儲存 key（與延期表分開；值 '1' 為開，其餘（含缺值）為關） */
export const ACADEMY_REPLACEMENT_NOTICE_ENABLED_KEY = 'academy_replacement_notice_enabled_v1' as const;

/** 控制器對接的依賴（由大廳注入；沒接就整條路徑不走） */
export interface AcademyReplacementNoticeDeps {
    /** 本機儲存（localStorage 形狀）；null＝讀不到本機儲存，功能視為關閉 */
    storage: AcademyReplacementStorageLike | null;
    /** 武將名冊查詢：查無回 null（不在名冊）；有回狀態（dead 視為不在名冊） */
    generalStatusOf(id: string): { status?: unknown } | null;
    /** 人選來源的名冊事實（陣亡、出征、被囚等），以來源武將 id 為鍵；沒接＝不擋來源武將（只看教官卡本身） */
    candidateGeneralFacts?(): ReadonlyMap<string, ReplacementGeneralFact>;
    /** 顯示告示；沒接＝不跳（延期表仍照常推進） */
    show?(view: AcademyReplacementNoticeView, press: (button: NoticeButton) => void): void;
    /** 收起告示 */
    hide?(): void;
}

/** 網址參數開關：?academyMentorNotice=1 才開（預設關；其餘值、缺值一律關） */
export const ACADEMY_MENTOR_NOTICE_URL_PARAM = 'academyMentorNotice' as const;

export function isAcademyMentorNoticeUrlOn(search: string | null | undefined): boolean {
    if (typeof search !== 'string' || search === '') return false;
    try {
        return new URLSearchParams(search).get(ACADEMY_MENTOR_NOTICE_URL_PARAM) === '1';
    } catch {
        return false;
    }
}

/**
 * 依網址參數決定功能用的儲存：開著時，開關鍵固定回 '1'，延期表照常走底層儲存；
 * 關著時回 null，整條路徑不走（不推算、不跳、不亮紅點，與現在相同）。
 */
export function academyReplacementStorageOf(base: AcademyReplacementStorageLike | null, on: boolean): AcademyReplacementStorageLike | null {
    if (!on || !base) return null;
    return {
        getItem: (key: string) => (key === ACADEMY_REPLACEMENT_NOTICE_ENABLED_KEY ? '1' : base.getItem(key)),
        setItem: (key: string, value: string) => base.setItem(key, value),
        removeItem: (key: string) => base.removeItem(key),
    };
}

/** 開關是否開著（給呼叫端直接用本機儲存判斷，不必自己組 store） */
export function readAcademyReplacementNoticeEnabledIn(storage: AcademyReplacementStorageLike | null): boolean {
    return readAcademyReplacementNoticeEnabled(storage ? createKeyValueStoreFromStorage(storage) : null);
}

export function readAcademyReplacementNoticeEnabled(store: AcademyReplacementKeyValueStore | null): boolean {
    if (!store) return false;
    try {
        return store.get(ACADEMY_REPLACEMENT_NOTICE_ENABLED_KEY) === '1';
    } catch {
        return false;
    }
}

export function writeAcademyReplacementNoticeEnabled(storage: AcademyReplacementStorageLike | null, enabled: boolean): boolean {
    if (!storage) return false;
    try {
        const store = createKeyValueStoreFromStorage(storage);
        if (enabled) store.set(ACADEMY_REPLACEMENT_NOTICE_ENABLED_KEY, '1');
        else store.remove(ACADEMY_REPLACEMENT_NOTICE_ENABLED_KEY);
        return true;
    } catch {
        return false;
    }
}

/** 名冊判斷（供 computeMentorVacancies）：查無＝不在；dead＝不在；其餘（被俘、出征、借調）＝在位 */
export function isGeneralInRosterForVacancy(entry: { status?: unknown } | null | undefined): boolean {
    if (!entry) return false;
    return String(entry.status ?? '').toLowerCase() !== 'dead';
}

/** 空位座位 → 流程用的離任輸入（位子編號 = 武將 id；原因一律 OLD_AGE，見檔頭第 4 點） */
export function vacancyDeparturesOf(
    mentors: unknown,
    seats: readonly number[],
    candidates: readonly ReplacementCandidateInput[],
): AcademyDepartureInput[] {
    if (!Array.isArray(mentors)) return [];
    const out: AcademyDepartureInput[] = [];
    for (const seat of seats) {
        const mentor = mentors[seat] as { generalId?: unknown } | null | undefined;
        if (!mentor || typeof mentor.generalId !== 'string' || mentor.generalId === '') continue;
        out.push({
            departedTeacherId: mentor.generalId,
            reason: ACADEMY_TRIGGER_REASON_OLD_AGE,
            hadSeat: true,
            candidates,
        });
    }
    return out;
}

/** 重開畫面時從本機延期表還原流程狀態；延期中與已請代課的位子視為已跳過（不重跳） */
export function restoreAcademyReplacementState(
    storage: AcademyReplacementStorageLike | null,
    turn: number,
): AcademyReplacementFlowState {
    const store = storage ? createKeyValueStoreFromStorage(storage) : null;
    const deferrals = store ? readAcademyDeferrals(store) : {};
    const base = createAcademyReplacementFlowState(turn, deferrals);
    return { ...base, triggeredIds: Object.keys(base.deferrals) };
}

export interface AcademyReplacementRoundInput {
    readonly storage: AcademyReplacementStorageLike | null;
    readonly turn: number;
    /** 學府先生名單（gimmickStatePayload.mentors） */
    readonly mentors: unknown;
    readonly isGeneralInRoster: (id: string) => boolean;
    readonly candidates: readonly ReplacementCandidateInput[];
    /** 上一次的流程狀態（控制器快取）；null＝尚未推算過 */
    readonly prev: AcademyReplacementFlowState | null;
}

export type AcademyReplacementRoundResult =
    | { readonly ran: false }
    | {
        readonly ran: true;
        readonly state: AcademyReplacementFlowState;
        readonly event: AcademyReplacementEvent | null;
        readonly vacancyCount: number;
    };

/**
 * 每回合推算一次。開關關閉、或同一回合已推算過（prev.round === turn）→ { ran: false }，不動任何東西。
 */
export function runAcademyReplacementRound(input: AcademyReplacementRoundInput): AcademyReplacementRoundResult {
    const store = input.storage ? createKeyValueStoreFromStorage(input.storage) : null;
    if (!readAcademyReplacementNoticeEnabled(store)) return { ran: false };
    if (input.prev !== null && input.prev.round === input.turn) return { ran: false };

    const seats = computeMentorVacancies(input.mentors, input.isGeneralInRoster);
    const vacancies = vacancyDeparturesOf(input.mentors, seats, input.candidates);
    const base = input.prev ?? restoreAcademyReplacementState(input.storage, input.turn);
    const { state, event } = tickAcademyReplacementRound(base, input.turn, vacancies);
    if (store) writeAcademyDeferrals(store, state.deferrals);
    return { ran: true, state, event, vacancyCount: vacancies.length };
}

/** 玩家按下告示的任一鈕後，把延期表寫回本機（失敗不拋） */
export function commitAcademyReplacementDeferrals(
    storage: AcademyReplacementStorageLike | null,
    state: AcademyReplacementFlowState,
): boolean {
    if (!storage) return false;
    return writeAcademyDeferrals(createKeyValueStoreFromStorage(storage), state.deferrals);
}

/**
 * 紅點：開關關閉＝不亮。開著時看記憶體中的流程狀態；還沒推算過（例如剛開機）就看本機延期表。
 */
export function academyReplacementBadgeOf(
    state: AcademyReplacementFlowState | null,
    storage: AcademyReplacementStorageLike | null,
): boolean {
    const store = storage ? createKeyValueStoreFromStorage(storage) : null;
    if (!readAcademyReplacementNoticeEnabled(store)) return false;
    const current = state ?? createAcademyReplacementFlowState(0, store ? readAcademyDeferrals(store) : {});
    return hasAcademyPendingBadge(current);
}

// @spec-source → 學府入學前支援編組（academy-gap-audit-1211 A8）；教官系統（支援卡）§L-4
/**
 * AcademySupportFormationView — 學府入學前的支援編組畫面（獨立元件，純邏輯，不依賴 cc）。
 *
 * 做四件事：
 * 1. 左欄列出自己的支援卡，點一下放進第一個空格（再點一次取下）。
 * 2. 中欄列出可借的好友武將（借用判定沿用 listBorrowCandidates，不重寫規則），不能借的列附原因。
 * 3. 右欄是編組：自有 5 格（允許空位）＋第 6 格借用格（最多 1 位）；編組合法性沿用 validateAcademyEnrollGroup。
 * 4. 確定鈕只在編組合法時回呼 onConfirm(state)；不碰引擎，是否真的入學由接線端決定。
 *
 * 輸出 AcademyFlowViewState，節點 id 見 academy-support-formation-main.json，由 applyFlowView 套用。
 * 所有函式都是純函式：不修改傳入的快照與狀態，每次操作回傳新的狀態。
 */
import { MENTOR_DECK_SIZE } from '../../core/systems/MentorDeck';
import {
    listBorrowCandidates,
    validateAcademyEnrollGroup,
    type AcademyBorrowCandidate,
    type AcademyBorrowGroupRules,
    type AcademyGroupError,
    type AcademyGroupValidation,
} from '../../core/systems/nurture/AcademyBorrowCandidates';
import type {
    AcademyBorrowLedger,
    AcademyBorrowRules,
    BorrowableGeneralSnapshot,
} from '../../core/systems/nurture/AcademyBorrowedSupport';
import { canAddToDeck, findDeckDuplicatePersons } from '../../core/systems/nurture/AcademyInstructorDeck';
import type { DuplicatePerson } from '../../core/gacha/InstructorFormation';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';

/** 自有格數（與引擎 MentorDeck 一致；版面固定 5 格） */
export const ACADEMY_SUPPORT_OWN_SLOTS = MENTOR_DECK_SIZE;
/** 左欄自有支援卡最多列幾張（版面固定列數） */
export const ACADEMY_SUPPORT_OWN_ROWS = 8;
/** 中欄借用候選最多列幾位（版面固定列數） */
export const ACADEMY_SUPPORT_BORROW_ROWS = 6;

const K = 'ui.academy.supportform.';

/** 語系檔還沒載入時的繁中後備字（與 zh-TW 分檔同值，測試會對照） */
export const ACADEMY_SUPPORT_FORMATION_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}title`]: '支援編組',
    [`${K}hint`]: '從自己的支援卡選最多 5 位，外加最多 1 位借來的好友武將。',
    [`${K}ownHeader`]: '自有支援卡',
    [`${K}borrowHeader`]: '借用好友',
    [`${K}slotsHeader`]: '編組',
    [`${K}ownEmpty`]: '目前沒有可選的自有支援卡',
    [`${K}borrowEmpty`]: '目前沒有可借的好友武將',
    [`${K}slotEmpty`]: '空位',
    [`${K}slotBorrowEmpty`]: '未借用',
    [`${K}reason.blocked`]: '目前無法借用',
    [`${K}reason.alreadyInGroup`]: '這位武將已在編組中',
    [`${K}confirm`]: '確定編組',
    [`${K}close`]: '返回',
    [`${K}error.SLOT_COUNT`]: '編組格數不對',
    [`${K}error.DUPLICATE_GENERAL`]: '同一位武將不能重複上陣',
    [`${K}error.DUPLICATE_PERSON`]: '同一位武將不能重複上陣，請換掉一張',
    [`${K}error.TOO_FEW_OWN`]: '自有支援卡至少要上 {0} 位',
    [`${K}error.BORROWED_SLOT_OVERFLOW`]: '借用格最多 {0} 位',
    [`${K}ready`]: '編組完成，可以入學',
};

/** 編組狀態：自有格放武將 id（null 為空位）；借用格放借來那張卡的 cardKey 與武將 id */
export interface AcademySupportFormationState {
    readonly ownSlots: readonly (string | null)[];
    readonly borrowedCardKey: string | null;
    readonly borrowedGeneralId: string | null;
}

/** 左欄一列：自己的支援卡（generalId 即卡上的武將） */
export interface AcademySupportOwnCandidate {
    readonly generalId: string;
    readonly displayName: string;
}

export interface AcademySupportFormationInput {
    readonly ownCandidates: readonly AcademySupportOwnCandidate[];
    readonly snapshots: readonly BorrowableGeneralSnapshot[];
    readonly ledger: AcademyBorrowLedger;
    readonly rules: AcademyBorrowRules;
    readonly groupRules: AcademyBorrowGroupRules;
    readonly borrowerId: string;
    readonly turn: number;
}

export interface AcademySupportOwnRow {
    readonly index: number;
    readonly generalId: string;
    readonly displayName: string;
    readonly selected: boolean;
    /** 同一武將的另一張卡已在編組（含借用格），不能再放 */
    readonly blocked: boolean;
}

export interface AcademySupportBorrowRow {
    readonly index: number;
    readonly candidate: AcademyBorrowCandidate;
    readonly selected: boolean;
}

export interface AcademySupportFormationModel {
    /** 左欄（最多 ACADEMY_SUPPORT_OWN_ROWS 列） */
    readonly ownRows: readonly AcademySupportOwnRow[];
    /** 中欄（最多 ACADEMY_SUPPORT_BORROW_ROWS 列，可借者在前） */
    readonly borrowRows: readonly AcademySupportBorrowRow[];
    /** 全部借用候選（applyBorrowPick 用，不受列數限制） */
    readonly borrowCandidates: readonly AcademyBorrowCandidate[];
    /** 右欄自有 5 格：武將名稱，空位為 null */
    readonly slotNames: readonly (string | null)[];
    /** 右欄借用格：借來的武將名稱，沒借為 null */
    readonly borrowedName: string | null;
    readonly validation: AcademyGroupValidation;
    /** 編組裡同一武將（personId）撞人的清單（含借用格）；空陣列＝沒撞 */
    readonly duplicates: readonly DuplicatePerson[];
    /** 編組合法（格數、重複武將都過）才可確定 */
    readonly canConfirm: boolean;
    readonly groupRules: AcademyBorrowGroupRules;
}

/** 目前編組裡所有已放的鍵（自有格＋借用格的武將 id） */
function deckKeysOf(state: Readonly<AcademySupportFormationState>): string[] {
    const keys = state.ownSlots.filter((g): g is string => typeof g === 'string' && g.length > 0);
    if (state.borrowedGeneralId) keys.push(state.borrowedGeneralId);
    return keys;
}

/**
 * 舊存檔或預設編組帶進來的教官，可能同一武將兩張。這裡照原樣放進格子（不過濾），讓玩家看見並自己換掉一張；
 * 不用 applyAcademySupportOwnPick（它會擋撞人）。同一個 id 只留一格。
 */
export function seedAcademySupportOwn(generalIds: readonly string[]): AcademySupportFormationState {
    const slots: (string | null)[] = Array.from({ length: ACADEMY_SUPPORT_OWN_SLOTS }, () => null);
    const seen = new Set<string>();
    let at = 0;
    for (const gid of generalIds) {
        if (seen.has(gid) || at >= slots.length) continue;
        seen.add(gid);
        slots[at++] = gid;
    }
    return { ownSlots: slots, borrowedCardKey: null, borrowedGeneralId: null };
}

/** 空白編組狀態 */
export function createEmptyAcademySupportFormation(): AcademySupportFormationState {
    return { ownSlots: Array.from({ length: ACADEMY_SUPPORT_OWN_SLOTS }, () => null), borrowedCardKey: null, borrowedGeneralId: null };
}

/** 建立畫面資料。不修改傳入的快照、帳本與狀態。 */
export function buildAcademySupportFormationModel(
    input: Readonly<AcademySupportFormationInput>,
    state: Readonly<AcademySupportFormationState>,
): AcademySupportFormationModel {
    const borrowCandidates = listBorrowCandidates(
        input.snapshots,
        input.ledger,
        input.rules,
        input.groupRules,
        input.borrowerId,
        input.turn,
        state.ownSlots,
    );
    const ownNameOf = new Map<string, string>();
    for (const c of input.ownCandidates) ownNameOf.set(c.generalId, c.displayName);

    const ownRows: AcademySupportOwnRow[] = input.ownCandidates
        .slice(0, ACADEMY_SUPPORT_OWN_ROWS)
        .map((c, index) => ({
            index,
            generalId: c.generalId,
            displayName: c.displayName,
            selected: state.ownSlots.indexOf(c.generalId) >= 0,
            blocked: state.ownSlots.indexOf(c.generalId) < 0 && !canAddToDeck(deckKeysOf(state), c.generalId),
        }));

    const borrowRows: AcademySupportBorrowRow[] = borrowCandidates
        .slice(0, ACADEMY_SUPPORT_BORROW_ROWS)
        .map((candidate, index) => ({
            index,
            candidate,
            selected: state.borrowedCardKey === candidate.cardKey,
        }));

    const slotNames = state.ownSlots.map((gid) => (gid === null ? null : (ownNameOf.get(gid) ?? gid)));
    const borrowed = state.borrowedCardKey === null
        ? undefined
        : borrowCandidates.find((c) => c.cardKey === state.borrowedCardKey);
    const borrowedName = borrowed === undefined ? null : borrowed.displayName;
    const borrowedGeneralIds = borrowed === undefined ? [] : [borrowed.generalId];

    const validation = validateAcademyEnrollGroup(
        { ownGeneralIds: state.ownSlots, borrowedGeneralIds },
        input.groupRules,
    );
    const duplicates = findDeckDuplicatePersons(deckKeysOf(state));

    return {
        ownRows,
        borrowRows,
        borrowCandidates,
        slotNames,
        borrowedName,
        validation,
        duplicates,
        canConfirm: validation.ok && duplicates.length === 0,
        groupRules: input.groupRules,
    };
}

/** 左欄點一張自有支援卡：已上陣則取下；否則放進第一個空格；沒有空格時狀態不變。 */
export function applyAcademySupportOwnPick(
    state: Readonly<AcademySupportFormationState>,
    generalId: string,
): AcademySupportFormationState {
    const at = state.ownSlots.indexOf(generalId);
    if (at >= 0) return { ...state, ownSlots: state.ownSlots.map((g, i) => (i === at ? null : g)) };
    const empty = state.ownSlots.indexOf(null);
    if (empty < 0) return state;
    // 同一武將的另一張卡已在編組（含借用格）不能再放（PROG-2-12620）；只擋新放入，取下永遠可以
    if (!canAddToDeck(deckKeysOf(state), generalId)) return state;
    return { ...state, ownSlots: state.ownSlots.map((g, i) => (i === empty ? generalId : g)) };
}

/** 中欄點一位借用候選：不能借的不動；同一張已借則取下；否則換成這張。 */
export function applyAcademySupportBorrowPick(
    state: Readonly<AcademySupportFormationState>,
    model: Readonly<AcademySupportFormationModel>,
    cardKey: string,
): AcademySupportFormationState {
    const candidate = model.borrowCandidates.find((c) => c.cardKey === cardKey);
    if (candidate === undefined || !candidate.canBorrow) return state;
    if (state.borrowedCardKey === cardKey) return { ...state, borrowedCardKey: null, borrowedGeneralId: null };
    return { ...state, borrowedCardKey: candidate.cardKey, borrowedGeneralId: candidate.generalId };
}

/** 清掉第 index 個自有格（0 起算）。 */
export function applyAcademySupportSlotClear(
    state: Readonly<AcademySupportFormationState>,
    index: number,
): AcademySupportFormationState {
    if (index < 0 || index >= state.ownSlots.length) return state;
    return { ...state, ownSlots: state.ownSlots.map((g, i) => (i === index ? null : g)) };
}

/** 清掉借用格。 */
export function applyAcademySupportBorrowClear(state: Readonly<AcademySupportFormationState>): AcademySupportFormationState {
    return { ...state, borrowedCardKey: null, borrowedGeneralId: null };
}

/** 確定鈕：只有編組合法才回呼 onConfirm(state) 並回傳 true；不合法不回呼。 */
export function pickAcademySupportConfirm(
    model: Readonly<AcademySupportFormationModel>,
    state: Readonly<AcademySupportFormationState>,
    onConfirm: (state: AcademySupportFormationState) => void,
): boolean {
    if (!model.canConfirm) return false;
    onConfirm(state);
    return true;
}

function textOf(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_SUPPORT_FORMATION_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? match : String(value);
    });
}

/** 點被擋的列時給的原因；控制器用它當暫時提示（不放入、不借） */
export function academySupportBlockNotice(lookup: AcademyFlowTextLookup, alreadyInGroup: boolean): string {
    return textOf(lookup, alreadyInGroup ? `${K}reason.alreadyInGroup` : `${K}reason.blocked`);
}

function errorTextOf(lookup: AcademyFlowTextLookup, model: Readonly<AcademySupportFormationModel>): string {
    if (model.duplicates.length > 0) return textOf(lookup, `${K}error.DUPLICATE_PERSON`);
    if (model.validation.ok) return textOf(lookup, `${K}ready`);
    const first: AcademyGroupError = model.validation.errors[0];
    const args: (string | number)[] = first === 'TOO_FEW_OWN'
        ? [model.groupRules.minOwnFilledSlots]
        : first === 'BORROWED_SLOT_OVERFLOW'
            ? [model.groupRules.maxBorrowedSlots]
            : [];
    return textOf(lookup, `${K}error.${first}`, ...args);
}

/** 把畫面資料轉成節點內容（文字、顯示、可點）。 */
export function academySupportFormationView(
    model: Readonly<AcademySupportFormationModel>,
    lookup: AcademyFlowTextLookup,
    notice: string | null = null,
): AcademyFlowViewState {
    const texts: Record<string, string> = {
        supportFormationTitle: textOf(lookup, `${K}title`),
        supportFormationHint: textOf(lookup, `${K}hint`),
        supportFormationCloseLabel: textOf(lookup, `${K}close`),
        supportFormationConfirmLabel: textOf(lookup, `${K}confirm`),
        supportOwnHeader: textOf(lookup, `${K}ownHeader`),
        supportBorrowHeader: textOf(lookup, `${K}borrowHeader`),
        supportSlotsHeader: textOf(lookup, `${K}slotsHeader`),
        supportOwnEmpty: textOf(lookup, `${K}ownEmpty`),
        supportBorrowEmpty: textOf(lookup, `${K}borrowEmpty`),
        supportFormationError: notice ?? errorTextOf(lookup, model),
        supportSlotBorrowName: model.borrowedName ?? textOf(lookup, `${K}slotBorrowEmpty`),
    };
    const actives: Record<string, boolean> = {
        supportOwnEmpty: model.ownRows.length === 0,
        supportBorrowEmpty: model.borrowRows.length === 0,
        supportFormationError: true,
    };
    const enabled: Record<string, boolean> = {
        supportFormationClose: true,
        supportFormationConfirm: model.canConfirm,
        supportSlotBorrow: model.borrowedName !== null,
    };

    for (let i = 0; i < ACADEMY_SUPPORT_OWN_ROWS; i++) {
        const row = model.ownRows[i];
        const present = row !== undefined;
        texts[`supportPickOwnName${i}`] = present ? row.displayName : '';
        actives[`supportPickOwn${i}`] = present;
        actives[`supportPickOwnSelected${i}`] = present && row.selected;
        actives[`supportPickOwnLock${i}`] = present && row.blocked;
        // 被擋的列也可點：點了由控制器顯示原因，不放入
        enabled[`supportPickOwn${i}`] = present;
    }
    for (let i = 0; i < ACADEMY_SUPPORT_BORROW_ROWS; i++) {
        const row = model.borrowRows[i];
        const present = row !== undefined;
        const blocked = present && !row.candidate.canBorrow;
        texts[`supportPickBorrowName${i}`] = present ? row.candidate.displayName : '';
        const reasonKey = row?.candidate.alreadyInGroup ? `${K}reason.alreadyInGroup` : `${K}reason.blocked`;
        texts[`supportPickBorrowReason${i}`] = blocked ? textOf(lookup, reasonKey) : '';
        actives[`supportPickBorrow${i}`] = present;
        actives[`supportPickBorrowReason${i}`] = blocked;
        actives[`supportPickBorrowSelected${i}`] = present && row.selected;
        // 被擋的列也可點：點了由控制器顯示原因，不借
        enabled[`supportPickBorrow${i}`] = present;
    }
    for (let i = 0; i < ACADEMY_SUPPORT_OWN_SLOTS; i++) {
        const name = model.slotNames[i] ?? null;
        texts[`supportSlotName${i}`] = name ?? textOf(lookup, `${K}slotEmpty`);
        actives[`supportSlotFilled${i}`] = name !== null;
        enabled[`supportSlot${i}`] = name !== null;
    }
    return { texts, actives, enabled };
}


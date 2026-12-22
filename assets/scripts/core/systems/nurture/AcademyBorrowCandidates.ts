/**
 * AcademyBorrowCandidates — 學府借好友武將當支援卡：候選清單與編組驗證（純邏輯，不依賴 cc）。
 *
 * 規格：教官系統（支援卡）§L-4（12/09 裁定）。
 *   - 候選清單：列出好友／他玩家武將快照中可借的卡；可借判定沿用 AcademyBorrowedSupport.checkBorrowable
 *     （每學年次數、同卡冷卻、不能借自己、快照合法性），不重寫規則。
 *   - 編組驗證：自有 5 格（允許空位）＋第 6 格借用卡；同一位武將不能重複（自有與借用合併判斷）；
 *     借用格不超過每局上限（ACADEMY_BORROWED_DECK_MAX_PER_RUN）。
 *   - 數值（候選上限、自有最少上榜數）放 academy-borrow-rules.json，標「建議值待 PM 校準」。
 *
 * 所有函式都是純函式：不改輸入、不讀系統時間、不讀存檔；回合由呼叫端傳入。
 * 不改 AcademyBorrowedSupport.ts／AcademyBorrowedDeck.ts 的任何簽名。
 *
 * Unity 對照：像一個 Query（列出可選的候選）加一個 Validator（編組合法性檢查），
 * 規則表仍是同一份 ScriptableObject（規則檔），這裡只多讀兩個欄位。
 */

import {
    buildBorrowedSupportCard,
    checkBorrowable,
    type AcademyBorrowBlockReason,
    type AcademyBorrowLedger,
    type AcademyBorrowRules,
    type BorrowableGeneralSnapshot,
} from './AcademyBorrowedSupport';
import { ACADEMY_BORROWED_DECK_MAX_PER_RUN } from './AcademyBorrowedDeck';
import { MENTOR_DECK_SIZE } from '../MentorDeck';
import { canAddToDeck, findDeckDuplicatePersons } from './AcademyInstructorDeck';

/** 編組群組規則（對應 academy-borrow-rules.json 的新增欄位；建議值，待 PM 校準） */
export interface AcademyBorrowGroupRules {
    /** 候選清單最多列幾筆（建議值，待 PM 校準） */
    candidateListLimit: number;
    /** 自有 5 格至少要上榜幾位（0 表示可全空；建議值，待 PM 校準） */
    minOwnFilledSlots: number;
    /** 第 6 格借用格上限（§L-4 裁定：每局最多借 1 張，固定值，不讀 JSON） */
    maxBorrowedSlots: number;
}

const DEFAULT_CANDIDATE_LIST_LIMIT = 20;
const DEFAULT_MIN_OWN_FILLED_SLOTS = 0;

function nonNegInt(v: unknown, fallback: number): number {
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;
}

/** 讀入同一份借用規則 JSON 的群組欄位；缺欄位或型別不對退回預設，不丟例外。 */
export function normalizeAcademyBorrowGroupRules(raw: unknown): AcademyBorrowGroupRules {
    const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    return {
        // 最小值 1：設成 0 會把候選清單清空，玩家無法借
        candidateListLimit: Math.max(1, nonNegInt(src.candidateListLimit, DEFAULT_CANDIDATE_LIST_LIMIT)),
        minOwnFilledSlots: nonNegInt(src.minOwnFilledSlots, DEFAULT_MIN_OWN_FILLED_SLOTS),
        maxBorrowedSlots: ACADEMY_BORROWED_DECK_MAX_PER_RUN,
    };
}

/** 候選清單的一列：可借與否一起給，畫面可據此置灰並顯示原因 */
export interface AcademyBorrowCandidate {
    /** 借用卡 key：borrowed:<ownerId>:<generalId> */
    cardKey: string;
    ownerId: string;
    generalId: string;
    displayName: string;
    /** 借來後的羈絆（已依 bondCap 夾限） */
    bond: number;
    canBorrow: boolean;
    /** 不可借時的原因；可借時為 null（自有編組已有同一位武將時為 null，見 alreadyInGroup） */
    blocked: AcademyBorrowBlockReason | null;
    /** 自有 5 格已有同一位武將（編組會回 DUPLICATE_GENERAL），畫面應顯示「已在編組中」 */
    alreadyInGroup: boolean;
}

function isBlankId(s: unknown): boolean {
    return typeof s !== 'string' || s.length === 0;
}

/**
 * 列出可借的候選。
 * - 排除：借自己的武將（SELF_BORROW）與快照不合法者（ownerId／generalId 空白）。
 * - 同一 cardKey 只保留第一筆。
 * - 可借判定沿用 checkBorrowable；次數已滿或冷卻中仍列出，但 canBorrow 為 false，附 blocked 原因。
 * - 排序：可借者在前；同組內羈絆高者在前；其餘保留輸入順序（穩定排序）。
 * - 數量依 groupRules.candidateListLimit 截斷。
 * 不改傳入的帳本與快照。
 */
export function listBorrowCandidates(
    snapshots: readonly BorrowableGeneralSnapshot[],
    ledger: AcademyBorrowLedger,
    rules: AcademyBorrowRules,
    groupRules: AcademyBorrowGroupRules,
    borrowerId: string,
    turn: number,
    ownGeneralIds: readonly (string | null | undefined)[] = [],
): AcademyBorrowCandidate[] {
    const seen = new Set<string>();
    const owned = new Set<string>(ownGeneralIds.filter((id): id is string => typeof id === 'string' && id.length > 0));
    const rows: AcademyBorrowCandidate[] = [];
    for (const snap of snapshots) {
        if (!snap || isBlankId(snap.ownerId) || isBlankId(snap.generalId)) continue;
        if (snap.ownerId === borrowerId) continue;
        const cardKey = `borrowed:${snap.ownerId}:${snap.generalId}`;
        if (seen.has(cardKey)) continue;
        seen.add(cardKey);

        const check = checkBorrowable(ledger, rules, { borrowerId, snapshot: snap, turn });
        const card = buildBorrowedSupportCard(snap, rules, turn);
        // 同一武將（personId）的另一張卡在自有格也算已在編組（PROG-2-12620）
        const alreadyInGroup = owned.has(snap.generalId) || !canAddToDeck(Array.from(owned), snap.generalId);
        rows.push({
            cardKey,
            ownerId: snap.ownerId,
            generalId: snap.generalId,
            displayName: snap.displayName,
            bond: card.bond,
            canBorrow: check.ok && !alreadyInGroup,
            blocked: check.ok ? null : check.blocked,
            alreadyInGroup,
        });
    }

    // 穩定排序：Array.prototype.sort 在現代引擎為穩定排序，這裡以索引兜底確保結果可重現
    const indexed = rows.map((r, i) => ({ r, i }));
    indexed.sort((a, b) => {
        if (a.r.canBorrow !== b.r.canBorrow) return a.r.canBorrow ? -1 : 1;
        if (a.r.bond !== b.r.bond) return b.r.bond - a.r.bond;
        return a.i - b.i;
    });
    const sorted = indexed.map((x) => x.r);
    return sorted.slice(0, groupRules.candidateListLimit);
}

/** 編組輸入：自有 5 格與第 6 格借用格，各自給武將 id（null 或空字串為空位） */
export interface AcademyEnrollGroupInput {
    /** 自有 5 格的武將 id；長度必須等於 MENTOR_DECK_SIZE */
    ownGeneralIds: ReadonlyArray<string | null>;
    /** 第 6 格借用格的武將 id（借用卡所屬武將） */
    borrowedGeneralIds: ReadonlyArray<string | null>;
}

export type AcademyGroupError = 'SLOT_COUNT' | 'DUPLICATE_GENERAL' | 'TOO_FEW_OWN' | 'BORROWED_SLOT_OVERFLOW';

export interface AcademyGroupValidation {
    ok: boolean;
    errors: AcademyGroupError[];
    /** 重複出現的武將 id（去重後列出） */
    duplicateGeneralIds: string[];
    /** 自有格實際上榜人數 */
    filledOwn: number;
}

function slotId(v: string | null | undefined): string | null {
    return typeof v === 'string' && v.length > 0 ? v : null;
}

/**
 * 編組驗證（不改輸入）：
 * - SLOT_COUNT：自有格數不等於 MENTOR_DECK_SIZE。
 * - DUPLICATE_GENERAL：自有與借用合併後，同一位武將出現兩次以上（不論來自哪位原主）。
 * - TOO_FEW_OWN：自有上榜人數少於 minOwnFilledSlots。
 * - BORROWED_SLOT_OVERFLOW：借用格有效武將數超過 maxBorrowedSlots。
 */
export function validateAcademyEnrollGroup(
    input: AcademyEnrollGroupInput,
    groupRules: AcademyBorrowGroupRules,
): AcademyGroupValidation {
    const errors: AcademyGroupError[] = [];
    const own = input.ownGeneralIds.map(slotId);
    const borrowed = input.borrowedGeneralIds.map(slotId);

    if (own.length !== MENTOR_DECK_SIZE) errors.push('SLOT_COUNT');

    const filledOwn = own.filter((id) => id !== null).length;
    if (filledOwn < groupRules.minOwnFilledSlots) errors.push('TOO_FEW_OWN');

    const borrowedFilled = borrowed.filter((id) => id !== null).length;
    if (borrowedFilled > groupRules.maxBorrowedSlots) errors.push('BORROWED_SLOT_OVERFLOW');

    const seenIds = new Set<string>();
    const duplicateGeneralIds: string[] = [];
    for (const id of own.concat(borrowed)) {
        if (id === null) continue;
        if (!seenIds.has(id)) {
            seenIds.add(id);
        } else if (duplicateGeneralIds.indexOf(id) < 0) {
            duplicateGeneralIds.push(id);
        }
    }
    // 同一武將（personId）的兩張不同卡也算重複（例：趙雲 R 與趙雲 SSR）；只在新編組確認時檢查，舊存檔的編組不會被改動
    for (const dup of findDeckDuplicatePersons(Array.from(seenIds))) {
        for (const id of dup.cardIds) if (duplicateGeneralIds.indexOf(id) < 0) duplicateGeneralIds.push(id);
    }
    if (duplicateGeneralIds.length > 0) errors.push('DUPLICATE_GENERAL');

    return {
        ok: errors.length === 0,
        errors,
        duplicateGeneralIds,
        filledOwn,
    };
}

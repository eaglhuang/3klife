/**
 * AcademyBorrowedSupport — 學府支援卡來源：借用好友或其他玩家的武將（純邏輯，不依賴 cc）。
 *
 * 規格：教官系統（支援卡）§L-4（12/09 裁定）；學年以回合計（12/10 修正：原誤以季計、每年 4 季）。
 *   - 支援卡來源除轉蛋池外，也可借用好友或其他玩家的武將快照。
 *   - 借用不消耗對方武將、不寫回對方存檔；只給借用者的這次學府培育加成。
 *   - 羈絆上限降級（bondCap），每學年借用次數與同一張卡冷卻放 academy-borrow-rules.json。
 *
 * 與 FriendBorrow.ts（MENT-14，好友展示教官槽、每日 1 次）是不同來源，互不取代。
 * 所有函式都是純函式：不改輸入、不讀系統時間；回合由呼叫端傳入（以「回合」為單位的絕對序號，1 起算）。
 *
 * Unity 對照：像一個 ScriptableObject 的借用規則表，加一個 Ledger（借用紀錄清單）；
 * checkBorrowable 是 Validator，commitBorrow 是 Command（回傳新帳本，不就地修改）。
 */

import { ACADEMY_YEAR_TURNS } from './AcademyTypes';

export const ACADEMY_BORROWED_SUPPORT_SCHEMA = 'academy.borrowedSupport.v1';
export const ACADEMY_BORROW_LEDGER_SCHEMA = 'academy.borrowLedger.v1';

/** 借用規則（對應 assets/resources/data/academy-borrow-rules.json；數值為建議值，待 PM 校準） */
export interface AcademyBorrowRules {
    /** 一學年幾回合（兩學年共 36 回合，每年 18 回合；預設取 ACADEMY_YEAR_TURNS，不寫死） */
    turnsPerYear: number;
    /** 每位借用人每學年最多借幾次 */
    yearlyBorrowLimit: number;
    /** 同一原主的同一張武將借用後，要隔幾回合才能再借 */
    sameCardCooldownTurns: number;
    /** 借用卡的羈絆上限：借來的卡羈絆 = min(原值, bondCap) */
    bondCap: number;
    /** 借用卡的卡面倍率（固定值，不隨原主武將變動） */
    borrowMult: number;
}

export const DEFAULT_ACADEMY_BORROW_RULES: Readonly<AcademyBorrowRules> = Object.freeze({
    turnsPerYear: ACADEMY_YEAR_TURNS,
    yearlyBorrowLimit: 2,
    sameCardCooldownTurns: 2,
    bondCap: 3,
    borrowMult: 1,
});

/** 可借用的武將快照（由好友清單或他玩家快照讀出；本模組不讀存檔） */
export interface BorrowableGeneralSnapshot {
    /** 原主玩家 id */
    ownerId: string;
    /** 原主的武將 id */
    generalId: string;
    /** 顯示名稱（給 UI 用） */
    displayName: string;
    /** 原主武將目前的羈絆值 */
    bond: number;
    /** 點撥的學府戰法 id（最多兩招；沒有則空陣列） */
    hintTactics?: string[];
}

/** 借用後可當支援卡使用的簡化資料；可序列化（純 JSON 欄位） */
export interface BorrowedSupportCard {
    schema: typeof ACADEMY_BORROWED_SUPPORT_SCHEMA;
    /** 卡片 key：borrowed:<ownerId>:<generalId>（同一原主同一張卡同一 key） */
    cardKey: string;
    ownerId: string;
    generalId: string;
    displayName: string;
    /** 降級後的羈絆（不超過 bondCap） */
    bond: number;
    mult: number;
    hintTactics: string[];
    /** 借用發生的回合序號 */
    borrowedAtTurn: number;
}

export interface AcademyBorrowRecord {
    borrowerId: string;
    ownerId: string;
    generalId: string;
    /** 借用發生的回合序號 */
    turn: number;
}

export interface AcademyBorrowLedger {
    schema: typeof ACADEMY_BORROW_LEDGER_SCHEMA;
    records: AcademyBorrowRecord[];
}

export type AcademyBorrowBlockReason = 'SELF_BORROW' | 'YEARLY_LIMIT' | 'COOLDOWN' | 'INVALID_SNAPSHOT';

export type AcademyBorrowCheck = { ok: true } | { ok: false; blocked: AcademyBorrowBlockReason };

function posInt(v: unknown, fallback: number, min: number): number {
    return typeof v === 'number' && Number.isFinite(v) && v >= min ? Math.floor(v) : fallback;
}

/** 讀入 JSON 規則；缺欄位或型別不對的欄位退回預設，不丟例外（比照其他 normalize*）。 */
export function normalizeAcademyBorrowRules(raw: unknown): AcademyBorrowRules {
    const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof AcademyBorrowRules, unknown>>;
    const d = DEFAULT_ACADEMY_BORROW_RULES;
    const mult = typeof src.borrowMult === 'number' && Number.isFinite(src.borrowMult) && src.borrowMult > 0
        ? src.borrowMult
        : d.borrowMult;
    return {
        turnsPerYear: posInt(src.turnsPerYear, d.turnsPerYear, 1),
        yearlyBorrowLimit: posInt(src.yearlyBorrowLimit, d.yearlyBorrowLimit, 0),
        sameCardCooldownTurns: posInt(src.sameCardCooldownTurns, d.sameCardCooldownTurns, 0),
        bondCap: posInt(src.bondCap, d.bondCap, 0),
        borrowMult: mult,
    };
}

/** 空帳本 */
export function createEmptyAcademyBorrowLedger(): AcademyBorrowLedger {
    return { schema: ACADEMY_BORROW_LEDGER_SCHEMA, records: [] };
}

/** 存檔讀回：壞掉的紀錄丟掉；整份不是物件時回空帳本。 */
export function normalizeAcademyBorrowLedger(raw: unknown): AcademyBorrowLedger {
    const list = (raw as { records?: unknown } | null | undefined)?.records;
    if (!Array.isArray(list)) return createEmptyAcademyBorrowLedger();
    const records: AcademyBorrowRecord[] = [];
    for (const r of list) {
        if (!r || typeof r !== 'object') continue;
        const o = r as Record<string, unknown>;
        if (typeof o.borrowerId !== 'string' || typeof o.ownerId !== 'string' || typeof o.generalId !== 'string') continue;
        if (typeof o.turn !== 'number' || !Number.isFinite(o.turn)) continue;
        records.push({ borrowerId: o.borrowerId, ownerId: o.ownerId, generalId: o.generalId, turn: Math.floor(o.turn) });
    }
    return { schema: ACADEMY_BORROW_LEDGER_SCHEMA, records };
}

/** 借用卡的 key：同一原主同一張武將共用一個 key */
export function borrowedCardKeyOf(ownerId: string, generalId: string): string {
    return `borrowed:${ownerId}:${generalId}`;
}

export interface AcademyBorrowRequest {
    borrowerId: string;
    snapshot: BorrowableGeneralSnapshot;
    /** 目前回合序號（絕對值） */
    turn: number;
}

/**
 * 判定能否借用。檢查順序固定，回傳第一個擋下的原因：
 * 快照不合法 → 借自己 → 本學年次數已滿 → 同一張卡冷卻中。
 */
export function checkBorrowable(
    ledger: AcademyBorrowLedger,
    rules: AcademyBorrowRules,
    request: AcademyBorrowRequest,
): AcademyBorrowCheck {
    const { borrowerId, snapshot, turn } = request;
    if (!snapshot.ownerId || !snapshot.generalId) return { ok: false, blocked: 'INVALID_SNAPSHOT' };
    if (snapshot.ownerId === borrowerId) return { ok: false, blocked: 'SELF_BORROW' };
    // 回合序必須是有限數：NaN 會讓年度上限與冷卻的比較恆為 false（審查 L-6）
    if (!Number.isFinite(turn)) return { ok: false, blocked: 'INVALID_SNAPSHOT' };

    const year = Math.floor(turn / rules.turnsPerYear);
    const usedThisYear = ledger.records.filter(
        (r) => r.borrowerId === borrowerId && Math.floor(r.turn / rules.turnsPerYear) === year,
    ).length;
    if (usedThisYear >= rules.yearlyBorrowLimit) return { ok: false, blocked: 'YEARLY_LIMIT' };

    const inCooldown = ledger.records.some(
        (r) =>
            r.borrowerId === borrowerId &&
            r.ownerId === snapshot.ownerId &&
            r.generalId === snapshot.generalId &&
            turn - r.turn < rules.sameCardCooldownTurns,
    );
    if (inCooldown) return { ok: false, blocked: 'COOLDOWN' };

    return { ok: true };
}

/** 由快照產生借用卡：羈絆降級到 bondCap，點撥戰法最多保留兩招，不改快照。 */
export function buildBorrowedSupportCard(
    snapshot: BorrowableGeneralSnapshot,
    rules: AcademyBorrowRules,
    turn: number,
): BorrowedSupportCard {
    const bond = Number.isFinite(snapshot.bond) ? Math.max(0, Math.min(Math.floor(snapshot.bond), rules.bondCap)) : 0;
    return {
        schema: ACADEMY_BORROWED_SUPPORT_SCHEMA,
        cardKey: borrowedCardKeyOf(snapshot.ownerId, snapshot.generalId),
        ownerId: snapshot.ownerId,
        generalId: snapshot.generalId,
        displayName: snapshot.displayName,
        bond,
        mult: rules.borrowMult,
        hintTactics: (snapshot.hintTactics ?? []).filter((t) => typeof t === 'string' && t.length > 0).slice(0, 2),
        borrowedAtTurn: turn,
    };
}

export interface AcademyBorrowOutcome {
    /** 新帳本（不改傳入的帳本） */
    ledger: AcademyBorrowLedger;
    card: BorrowedSupportCard;
}

/** 借用：先過 checkBorrowable，失敗回傳 null 且不改帳本。只寫借用人這邊的紀錄，不動原主。 */
export function commitBorrow(
    ledger: AcademyBorrowLedger,
    rules: AcademyBorrowRules,
    request: AcademyBorrowRequest,
): AcademyBorrowOutcome | null {
    if (!checkBorrowable(ledger, rules, request).ok) return null;
    const { borrowerId, snapshot, turn } = request;
    return {
        ledger: {
            schema: ACADEMY_BORROW_LEDGER_SCHEMA,
            records: [
                ...ledger.records,
                { borrowerId, ownerId: snapshot.ownerId, generalId: snapshot.generalId, turn },
            ],
        },
        card: buildBorrowedSupportCard(snapshot, rules, turn),
    };
}

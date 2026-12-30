/**
 * AcademyBorrowedDeck — 學府入學卡組：把借用卡（AcademyBorrowedSupport）合併進可選清單，輸出入學用卡組資料（純邏輯，不依賴 cc）。
 *
 * 規格：教官系統（支援卡）§L-4（12/09 裁定）。
 *   - 自有教官仍是 MentorDeck 的 5 格（MENTOR_DECK_SIZE）；借用卡不占自有格，放在第 6 格（好友借用另做，見 MentorDeck.ts）。
 *   - 每局最多借 1 張（ACADEMY_BORROWED_DECK_MAX_PER_RUN）；超出的借用卡不進清單，列在 droppedBorrowedKeys。
 *   - 借用卡羈絆再依 academy-borrow-rules.json 的 bondCap 夾限一次（不信任傳入的卡已夾過）。
 *   - 借用卡 key 為 cardKey（borrowed:<ownerId>:<generalId>），與自有卡的 uid（mentor-<武將id>）不會撞名。
 *
 * 不改 AcademyBorrowedSupport.ts 與 MentorDeck.ts 的任何簽名；所有函式都是純函式，不改輸入。
 * 只做資料轉接，不做畫面、不寫存檔；入學時採用哪些卡由呼叫端決定。
 *
 * Unity 對照：像一個 Converter：把 Inventory 裡的「借來的卡」加進下拉選單，並限制同局只能放一張，
 * 輸出的是一份可序列化的編成資料（同 MentorDeck 的 string[] 編成槽，外加第 6 格）。
 */
import { ACADEMY_BORROWED_SUPPORT_SCHEMA, type AcademyBorrowRules, type BorrowedSupportCard } from './AcademyBorrowedSupport';
import { MENTOR_DECK_SIZE, type MentorDeck } from '../MentorDeck';

export const ACADEMY_ENROLL_DECK_SCHEMA = 'academy.enrollDeck.v1';

/** 每局最多能借用的卡數（§L-4 裁定：每局最多借 1 張；建議值，待 PM 校準） */
export const ACADEMY_BORROWED_DECK_MAX_PER_RUN = 1;

/** 自有教官候選（呼叫端從持有清單映射而來；本模組不讀教官卡本體） */
export interface AcademyOwnSupportOption {
    /** 教官卡 uid（同一卡 uid 不重複） */
    uid: string;
    displayName: string;
    /** 羈絆值（顯示用，不影響合併規則） */
    bond: number;
}

/** 可選清單的一列：自有卡或借用卡 */
export interface AcademyDeckOption {
    /** 自有卡為 uid；借用卡為 cardKey */
    key: string;
    borrowed: boolean;
    displayName: string;
    bond: number;
}

/** 合併結果：可選清單、實際保留的借用卡、被擋下的借用卡 key（超過每局上限或 cardKey 重複） */
export interface AcademyDeckOptionList {
    options: AcademyDeckOption[];
    borrowedCards: BorrowedSupportCard[];
    droppedBorrowedKeys: string[];
}

/** 玩家在畫面上選的編成：自有 5 格 + 第 6 格借用卡 key */
export interface AcademyDeckSelection {
    ownUids: ReadonlyArray<string | null>;
    borrowedKey: string | null;
}

/** 入學用卡組資料（可序列化） */
export interface AcademyEnrollDeckData {
    schema: typeof ACADEMY_ENROLL_DECK_SCHEMA;
    /** 自有 5 格（MentorDeck 格式）：無效、重複或超出的格子為 null */
    ownDeck: MentorDeck;
    /** 第 6 格借用卡；沒選或選了無效的 key 時為 null */
    borrowedCard: BorrowedSupportCard | null;
}

function isValidBorrowedCard(card: BorrowedSupportCard): boolean {
    return (
        !!card &&
        card.schema === ACADEMY_BORROWED_SUPPORT_SCHEMA &&
        typeof card.cardKey === 'string' && card.cardKey.length > 0 &&
        typeof card.ownerId === 'string' && card.ownerId.length > 0 &&
        typeof card.generalId === 'string' && card.generalId.length > 0
    );
}

function capBond(bond: number, cap: number): number {
    if (!Number.isFinite(bond)) return 0;
    return Math.max(0, Math.min(Math.floor(bond), cap));
}

function normalizeMaxPerRun(n: number): number {
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : ACADEMY_BORROWED_DECK_MAX_PER_RUN;
}

/**
 * 把借用卡合併進可選清單：自有卡在前（保留輸入順序、去除空 uid 與重複 uid），借用卡在後。
 * 借用卡依序檢查：schema／cardKey／ownerId／generalId 不合法 → 略過（不列入 dropped）；
 * cardKey 重複 → 列入 dropped；超過 maxPerRun → 列入 dropped；其餘保留並把羈絆夾到 rules.bondCap。
 * 不改傳入的任何物件。
 */
export function mergeBorrowedIntoOptions(
    own: readonly AcademyOwnSupportOption[],
    borrowed: readonly BorrowedSupportCard[],
    rules: AcademyBorrowRules,
    maxPerRun: number = ACADEMY_BORROWED_DECK_MAX_PER_RUN,
): AcademyDeckOptionList {
    const options: AcademyDeckOption[] = [];
    const seenOwn = new Set<string>();
    for (const o of own) {
        if (!o || typeof o.uid !== 'string' || o.uid.length === 0 || seenOwn.has(o.uid)) continue;
        seenOwn.add(o.uid);
        options.push({ key: o.uid, borrowed: false, displayName: o.displayName, bond: o.bond });
    }

    const limit = normalizeMaxPerRun(maxPerRun);
    const borrowedCards: BorrowedSupportCard[] = [];
    const droppedBorrowedKeys: string[] = [];
    const seenKeys = new Set<string>();
    for (const card of borrowed) {
        if (!card || !isValidBorrowedCard(card)) continue;
        if (seenKeys.has(card.cardKey) || borrowedCards.length >= limit) {
            droppedBorrowedKeys.push(card.cardKey);
            continue;
        }
        seenKeys.add(card.cardKey);
        const capped: BorrowedSupportCard = { ...card, bond: capBond(card.bond, rules.bondCap) };
        borrowedCards.push(capped);
        options.push({ key: capped.cardKey, borrowed: true, displayName: capped.displayName, bond: capped.bond });
    }

    return { options, borrowedCards, droppedBorrowedKeys };
}

/** 預設選擇：自有卡依清單順序取前 5 位，第 6 格不自動借用（借用由玩家決定） */
export function defaultAcademyEnrollSelection(list: AcademyDeckOptionList): AcademyDeckSelection {
    const ownKeys = list.options.filter((o) => !o.borrowed).map((o) => o.key);
    return {
        ownUids: Array.from({ length: MENTOR_DECK_SIZE }, (_, i) => ownKeys[i] ?? null),
        borrowedKey: null,
    };
}

/**
 * 輸出入學用卡組資料。自有格只接受清單中的自有卡（去重、超出 5 格不放入）；
 * 第 6 格只接受清單中實際保留的借用卡 key，其他一律為空。不改傳入的選擇。
 */
export function buildAcademyEnrollDeck(list: AcademyDeckOptionList, selection: AcademyDeckSelection): AcademyEnrollDeckData {
    const ownKeys = new Set(list.options.filter((o) => !o.borrowed).map((o) => o.key));
    const seen = new Set<string>();
    const ownDeck: Array<string | null> = Array.from({ length: MENTOR_DECK_SIZE }, (_, i) => {
        const uid = selection.ownUids[i] ?? null;
        if (!uid || !ownKeys.has(uid) || seen.has(uid)) return null;
        seen.add(uid);
        return uid;
    });

    const borrowedCard = selection.borrowedKey
        ? list.borrowedCards.find((c) => c.cardKey === selection.borrowedKey) ?? null
        : null;

    return {
        schema: ACADEMY_ENROLL_DECK_SCHEMA,
        ownDeck,
        borrowedCard,
    };
}

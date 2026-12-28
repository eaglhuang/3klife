/**
 * 學府先生空位告示的人選來源（純函式，不依賴 cc，不讀寫存檔）。
 *
 * 從現有教官卡與名冊挑出「可以請來」的人選，餵給 pickAcademyReplacementTeachers：
 *   - 轉蛋教官卡（MentorCard.source === 'Gacha'）→ gacha_card
 *   - 退役武將教官（MentorCard.source === 'Retire'）→ retired_general（年紀取 retiredAge）
 * 其餘來源（俘虜、傭兵、子嗣）不列入人選。
 *
 * 排除規則：
 *   1. 已任教：卡的 uid 或來源武將 id，已出現在目前先生名單（mentors）的 generalId／uid／cardId。
 *   2. 借調中：卡的 uid 在 lockedUids 內（已被別處使用）。
 *   3. 來源武將在名冊內但不可請來：陣亡、被囚、出征、趕路、任務中、離線派遣、打工、培育、哺乳、占用中。
 *   4. 退役教官的來源武將查無（不在名冊）→ 不列入。
 * 排除後的順序與去重交給 pickAcademyReplacementTeachers（最多 3 位、依 id 字典序、無人選回 NO_CANDIDATE）。
 */
import type { ReplacementCandidateInput } from './AcademyReplacementTeacher';

/** 教官卡來源的常數（與 MentorCard.source 同值；不 import 以免拉入 cc 相依） */
export const REPLACEMENT_SOURCE_GACHA = 'Gacha' as const;
export const REPLACEMENT_SOURCE_RETIRE = 'Retire' as const;

/** 人選卡的最小事實（由呼叫端從 MentorCard 取出） */
export interface ReplacementCardFact {
    uid: string;
    sourceGeneralId: string;
    source?: unknown;
    /** 退役時的歲數（退役教官用） */
    retiredAge: number;
    /** 專長（原字串） */
    specialty: string;
}

/** 來源武將在名冊上的事實（呼叫端用 replacementFactOfBlocks 組出） */
export interface ReplacementGeneralFact {
    /** 陣亡 */
    dead: boolean;
    /** 出征、被囚、任務中、占用等，現在不能請來 */
    unavailable: boolean;
}

/** 名冊判定：這些任務／占用的 block 代碼視為不可請來（退役、受傷、精力不足等不擋） */
const UNAVAILABLE_BLOCKS: ReadonlySet<string> = new Set([
    'captive',
    'on-sortie',
    'traveling',
    'on-mission',
    'offline-dispatch',
    'occupied',
    'mentor',
    'working',
    'nurturing',
    'nursing',
]);

/** 由名冊 block 代碼（MissionGeneralFacts.block）組出人選事實 */
export function replacementFactOfBlocks(blocks: readonly string[]): ReplacementGeneralFact {
    return {
        dead: blocks.includes('dead'),
        unavailable: blocks.some((b) => UNAVAILABLE_BLOCKS.has(b)),
    };
}

export interface ReplacementCandidateSourceInput {
    readonly cards: readonly ReplacementCardFact[];
    /** 目前學府先生名單（gimmickStatePayload.mentors）；非陣列視為沒有人已任教 */
    readonly seats: unknown;
    /** 借調中（已被別處使用）的教官卡 uid */
    readonly lockedUids: readonly string[];
    /** 來源武將的名冊事實；查無回 undefined（不在名冊） */
    readonly generalFactOf: (id: string) => ReplacementGeneralFact | undefined;
}

/** 先生座位上可對應到教官卡的鍵 */
function taughtKeysOf(seats: unknown): Set<string> {
    const keys = new Set<string>();
    if (!Array.isArray(seats)) return keys;
    for (const seat of seats) {
        if (!seat || typeof seat !== 'object') continue;
        const s = seat as { generalId?: unknown; uid?: unknown; cardId?: unknown };
        for (const v of [s.generalId, s.uid, s.cardId]) {
            if (typeof v === 'string' && v !== '') keys.add(v);
        }
    }
    return keys;
}

/** 組出人選清單（未排序、未去重；交給 pickAcademyReplacementTeachers） */
export function buildAcademyReplacementCandidates(input: ReplacementCandidateSourceInput): ReplacementCandidateInput[] {
    const taught = taughtKeysOf(input.seats);
    const locked = new Set(input.lockedUids);
    const out: ReplacementCandidateInput[] = [];

    for (const card of input.cards) {
        if (locked.has(card.uid)) continue;
        if (taught.has(card.uid) || taught.has(card.sourceGeneralId)) continue;

        const fact = input.generalFactOf(card.sourceGeneralId);
        if (fact && (fact.dead || fact.unavailable)) continue;

        if (card.source === REPLACEMENT_SOURCE_GACHA) {
            out.push({ id: card.uid, kind: 'gacha_card', isTeachingNow: false });
        } else if (card.source === REPLACEMENT_SOURCE_RETIRE) {
            // 退役教官必須在名冊內才列入（查無＝不在名冊）
            if (!fact) continue;
            out.push({ id: card.uid, kind: 'retired_general', isTeachingNow: false, age: card.retiredAge, specialty: card.specialty });
        }
    }
    return out;
}

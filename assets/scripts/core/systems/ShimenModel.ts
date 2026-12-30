// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6.1 開蒙禮拜師門、§7 師門門風與數值（PROG-2-10370）
/**
 * ShimenModel — 師門資料模型、門風自動命名與開蒙禮拜師門（純邏輯，不依賴 cc）
 *
 * 11/29 裁決：
 * - 姓氏回歸自家：親生子出生從父姓（玩家可改選母姓），孤兒入家跟家主姓，一輩子不因拜師改姓。
 * - 開蒙禮二選一：正式拜入哪位傳承師門下。
 * - 「世家」統稱改「師門」，依 §7 門風自動命名；名牌顯示「趙小機（張氏武藝會）」。
 * - §7 數值全不動：2,000 / 8,000 / 30,000 門檻、拜入女傳承師門下積分 ×1.2。
 */

export type ShimenStyle = 'martial' | 'classic' | 'strategy' | 'inclusive';

export const SHIMEN_TIER_THRESHOLDS = [2000, 8000, 30000] as const;
export const FEMALE_MENTOR_SCORE_MULTIPLIER = 1.2;

export interface ShimenInfo {
    id: string;
    name: string;
    style: ShimenStyle;
    founderSurname: string;
    founderMentorId: string;
    score: number;
}

export interface ShimenMentorCandidate {
    mentorId: string;
    surname: string;
    isFemale: boolean;
    shimenId: string;
    shimenName: string;
    style: ShimenStyle;
}

export interface ShimenChildState {
    id: string;
    surname: string;
    givenName: string;
    mentorId: string | null;
    shimenId: string | null;
    shimenName: string | null;
}

const SHIMEN_NAME_TEMPLATES: Readonly<Record<ShimenStyle, readonly [string, string]>> = {
    martial: ['{s}氏武藝會', '{s}門演武堂'],
    classic: ['{s}氏才藝會', '{s}門巧藝社'],
    strategy: ['{s}氏奇門會', '{s}門雅集'],
    inclusive: ['{s}氏同門會', '{s}門義氣會'],
};

/** 依傳承師姓氏與 §7 門風自動生成師門名稱。 */
export function generateShimenName(
    founderSurname: string,
    style: ShimenStyle,
    variant: 0 | 1 = 0,
): string {
    const cleanSurname = founderSurname.trim() || '無名';
    const template = SHIMEN_NAME_TEMPLATES[style][variant];
    return template.replace('{s}', cleanSurname);
}

/** 產生名牌顯示字串，例如「趙小機（張氏武藝會）」。 */
export function formatShimenNameplate(fullName: string, shimenName: string | null | undefined): string {
    if (!shimenName) return fullName;
    return `${fullName}（${shimenName}）`;
}

/** 開蒙禮正式拜入傳承師門下（不改姓氏）。 */
export function enrollChildInShimen(
    child: Readonly<ShimenChildState>,
    mentor: Readonly<ShimenMentorCandidate>,
): ShimenChildState {
    return {
        ...child,
        // 姓氏回歸自家，一輩子不因拜師改姓
        surname: child.surname,
        mentorId: mentor.mentorId,
        shimenId: mentor.shimenId,
        shimenName: mentor.shimenName,
    };
}

/** 計算拜師後的師門積分（拜入女傳承師門下 ×1.2）。 */
export function calcShimenScoreGain(baseScore: number, isFemaleMentor: boolean): number {
    if (!Number.isFinite(baseScore) || baseScore <= 0) return 0;
    return isFemaleMentor
        ? Math.round(baseScore * FEMALE_MENTOR_SCORE_MULTIPLIER)
        : Math.round(baseScore);
}

/**
 * 師門成立門檻（provisional）：成員數 ≥ house.minMembers 且至少 1 位家籍孩子。
 * 數值沿用規格書 §7 的 house.minMembers（3），尚未確認是否移入設定檔，先在此定義。
 */
export const HOUSE_MIN_MEMBERS_PROVISIONAL = 3;

export interface ShimenMemberRef {
    id: string;
    /** 是否為家籍孩子（親生或入家孤兒，姓氏屬本家） */
    isHouseChild: boolean;
}

export interface ShimenEstablishmentStatus {
    established: boolean;
    /** 依 id 去重後的成員數 */
    memberCount: number;
    /** 成立所需成員數（provisional 門檻） */
    requiredMembers: number;
    /** 還差幾人才達成員門檻（已達標為 0）；進度文字如「張氏武藝會（還差 1 人）」由呼叫端組裝 */
    remainingMembers: number;
    /** 是否至少有 1 位家籍孩子；false 時即使人數達標也不成立 */
    hasHouseChild: boolean;
}

/**
 * 判定師門是否成立並回傳進度資料（不組 UI 字串）。
 * 成員依 id 去重（同一人不重複計數）；成立條件：成員數 ≥ HOUSE_MIN_MEMBERS_PROVISIONAL 且至少 1 位家籍孩子。
 */
export function evaluateShimenEstablishment(
    members: readonly ShimenMemberRef[],
): ShimenEstablishmentStatus {
    const seen = new Set<string>();
    const unique = members.filter(m => {
        if (seen.has(m.id)) return false;
        seen.add(m.id);
        return true;
    });
    const memberCount = unique.length;
    const hasHouseChild = unique.some(m => m.isHouseChild);
    const remainingMembers = Math.max(0, HOUSE_MIN_MEMBERS_PROVISIONAL - memberCount);
    return {
        established: remainingMembers === 0 && hasHouseChild,
        memberCount,
        requiredMembers: HOUSE_MIN_MEMBERS_PROVISIONAL,
        remainingMembers,
        hasHouseChild,
    };
}

/**
 * 拜師門選項：兩位傳承師同屬一師門時只保留一個選項（依輸入順序保留第一位作代表）。
 * 呼叫端傳入的傳承師候選（最多兩位）；回傳值為不重複師門的選項列表。
 */
export function dedupeShimenMentorOptions(
    mentors: readonly ShimenMentorCandidate[],
): ShimenMentorCandidate[] {
    const seen = new Set<string>();
    return mentors.filter(m => {
        if (seen.has(m.shimenId)) return false;
        seen.add(m.shimenId);
        return true;
    });
}

/** 名冊組裝用武將欄位（呼叫端由武將資料組好；純資料，本模組不讀存檔）。 */
export interface ShimenRosterGeneral {
    id: string;
    name: string;
    surname: string;
    isFemale: boolean;
    /** 是否為家籍（親生或入家孤兒，姓氏屬本家） */
    isHouseChild: boolean;
    /** 作為傳承師時所屬的師門 id；無師門為 null */
    mentorShimenId: string | null;
}

/** 師門定義；名稱由 generateShimenName 依門風與變體自動生成。 */
export interface ShimenDefinition {
    id: string;
    style: ShimenStyle;
    founderSurname: string;
    nameVariant: 0 | 1;
}

/** 開蒙紀錄中與名冊相關的欄位；chosenShimenId 為 null 表示再育體，不入師門。 */
export interface ShimenRosterKaimengRecord {
    childId: string;
    chosenShimenId: string | null;
}

export interface ShimenRosterInput {
    generals: readonly ShimenRosterGeneral[];
    shimenDefs: readonly ShimenDefinition[];
    /** childId → 開蒙紀錄（與 LineageSaveSlice.kaimeng 同形，以結構型別接受） */
    kaimengRecords: Readonly<Record<string, ShimenRosterKaimengRecord>>;
    /** 本次開蒙可選的傳承師 id（通常兩位） */
    candidateMentorIds: readonly string[];
}

export interface ShimenRosterMember {
    id: string;
    name: string;
    surname: string;
    isHouseChild: boolean;
}

export interface ShimenRosterEntry {
    shimenId: string;
    shimenName: string;
    style: ShimenStyle;
    founderSurname: string;
    members: ShimenRosterMember[];
    status: ShimenEstablishmentStatus;
}

export interface ShimenRosterResult {
    /** 依 shimenDefs 輸入順序，每個師門一筆（即使尚無成員） */
    roster: ShimenRosterEntry[];
    /** 去重後的師父候選（同一師門只留第一位） */
    mentorOptions: ShimenMentorCandidate[];
    /** 候選中找不到武將、或未屬任何已定義師門的 id */
    skippedMentorIds: string[];
    /** 開蒙紀錄中找不到武將、或師門未定義的孩子 id */
    skippedChildIds: string[];
}

/**
 * 組裝師門成員名冊與師父候選（純函式：不取亂數、不讀存檔、不依賴 cc，不修改輸入）。
 * 成員 = 開蒙紀錄中正式拜入該師門的孩子；再育體（chosenShimenId 為 null）不入師門。
 * 成立狀態交由 evaluateShimenEstablishment 判定，師父候選交由 dedupeShimenMentorOptions 去重。
 */
export function buildShimenRoster(input: Readonly<ShimenRosterInput>): ShimenRosterResult {
    const generalById = new Map<string, ShimenRosterGeneral>();
    for (const g of input.generals) {
        if (!generalById.has(g.id)) generalById.set(g.id, g);
    }
    const defById = new Map<string, ShimenDefinition>();
    for (const d of input.shimenDefs) {
        if (!defById.has(d.id)) defById.set(d.id, d);
    }

    const membersByShimen = new Map<string, ShimenRosterMember[]>();
    const skippedChildIds: string[] = [];
    for (const key of Object.keys(input.kaimengRecords)) {
        const rec = input.kaimengRecords[key];
        if (rec.chosenShimenId === null) continue;
        const child = generalById.get(rec.childId);
        if (!child || !defById.has(rec.chosenShimenId)) {
            skippedChildIds.push(rec.childId);
            continue;
        }
        const list = membersByShimen.get(rec.chosenShimenId) ?? [];
        list.push({ id: child.id, name: child.name, surname: child.surname, isHouseChild: child.isHouseChild });
        membersByShimen.set(rec.chosenShimenId, list);
    }

    const roster: ShimenRosterEntry[] = input.shimenDefs.map(def => {
        const members = membersByShimen.get(def.id) ?? [];
        return {
            shimenId: def.id,
            shimenName: generateShimenName(def.founderSurname, def.style, def.nameVariant),
            style: def.style,
            founderSurname: def.founderSurname,
            members,
            status: evaluateShimenEstablishment(members.map(m => ({ id: m.id, isHouseChild: m.isHouseChild }))),
        };
    });

    const skippedMentorIds: string[] = [];
    const candidates: ShimenMentorCandidate[] = [];
    for (const mentorId of input.candidateMentorIds) {
        const g = generalById.get(mentorId);
        const def = g && g.mentorShimenId !== null ? defById.get(g.mentorShimenId) : undefined;
        if (!g || !def) {
            skippedMentorIds.push(mentorId);
            continue;
        }
        candidates.push({
            mentorId: g.id,
            surname: g.surname,
            isFemale: g.isFemale,
            shimenId: def.id,
            shimenName: generateShimenName(def.founderSurname, def.style, def.nameVariant),
            style: def.style,
        });
    }

    return {
        roster,
        mentorOptions: dedupeShimenMentorOptions(candidates),
        skippedMentorIds,
        skippedChildIds,
    };
}

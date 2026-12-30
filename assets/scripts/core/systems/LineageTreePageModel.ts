// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §12、§12.1、§12.2 傳承頁（PROG-2-10460）
/**
 * LineageTreePageModel — 武將介紹頁「傳承」頁的資料層 ViewModel（純邏輯，不依賴 cc，不碰 UI 節點）
 *
 * 傳承頁固定 7 格：本人、兩位傳承師、兩位傳承師各自的兩位前輩。
 * 取代舊的 14 人祖先血統圖。輸出只含 i18n key 與參數，不寫死顯示字串。
 * 所有欄位皆可缺省（舊存檔沒有傳承資料時整頁仍可渲染），缺值一律給保守預設，不拋錯。
 * 版面只給錨點比例（xFrac／yFrac，0～1），不寫死橫式座標。
 */

import { resolveTeacherTitle, type TeacherTitleId } from './LineageTitles';
import type { LineageKaimengRecord } from '../shared-base/SharedBaseTypes';

/** 顯示文字：i18n key 加上參數。 */
export interface LineageTreeText {
    key: string;
    params?: Readonly<Record<string, string | number>>;
}

export type LineageTreeGender = 'male' | 'female';

/** 一位人物（本人、傳承師或前輩）的傳承相關欄位；除 id 與 name 外皆可缺省。 */
export interface LineageTreePersonInput {
    id: string;
    name: string;
    gender?: LineageTreeGender | string | null;
    /** 累計被傳承次數，決定名師稱號；缺值視為 0。 */
    taughtCount?: number | null;
    /** 家學奧義名稱；無為 null 或缺欄位。 */
    familyArtName?: string | null;
    /** 是否為名將夫妻傳承（夫妻傳承加成）。 */
    isSpousePair?: boolean | null;
}

export interface LineageTreeMentorInput extends LineageTreePersonInput {
    /** 這位傳承師自己的兩位前輩；缺值或 null 的格子顯示「前輩未知」。 */
    predecessors?: readonly [LineageTreePersonInput | null | undefined, LineageTreePersonInput | null | undefined] | null;
}

export interface LineageTreePageInput {
    self: LineageTreePersonInput;
    /** 兩位傳承師；缺欄位或為 null 的那一格顯示「尚未拜師」。 */
    mentors?: readonly [LineageTreeMentorInput | null | undefined, LineageTreeMentorInput | null | undefined] | null;
}

export type LineageTreeCellRole = 'self' | 'mentor' | 'predecessor';

export interface LineageTreeCell {
    /** 格序 0～6：0 本人、1～2 傳承師、3～4 傳承師一的前輩、5～6 傳承師二的前輩。 */
    slot: number;
    role: LineageTreeCellRole;
    /** 空格（尚未拜師或前輩未知）為 true；此時 id、name 為 null。 */
    empty: boolean;
    id: string | null;
    name: string | null;
    gender: LineageTreeGender;
    /** 名師稱號 key（師父／名師／宗師）；無稱號為 null。 */
    title: LineageTreeText | null;
    /** 格內摘要：家學奧義或夫妻傳承；空格時為說明字。 */
    summary: LineageTreeText;
    /** 所屬傳承師格序（前輩格用，指向 1 或 2）；其他格為 null。 */
    mentorSlot: 1 | 2 | null;
    /** 版面錨點比例（0～1），由 UI 依可用寬高換算。 */
    xFrac: number;
    yFrac: number;
}

export interface LineageTreePageViewModel {
    title: LineageTreeText;
    /** 固定 7 格，順序同 LineageTreeCell.slot。 */
    cells: readonly LineageTreeCell[];
    /** 未拜師時給的說明字（手選功能未接前）；兩位傳承師皆已定時為 null。 */
    pickHint: LineageTreeText | null;
    /** 兩位傳承師都還沒有時的空狀態說明（何時會有內容）；有任一位就是 null */
    unlockHint: LineageTreeText | null;
}

/**
 * 版面錨點：row 0 最上（前輩）、1 中（傳承師）、2 最下（本人）。
 * 前輩四格等距排在 0.125／0.375／0.625／0.875，相鄰中心距 0.25 × 寬；傳承師置於各自兩位前輩的正中央。
 * 格寬上限為 0.18 × 寬、且左側留 0.2 × 寬給功能鈕欄（見 LineageTreeCellLayout），故同排相鄰格不會重疊。
 */
const SLOT_ANCHORS: ReadonlyArray<{ role: LineageTreeCellRole; mentorSlot: 1 | 2 | null; xFrac: number; yFrac: number }> = [
    { role: 'self', mentorSlot: null, xFrac: 0.5, yFrac: 0.8 },
    { role: 'mentor', mentorSlot: null, xFrac: 0.25, yFrac: 0.5 },
    { role: 'mentor', mentorSlot: null, xFrac: 0.75, yFrac: 0.5 },
    { role: 'predecessor', mentorSlot: 1, xFrac: 0.125, yFrac: 0.2 },
    { role: 'predecessor', mentorSlot: 1, xFrac: 0.375, yFrac: 0.2 },
    { role: 'predecessor', mentorSlot: 2, xFrac: 0.625, yFrac: 0.2 },
    { role: 'predecessor', mentorSlot: 2, xFrac: 0.875, yFrac: 0.2 },
];

const TITLE_KEYS: Readonly<Record<Exclude<TeacherTitleId, 'none'>, string>> = {
    shifu: 'lineage.tree.title.shifu',
    famous: 'lineage.tree.title.famous',
    grandmaster: 'lineage.tree.title.grandmaster',
};

function normalizeGender(value: unknown): LineageTreeGender {
    return value === 'female' || value === '女' ? 'female' : 'male';
}

function normalizeCount(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function nameOf(value: string | null | undefined): string {
    return typeof value === 'string' ? value : '';
}

function titleOf(taughtCount: unknown): LineageTreeText | null {
    const id = resolveTeacherTitle(normalizeCount(taughtCount));
    return id === 'none' ? null : { key: TITLE_KEYS[id] };
}

/** 格內摘要：家學奧義優先，其次夫妻傳承，皆無則顯示「家學：無」。 */
function summaryOf(person: LineageTreePersonInput): LineageTreeText {
    if (typeof person.familyArtName === 'string' && person.familyArtName.length > 0) {
        return { key: 'lineage.familyArt.name', params: { name: person.familyArtName } };
    }
    if (person.isSpousePair === true) return { key: 'lineage.tree.spousePair' };
    return { key: 'lineage.familyArt.none' };
}

function filledCell(index: number, person: LineageTreePersonInput): LineageTreeCell {
    const anchor = SLOT_ANCHORS[index];
    return {
        slot: index,
        role: anchor.role,
        empty: false,
        id: person.id,
        name: nameOf(person.name),
        gender: normalizeGender(person.gender),
        title: anchor.role === 'self' ? null : titleOf(person.taughtCount),
        summary: summaryOf(person),
        mentorSlot: anchor.mentorSlot,
        xFrac: anchor.xFrac,
        yFrac: anchor.yFrac,
    };
}

function emptyCell(index: number, reason: 'notApprenticed' | 'predecessorUnknown'): LineageTreeCell {
    const anchor = SLOT_ANCHORS[index];
    return {
        slot: index,
        role: anchor.role,
        empty: true,
        id: null,
        name: null,
        gender: 'male',
        title: null,
        summary: { key: reason === 'notApprenticed' ? 'lineage.tree.empty' : 'lineage.tree.predecessorUnknown' },
        mentorSlot: anchor.mentorSlot,
        xFrac: anchor.xFrac,
        yFrac: anchor.yFrac,
    };
}

/** 一男一女配對的兩個 id（開蒙紀錄 mentorAId／mentorBId）。 */
export interface LineageMentorPair {
    mentorAId: string;
    mentorBId: string;
}

/**
 * 由開蒙紀錄讀出傳承師配對（PROG-2-10687）。
 * 寫入點是 KaimengRiteService.performKaimeng；舊紀錄缺欄位、非字串、或兩位相同都視為未配對（回 null），不拋錯。
 */
export function readLineageMentorPair(record: Partial<LineageKaimengRecord> | null | undefined): LineageMentorPair | null {
    if (!record || typeof record !== 'object') return null;
    const a = record.mentorAId;
    const b = record.mentorBId;
    if (typeof a !== 'string' || a.length === 0 || typeof b !== 'string' || b.length === 0 || a === b) return null;
    return { mentorAId: a, mentorBId: b };
}

export interface LineageTreeSourceOptions {
    /** 本人的開蒙紀錄（lineage 分區 kaimeng[本人 id]）；缺或無配對則傳承師格維持空格。 */
    kaimengRecord?: Partial<LineageKaimengRecord> | null;
    /** 依 id 查傳承師的傳承資料；查不到的那一位維持空格。 */
    lookupPerson?: (id: string) => LineageTreePersonInput | null | undefined;
}

/**
 * 由武將資料與存檔配對組出傳承頁輸入。
 * 無 options 時只有本人一格（舊呼叫端行為不變）；有配對且查得到人，依 mentorA、mentorB 順序填入傳承師格。
 * 前輩（祖代）未持久化，傳承師格的前輩一律維持「前輩未知」。
 */
export function lineageTreeInputFromGeneral(
    general: { id: string; name: string; gender?: string | null },
    options?: LineageTreeSourceOptions,
): LineageTreePageInput {
    const self: LineageTreePersonInput = { id: general.id, name: general.name, gender: general.gender ?? null };
    const pair = readLineageMentorPair(options?.kaimengRecord);
    if (!pair || !options?.lookupPerson) return { self };
    const lookup = options.lookupPerson;
    const mentorA = lookup(pair.mentorAId);
    const mentorB = lookup(pair.mentorBId);
    if (!mentorA && !mentorB) return { self };
    return {
        self,
        mentors: [
            mentorA ? { ...mentorA } : null,
            mentorB ? { ...mentorB } : null,
        ],
    };
}

/** 由輸入組出傳承頁 7 格；輸入為 null 或缺欄位時仍回傳完整 7 格（空格）。 */
export function buildLineageTreePageViewModel(input: Readonly<LineageTreePageInput> | null | undefined): LineageTreePageViewModel {
    const self = input?.self;
    const mentors = input?.mentors ?? [null, null];
    const cells: LineageTreeCell[] = [];

    cells.push(self && typeof self.id === 'string' ? filledCell(0, self) : emptyCell(0, 'notApprenticed'));

    const mentorSlots: Array<LineageTreeMentorInput | null> = [mentors[0] ?? null, mentors[1] ?? null];
    mentorSlots.forEach((mentor, i) => {
        const index = i + 1;
        cells.push(mentor && typeof mentor.id === 'string' ? filledCell(index, mentor) : emptyCell(index, 'notApprenticed'));
    });

    mentorSlots.forEach((mentor, i) => {
        const pair = mentor?.predecessors ?? [null, null];
        for (let j = 0; j < 2; j++) {
            const index = 3 + i * 2 + j;
            const predecessor = pair[j];
            cells.push(predecessor && typeof predecessor.id === 'string' ? filledCell(index, predecessor) : emptyCell(index, 'predecessorUnknown'));
        }
    });

    const bothMentorsSet = mentorSlots.every((mentor) => mentor !== null && typeof mentor.id === 'string');
    return {
        title: { key: 'lineage.tree.page.title' },
        cells,
        pickHint: bothMentorsSet ? null : { key: 'lineage.tree.pickHint' },
        unlockHint: cells[1].empty && cells[2].empty ? { key: 'lineage.tree.unlockHint' } : null,
    };
}

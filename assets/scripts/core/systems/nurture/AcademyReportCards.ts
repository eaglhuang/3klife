// @spec-source → 學府畢業評級模型與三份成績單定型規格書 (doc_spec_1150)；培育系統.md (doc_spec_0026) §F-4、§N-2；G16 接線設計（academy-g16-design.md）
/**
 * AcademyReportCards — 學府結業成績單的保留、重修、定型，以及歷屆名冊列（純邏輯，不依賴 cc）
 *
 * 規則（與培育路徑 NurtureService 相同，但每位子嗣獨立一本簿，存在學府自己的存檔）：
 *   - 結業後可保留成績單，單一子嗣最多 3 份，超過丟最舊的（沿用 ReportCardBook）。
 *   - 重修需要至少一份保留中的成績單；定型後不得重修。補腦湯 ×1 由上層扣除（RETAKE_ITEM_COST）。
 *   - 定型只能選一份，寫回武將主檔由上層做；其餘成績單與本簿一併銷毀，之後不得再保留。
 *   - 舊存檔沒有這個欄位時視為空簿，不補算、不報錯（readAcademyReportBooks）。
 *
 * 評級與評價分共用同一把尺（RatingScore，見 ACADEMY_GRADE_SCORE_MIN），不另加戰法或目標加成。
 *
 * Unity 對照：每位子嗣一個小抽屜，抽屜裡最多三張成績單；定型時把其餘三張碎掉、抽屜上鎖。
 */
import { graduationTags } from '../NurtureSystem';
import type { NurtureRecordDraft } from '../NurtureRecordRow';
import { commitReportCard, emptyReportCardBook, keepReportCard, REPORT_CARD_SLOTS, type ReportCardBook } from '../ReportCardBook';
import { academyGradeOf, academyRatingScore, midtermMissRatingDeduction, type AcademyGrade } from './AcademyGraduation';
import type { AcademyStats } from './AcademyTypes';

export const ACADEMY_RECORD_SOURCE = 'academy' as const;

export interface AcademyReportCard {
    childId: string;
    academyId: string;
    grade: AcademyGrade;
    /** RatingScore（0～500）：五維各 floor(stat/2)、上限 100；已扣期中未達標分 */
    ratingScore: number;
    /** 期中未達標扣掉的評級分（12/09 裁定）；未達標為 0，舊成績單缺值視同 0 */
    midtermPenalty?: number;
    statTotal: number;
    stats: AcademyStats;
    tags: string[];
    startSeason: number;
    endSeason: number;
}

export interface AcademyReportCardInput {
    childId: string;
    academyId: string;
    stats: AcademyStats;
    /** 職能路線（Warrior／Scholar），用於畢業標籤；沒有則不加路線標籤 */
    careerClass?: string;
    /** 期中是否未達標（快照 midtermMissed）；缺值視為達標、不扣分 */
    midtermMissed?: boolean;
    startSeason: number;
    endSeason: number;
}

/** 每位子嗣一本成績單簿；沒有紀錄的子嗣視為空簿 */
export type AcademyReportBooks = Readonly<Record<string, ReportCardBook<AcademyReportCard>>>;

export type AcademyRetakeCheck =
    | { ok: true }
    | { ok: false; reason: 'committed' | 'no-card' };

const GRADES: readonly string[] = ['S', 'A', 'B', 'C'];

/** 由學府五維算出成績單內容（評級、評價分、標籤）；不修改輸入 */
export function buildAcademyReportCard(input: AcademyReportCardInput): AcademyReportCard {
    const stats: AcademyStats = { str: input.stats.str, lea: input.stats.lea, int: input.stats.int, pol: input.stats.pol, cha: input.stats.cha };
    const penalty = midtermMissRatingDeduction(input.midtermMissed);
    return {
        childId: input.childId,
        academyId: input.academyId,
        grade: academyGradeOf(stats, penalty),
        ratingScore: academyRatingScore(stats, penalty),
        midtermPenalty: penalty,
        statTotal: stats.str + stats.lea + stats.int + stats.pol + stats.cha,
        stats,
        tags: graduationTags(stats, input.careerClass),
        startSeason: input.startSeason,
        endSeason: input.endSeason,
    };
}

export function academyReportBookOf(books: AcademyReportBooks, childId: string): ReportCardBook<AcademyReportCard> {
    return books[childId] ?? emptyReportCardBook<AcademyReportCard>();
}

/** 保留一份成績單到該子嗣的簿子；已定型則拋錯（ReportCardBook 規則），不改傳入的 books */
export function keepAcademyReportCard(books: AcademyReportBooks, card: AcademyReportCard): AcademyReportBooks {
    const book = academyReportBookOf(books, card.childId);
    return { ...books, [card.childId]: keepReportCard(book, card) };
}

/** 能不能重修：要有保留中的成績單，且尚未定型。不扣道具（由上層處理） */
export function checkAcademyRetake(books: AcademyReportBooks, childId: string): AcademyRetakeCheck {
    const book = academyReportBookOf(books, childId);
    if (book.committed) return { ok: false, reason: 'committed' };
    if (book.cards.length === 0) return { ok: false, reason: 'no-card' };
    return { ok: true };
}

/** 定型：選定一份保留中的成績單，該子嗣的簿子鎖定、其餘成績單銷毀。索引不合法或已定型則拋錯 */
export function commitAcademyReportCard(
    books: AcademyReportBooks,
    childId: string,
    index: number,
): { card: AcademyReportCard; books: AcademyReportBooks } {
    const { card, book } = commitReportCard(academyReportBookOf(books, childId), index);
    return { card, books: { ...books, [childId]: book } };
}

/**
 * 讀取存檔裡的成績單簿。舊存檔缺欄位、型別錯誤或單筆壞掉時，退回空簿或略過該筆，不拋錯。
 * 定型的簿子不保留任何成績單。
 */
export function readAcademyReportBooks(raw: unknown): AcademyReportBooks {
    if (!isPlainObject(raw)) return {};
    const out: Record<string, ReportCardBook<AcademyReportCard>> = {};
    for (const [childId, value] of Object.entries(raw)) {
        if (!isPlainObject(value)) continue;
        const committed = value.committed === true;
        const cards = committed || !Array.isArray(value.cards)
            ? []
            : value.cards.filter(isAcademyReportCard).slice(-REPORT_CARD_SLOTS);
        out[childId] = { cards, committed };
    }
    return out;
}

/** 歷屆名冊列（沿用培育的紀錄格式，source 標 academy）。沒有的資料用 null，不假裝有值 */
export function buildAcademyRecordRow(card: AcademyReportCard): NurtureRecordDraft {
    return {
        session_id: `academy:${card.childId}:${card.startSeason}`,
        child_uid: card.childId,
        start_season: card.startSeason,
        end_season: card.endSeason,
        mentor_id: null,
        revelation_level: null,
        phase_block_history_json: '[]',
        mentoring_mode_log_json: '[]',
        reveal_log_json: '[]',
        final_stats_json: JSON.stringify(card.stats),
        graduation_tags_json: JSON.stringify([...card.tags]),
        rating: card.grade,
        tp_total: null,
        source: ACADEMY_RECORD_SOURCE,
    };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAcademyReportCard(value: unknown): value is AcademyReportCard {
    if (!isPlainObject(value)) return false;
    return typeof value.childId === 'string'
        && typeof value.academyId === 'string'
        && typeof value.grade === 'string' && GRADES.includes(value.grade)
        && typeof value.ratingScore === 'number'
        && typeof value.statTotal === 'number'
        && isPlainObject(value.stats)
        && Array.isArray(value.tags)
        && typeof value.startSeason === 'number'
        && typeof value.endSeason === 'number';
}

/**
 * MentorReactionLines.ts — 教官即時反應台詞（靈感閃光、賭一把）的純函式抽台詞。
 *
 * 只管「給定情境、語系、亂數，回傳一句台詞」，不碰畫面、不碰存檔。
 * 台詞資料在 assets/resources/data/instructor-reaction-lines.json。
 */
import reactionData from '../../../resources/data/instructor-reaction-lines.json';

export type InstructorReactionKind = 'inspiration' | 'gambleBigSuccess' | 'gambleFail';
export type InstructorReactionLocale = 'zh-TW' | 'zh-CN' | 'en' | 'ja';

export const INSTRUCTOR_REACTION_KINDS: readonly InstructorReactionKind[] = [
    'inspiration',
    'gambleBigSuccess',
    'gambleFail',
];

export const INSTRUCTOR_REACTION_LOCALES: readonly InstructorReactionLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja'];

/** 查不到語系時的退路（基礎語系）。 */
export const INSTRUCTOR_REACTION_FALLBACK_LOCALE: InstructorReactionLocale = 'zh-TW';

type ReactionTable = Record<InstructorReactionLocale, Record<InstructorReactionKind, readonly string[]>>;

const TABLE = (reactionData as { lines: ReactionTable }).lines;

/** 取得某語系某情境的全部台詞（回傳副本，避免外部改到資料）。 */
export function listInstructorReactionLines(
    kind: InstructorReactionKind,
    locale: InstructorReactionLocale = INSTRUCTOR_REACTION_FALLBACK_LOCALE,
): string[] {
    const bucket = TABLE[locale]?.[kind] ?? TABLE[INSTRUCTOR_REACTION_FALLBACK_LOCALE][kind];
    return [...bucket];
}

/**
 * 依亂數抽一句台詞。roll 應在 [0, 1)；超出範圍會被夾回合法索引。
 * 同樣的 roll 永遠得到同一句，方便測試與重播。
 */
export function pickInstructorReactionLine(
    kind: InstructorReactionKind,
    locale: InstructorReactionLocale,
    roll: number,
): string {
    const lines = listInstructorReactionLines(kind, locale);
    const safeRoll = Number.isFinite(roll) ? Math.min(Math.max(roll, 0), 0.999999999) : 0;
    const index = Math.floor(safeRoll * lines.length);
    return lines[index];
}

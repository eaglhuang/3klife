// @spec-source → 學府仲秋・桂月風華祭（12/20 使用者定案；課程對應與數值為 provisional 提案）
/**
 * AcademyAutumnFestival — 仲秋・桂月風華祭 4 回合純邏輯（不依賴 cc）。
 *
 * - 第 28～31 回合（含首尾）為風華祭，期間全堂學堂等級強制視為 Lv.5。
 * - 女學子修琴棋書畫樂舞；男學子修劍舞、槍舞、演武、策論。
 * - 同倍率的課程被同時選到時觸發多重彩圈（只記錄倍率與課程，不含 UI）。
 * - 客串名師（雲遊之 18+ 人物）為 guestMultPct 加成（百分比整數，120 = ×1.2）。
 *
 * 課程對應主修屬性、倍率與客串倍率皆為提案，數值全部在
 * assets/resources/data/academy-autumn-festival.json（provisional，待 PM 裁定）。
 * 尚未接入 AcademyTrainingEngine、AcademyFlowController 或畫面。
 */
import autumnFestivalJson from '../../../../resources/data/academy-autumn-festival.json';
import type { AcademyStatKey } from './AcademyTypes';

/** 風華祭學子性別分類（對應 JSON genders 的 key）。 */
export type AcademyAutumnFestivalGender = 'F' | 'M';

export const ACADEMY_AUTUMN_FESTIVAL_GENDERS: readonly AcademyAutumnFestivalGender[] = ['F', 'M'];

export interface AcademyAutumnFestivalCourse {
    readonly id: string;
    readonly label: string;
    /** 課程對應主修屬性（提案，provisional） */
    readonly stat: AcademyStatKey;
    /** 課程倍率（百分比整數，150 = ×1.5；提案，provisional） */
    readonly multPct: number;
}

export interface AcademyAutumnFestivalRules {
    readonly schemaVersion: number;
    readonly provisional: boolean;
    /** 風華祭起始回合（含） */
    readonly startTurn: number;
    /** 風華祭結束回合（含） */
    readonly endTurn: number;
    /** 回合數（應等於 endTurn - startTurn + 1） */
    readonly turns: number;
    /** 風華祭期間學堂等級強制視為的等級 */
    readonly forcedLevel: number;
    /** 客串名師加成（百分比整數，120 = ×1.2；提案，provisional） */
    readonly guestMultPct: number;
    readonly genders: Readonly<Record<AcademyAutumnFestivalGender, {
        readonly label: string;
        readonly courses: readonly AcademyAutumnFestivalCourse[];
    }>>;
}

/** 多重彩圈判定結果：同一倍率下被選到的課程 id 清單。 */
export interface AcademyAutumnFestivalCircleGroup {
    readonly multPct: number;
    readonly courseIds: readonly string[];
    /** 同倍率課程數 ≥ 2 時為 true（多重彩圈） */
    readonly multiCircle: boolean;
}

const RULES = autumnFestivalJson as unknown as AcademyAutumnFestivalRules;

const DEFAULT_START_TURN = 28;
const DEFAULT_END_TURN = 31;
const DEFAULT_FORCED_LEVEL = 5;
const DEFAULT_GUEST_MULT_PCT = 120;

function positiveIntOr(value: unknown, fallback: number): number {
    return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : fallback;
}

/** 風華祭首回合（JSON startTurn；不合法或缺值時為 28）。 */
export function autumnFestivalStartTurn(): number {
    return positiveIntOr(RULES.startTurn, DEFAULT_START_TURN);
}

/** 風華祭末回合（JSON endTurn；不合法或缺值時為 31）。 */
export function autumnFestivalEndTurn(): number {
    return positiveIntOr(RULES.endTurn, DEFAULT_END_TURN);
}

/** 風華祭數值（讀自 academy-autumn-festival.json）。 */
export function autumnFestivalRules(): Readonly<AcademyAutumnFestivalRules> {
    return RULES;
}

export function isAcademyAutumnFestivalGender(value: unknown): value is AcademyAutumnFestivalGender {
    return typeof value === 'string' && (ACADEMY_AUTUMN_FESTIVAL_GENDERS as readonly string[]).includes(value);
}

/** 該回合是否為風華祭（含首尾）。非整數回合一律為 false。 */
export function isAutumnFestivalTurn(turn: number): boolean {
    if (!Number.isInteger(turn)) return false;
    return turn >= autumnFestivalStartTurn() && turn <= autumnFestivalEndTurn();
}

/** 風華祭總回合數（endTurn - startTurn + 1）。 */
export function autumnFestivalTurnCount(): number {
    return autumnFestivalEndTurn() - autumnFestivalStartTurn() + 1;
}

/**
 * 學堂等級判定：風華祭期間強制為 forcedLevel（Lv.5），其他回合維持原等級。
 * 非有限數的原等級在風華祭外原樣回傳。
 */
export function effectiveAcademyLevelForTurn(level: number, turn: number): number {
    if (isAutumnFestivalTurn(turn)) return positiveIntOr(RULES.forcedLevel, DEFAULT_FORCED_LEVEL);
    return level;
}

/** 某性別可選的風華祭課程（順序即畫面順序）。 */
export function autumnFestivalCourses(gender: AcademyAutumnFestivalGender): readonly AcademyAutumnFestivalCourse[] {
    return RULES.genders[gender].courses;
}

/** 依課程 id 找課程；找不到回 null。 */
export function findAutumnFestivalCourse(courseId: string): AcademyAutumnFestivalCourse | null {
    for (const gender of ACADEMY_AUTUMN_FESTIVAL_GENDERS) {
        const hit = RULES.genders[gender].courses.find(c => c.id === courseId);
        if (hit) return hit;
    }
    return null;
}

/** 課程是否屬於該性別的課程表。 */
export function isAutumnFestivalCourseFor(gender: AcademyAutumnFestivalGender, courseId: string): boolean {
    return RULES.genders[gender].courses.some(c => c.id === courseId);
}

/**
 * 依倍率分組：同倍率的課程視為同一彩圈；課程數 ≥ 2 即多重彩圈。
 * 只統計傳入的 courseIds（未知 id 略過），回傳順序依倍率由小到大。
 */
export function autumnFestivalCircleGroups(courseIds: readonly string[]): AcademyAutumnFestivalCircleGroup[] {
    const byMult = new Map<number, string[]>();
    for (const id of courseIds) {
        const course = findAutumnFestivalCourse(id);
        if (!course) continue;
        const list = byMult.get(course.multPct) ?? [];
        if (!list.includes(course.id)) list.push(course.id);
        byMult.set(course.multPct, list);
    }
    return Array.from(byMult.keys())
        .sort((a, b) => a - b)
        .map(multPct => {
            const ids = byMult.get(multPct)!;
            return { multPct, courseIds: ids, multiCircle: ids.length >= 2 };
        });
}

/** 所選課程中是否有任一同倍率群組構成多重彩圈。 */
export function autumnFestivalHasMultiCircle(courseIds: readonly string[]): boolean {
    return autumnFestivalCircleGroups(courseIds).some(g => g.multiCircle);
}

/**
 * 風華祭收益：基礎收益 × 課程倍率；若為客串名師再乘 guestMultPct。
 * 結果無條件捨去；負數或非有限數視為 0；課程 id 不認得時視為 0。
 */
export function applyAutumnFestivalGain(baseGain: number, courseId: string, guest: boolean): number {
    if (!Number.isFinite(baseGain) || baseGain <= 0) return 0;
    const course = findAutumnFestivalCourse(courseId);
    if (!course) return 0;
    const guestPct = guest ? positiveIntOr(RULES.guestMultPct, DEFAULT_GUEST_MULT_PCT) : 100;
    return Math.floor((baseGain * course.multPct * guestPct) / 10000);
}

/** 風華祭敘述文案的回合（第 1–4 回合，即風華祭第 28–31 回合的回合序號）。 */
export type AcademyAutumnFestivalRound = 1 | 2 | 3 | 4;

/** 風華祭單回合結果：大勝 / 普通 / 失利。 */
export type AcademyAutumnFestivalOutcome = 'win' | 'normal' | 'lose';

export const ACADEMY_AUTUMN_FESTIVAL_ROUNDS: readonly AcademyAutumnFestivalRound[] = [1, 2, 3, 4];
export const ACADEMY_AUTUMN_FESTIVAL_OUTCOMES: readonly AcademyAutumnFestivalOutcome[] = ['win', 'normal', 'lose'];

/** 敘述文案 i18n 鍵前綴；完整鍵為 `<前綴>.r<round>.<outcome>`。 */
export const ACADEMY_AUTUMN_FESTIVAL_NARRATION_KEY_PREFIX = 'ui.academy.festival';

/**
 * 風華祭單回合敘述文案的 i18n 鍵。
 * 回傳 `ui.academy.festival.r<round>.<outcome>`；回合不在 1–4 或結果不在三種之內時回傳 null。
 * 只產生鍵名，不做翻譯查表（查表由畫面層透過 i18n 完成）。
 */
export function festivalRoundNarration(
    round: AcademyAutumnFestivalRound,
    outcome: AcademyAutumnFestivalOutcome,
): string | null {
    if (!(ACADEMY_AUTUMN_FESTIVAL_ROUNDS as readonly unknown[]).includes(round)) return null;
    if (!(ACADEMY_AUTUMN_FESTIVAL_OUTCOMES as readonly unknown[]).includes(outcome)) return null;
    return `${ACADEMY_AUTUMN_FESTIVAL_NARRATION_KEY_PREFIX}.r${round}.${outcome}`;
}

/** 每回合評審台詞句數（索引 1–10）。 */
export const ACADEMY_AUTUMN_FESTIVAL_JUDGE_LINES_PER_ROUND = 10;

/** 評審台詞 i18n 鍵前綴；完整鍵為 `<前綴>.r<round>.<n>`。 */
export const ACADEMY_AUTUMN_FESTIVAL_JUDGE_KEY_PREFIX = 'ui.academy.festival.judge';

/**
 * 風華祭評審台詞的 i18n 鍵。
 * 回傳 `ui.academy.festival.judge.r<round>.<index>`（index 為 1–10）；
 * 回合不在 1–4、index 非整數或超出 1–10 時回傳 null。只產生鍵名，不做翻譯查表。
 */
export function festivalJudgeLine(round: AcademyAutumnFestivalRound, index: number): string | null {
    if (!(ACADEMY_AUTUMN_FESTIVAL_ROUNDS as readonly unknown[]).includes(round)) return null;
    if (!Number.isInteger(index)) return null;
    if (index < 1 || index > ACADEMY_AUTUMN_FESTIVAL_JUDGE_LINES_PER_ROUND) return null;
    return `${ACADEMY_AUTUMN_FESTIVAL_JUDGE_KEY_PREFIX}.r${round}.${index}`;
}

/** 32 位整數雜湊（確定性；同輸入同輸出）。 */
function festivalSeedHash(value: number): number {
    let h = value >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
}

/**
 * 依種子決定性挑選某回合的一句評審台詞（同種子同結果，不用 Math.random）。
 * 種子非有限數或回合不合法時回傳 null。
 */
export function festivalJudgeLineForSeed(round: AcademyAutumnFestivalRound, seed: number): string | null {
    if (!Number.isFinite(seed)) return null;
    const index = (festivalSeedHash(Math.trunc(seed)) % ACADEMY_AUTUMN_FESTIVAL_JUDGE_LINES_PER_ROUND) + 1;
    return festivalJudgeLine(round, index);
}

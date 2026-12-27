// @spec-source → 戰鬥結算演出（使用者需求 PROG-2-quote）：敵方主將沒死，戰後一定說幾句；資料在 data/enemy-last-words.json
/**
 * EnemyLastWords — 戰後敵將台詞的選句邏輯，純 TS，不依賴 cc。
 *
 * 規則：
 *   - 只有敵將「沒死」才說；戰死不說（照既有死亡演出）。
 *   - 玩家勝（敵將被擊退／被擒）→ defeat 台詞；敵方勝或平手 → victory 台詞。
 *   - 每場隨機挑 2～3 句：先從該武將的具名台詞挑，不夠再由「性格分類＋性別」的通用台詞補。
 *   - 文字依語系取值，缺語系回退 zh-TW。資料與程式分離，改台詞不動程式。
 */
import type { GeneralPersonalityType } from '../models/GeneralUnit';
import { isLineBlockedFor } from './AdultGate';

export type EnemyLastWordsLocale = 'zh-TW' | 'zh-CN' | 'en' | 'ja';
export type EnemyLastWordsOutcome = 'defeat' | 'victory';
export type EnemyLastWordsGenderTag = 'any' | 'male' | 'female';

export const ENEMY_LAST_WORDS_LOCALES: readonly EnemyLastWordsLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja'];
export const ENEMY_LAST_WORDS_FALLBACK_LOCALE: EnemyLastWordsLocale = 'zh-TW';
export const ENEMY_LAST_WORDS_MIN_LINES = 2;
export const ENEMY_LAST_WORDS_MAX_LINES = 3;

export interface EnemyLastWordsLine {
    id: string;
    text: Partial<Record<EnemyLastWordsLocale, string>>;
}

export interface EnemyLastWordsGenericLine extends EnemyLastWordsLine {
    gender: EnemyLastWordsGenderTag;
}

export interface EnemyLastWordsBook {
    version: number;
    generals: Record<string, Partial<Record<EnemyLastWordsOutcome, EnemyLastWordsLine[]>>>;
    generic: Partial<Record<GeneralPersonalityType, Partial<Record<EnemyLastWordsOutcome, EnemyLastWordsGenericLine[]>>>>;
}

export interface EnemyLastWordsInput {
    book: EnemyLastWordsBook;
    generalId: string;
    personality: GeneralPersonalityType | undefined;
    /** 武將性別（配置原文：男／女，或 male／female）；缺值只入選 gender=any 的句子 */
    gender: string | undefined;
    outcome: EnemyLastWordsOutcome;
    locale: string;
    random: () => number;
}

/** 戰果 → 敵將台詞結局：玩家勝＝敵將敗北；敵方勝＝敵將勝利；平手與進行中都不說（保守做法） */
export function enemyLastWordsOutcomeOf(result: string): EnemyLastWordsOutcome | null {
    if (result === 'player-win') return 'defeat';
    if (result === 'enemy-win') return 'victory';
    return null;
}

/** 配置性別 → 性別標籤（只認男／女，其他一律不分性別） */
export function genderTagOf(gender: string | undefined): EnemyLastWordsGenderTag {
    if (gender === '女' || gender === 'female') return 'female';
    if (gender === '男' || gender === 'male') return 'male';
    return 'any';
}

/** 語系取文字：指定語系 → zh-TW；都沒有回 null（不回空字串） */
export function enemyLastWordsText(line: EnemyLastWordsLine, locale: string): string | null {
    const pick = (ENEMY_LAST_WORDS_LOCALES as readonly string[]).includes(locale) ? (locale as EnemyLastWordsLocale) : ENEMY_LAST_WORDS_FALLBACK_LOCALE;
    const text = line.text[pick]?.trim() || line.text[ENEMY_LAST_WORDS_FALLBACK_LOCALE]?.trim();
    return text ? text : null;
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.min(i, Math.floor(random() * (i + 1)));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

/**
 * 挑 2～3 句敵將台詞（回傳已翻好語系的文字，順序即說話順序）。
 * 同一場不重複句；資料不足時回傳較少的句數，可能為空陣列（呼叫端就不演出）。
 */
export function pickEnemyLastWords(input: EnemyLastWordsInput): string[] {
    const { book, generalId, personality, outcome, locale, random } = input;
    const count = ENEMY_LAST_WORDS_MIN_LINES + (random() < 0.5 ? 0 : ENEMY_LAST_WORDS_MAX_LINES - ENEMY_LAST_WORDS_MIN_LINES);
    const gender = genderTagOf(input.gender);
    const named = book.generals[generalId]?.[outcome] ?? [];
    const generic = (personality ? book.generic[personality]?.[outcome] ?? [] : [])
        .filter((line) => line.gender === 'any' || line.gender === gender);
    const picked: string[] = [];
    const seen = new Set<string>();
    for (const line of [...shuffled(named, random), ...shuffled(generic, random)]) {
        if (picked.length >= count) break;
        const text = enemyLastWordsText(line, locale);
        if (!text || seen.has(text) || isLineBlockedFor(generalId, text)) continue;
        seen.add(text);
        picked.push(text);
    }
    return picked;
}

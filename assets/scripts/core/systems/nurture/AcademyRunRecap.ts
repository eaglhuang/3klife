/**
 * AcademyRunRecap — 學府結業回顧卡（純邏輯，不依賴 cc）。
 *
 * 台詞庫在 assets/resources/data/academy-run-recap.json（zh-TW／zh-CN／ja／en 文字）。
 * buildRunRecap 輸入一局結業摘要，輸出 5 行重點＋一句總評。總評依評級與特徵挑台詞，
 * 挑選規則是固定順序、無隨機，同樣的輸入永遠得到同樣的回顧卡。
 * 不寫存檔、不接畫面；成就名稱直接取自 academy-achievements.json。
 */
import rawRecap from '../../../../resources/data/academy-run-recap.json';
import rawAchievements from '../../../../resources/data/academy-achievements.json';
import type { AcademyGrade } from './AcademyGraduation';
import type { AcademyStatKey } from './AcademyTypes';

export type AcademyRecapLang = 'zh-TW' | 'zh-CN' | 'ja' | 'en';
export type AcademyRecapLocalized = Readonly<Record<AcademyRecapLang, string>>;
export type AcademyRecapRivalResult = 'win' | 'lose' | 'draw';

/** 一局結業摘要。名稱欄位由呼叫端依四語系給好；成就只給 id，名稱由本模組查表。 */
export interface AcademyRunRecapInput {
    readonly grade: AcademyGrade;
    /** 稱號名稱（四語系）；沒有稱號時為 null */
    readonly titleName: AcademyRecapLocalized | null;
    /** 本局師恩總值 */
    readonly mentorGratitude: number;
    /** 師恩最高的教官名稱；沒有時為 null */
    readonly topMentorName: AcademyRecapLocalized | null;
    /** 本局新解鎖的成就 id（順序即解鎖順序） */
    readonly achievementIds: readonly string[];
    /** 勁敵對決結果；本局沒有勁敵時為 null */
    readonly rival: { readonly name: AcademyRecapLocalized; readonly result: AcademyRecapRivalResult } | null;
    /** 學府五維中最高的一項 */
    readonly topStat: { readonly key: AcademyStatKey; readonly value: number };
    /** 期中是否滿分 */
    readonly midtermPerfect: boolean;
    /** 整學年是否零失敗訓練 */
    readonly flawlessYear: boolean;
    /** 整學年沒有任何外出（呼叫端由外出紀錄推得）；省略視為 false */
    readonly neverOuting?: boolean;
    /** 所有賭一把的選項都大成功（呼叫端由賭局紀錄推得）；省略視為 false */
    readonly gambleAllWon?: boolean;
}

export interface AcademyRunRecapCard {
    readonly grade: AcademyGrade;
    /** 固定 5 行：評級、最高屬性、師恩、成就、勁敵 */
    readonly highlights: readonly string[];
    /** 一句總評 */
    readonly summary: string;
    /** 挑中的總評台詞 id（方便測試與除錯） */
    readonly closingId: string;
    /** 本局命中的特徵（如 flawless、midtermPerfect、rivalWon） */
    readonly traits: readonly string[];
}

interface RatingText {
    readonly withTitle: AcademyRecapLocalized;
    readonly noTitle: AcademyRecapLocalized;
}

/** 總評台詞的適用範圍：指定評級，或 'any'（特徵型，不分評級） */
export type AcademyRecapClosingGrade = AcademyGrade | 'any';

export interface ClosingEntry {
    readonly id: string;
    readonly grade: AcademyRecapClosingGrade;
    readonly requires: readonly string[];
    readonly text: AcademyRecapLocalized;
}

interface RecapConfig {
    readonly schemaVersion: number;
    readonly statLabels: Readonly<Record<AcademyStatKey, AcademyRecapLocalized>>;
    readonly rating: Readonly<Record<AcademyGrade, RatingText>>;
    readonly topStat: AcademyRecapLocalized;
    readonly mentor: { readonly none: AcademyRecapLocalized; readonly some: AcademyRecapLocalized };
    readonly achievement: {
        readonly none: AcademyRecapLocalized;
        readonly one: AcademyRecapLocalized;
        readonly many: AcademyRecapLocalized;
    };
    readonly rival: Readonly<Record<'none' | AcademyRecapRivalResult, AcademyRecapLocalized>>;
    readonly closing: readonly ClosingEntry[];
}

interface AchievementEntry {
    readonly id: string;
    readonly name: AcademyRecapLocalized;
}

export const ACADEMY_RUN_RECAP_CONFIG = rawRecap as unknown as RecapConfig;
const ACHIEVEMENT_NAMES: readonly AchievementEntry[] = (rawAchievements as unknown as {
    readonly achievements: readonly AchievementEntry[];
}).achievements;

export const ACADEMY_RECAP_LANGS: readonly AcademyRecapLang[] = ['zh-TW', 'zh-CN', 'ja', 'en'];

/** 由輸入推出的特徵，用來挑總評台詞。 */
export function academyRunRecapTraits(input: AcademyRunRecapInput): string[] {
    const traits: string[] = [];
    if (input.flawlessYear) traits.push('flawlessYear');
    if (input.midtermPerfect) traits.push('midtermPerfect');
    if (input.rival?.result === 'win') traits.push('rivalWon');
    if (input.neverOuting) traits.push('neverOuting');
    if (input.gambleAllWon) traits.push('gambleAllWon');
    return traits;
}

/**
 * 依固定順序挑總評台詞，優先序如下（無隨機）：
 * 1. 同評級、有條件、條件全中的台詞（flawless／rival／midterm 等）
 * 2. 特徵型台詞（grade 為 'any'，如 neverOuting、gambleAllWon）
 * 3. 同評級的無條件預設句：一個評級有 6 句，依 seed 取模挑一句，同樣的 seed 永遠同一句。
 */
export function pickAcademyRunRecapClosing(
    grade: AcademyGrade,
    traits: readonly string[],
    config: RecapConfig = ACADEMY_RUN_RECAP_CONFIG,
    seed = 0,
): ClosingEntry {
    const met = (entry: ClosingEntry) => entry.requires.every((req) => traits.includes(req));
    const specific = config.closing.find((e) => e.grade === grade && e.requires.length > 0 && met(e));
    if (specific) return specific;
    const trait = config.closing.find((e) => e.grade === 'any' && met(e));
    if (trait) return trait;
    const defaults = config.closing.filter((e) => e.grade === grade && e.requires.length === 0);
    if (defaults.length === 0) throw new Error(`academy-run-recap: 找不到 ${grade} 級的預設總評台詞`);
    const index = Math.floor(Math.abs(seed)) % defaults.length;
    return defaults[index];
}

function fill(template: string, vars: Readonly<Record<string, string>>): string {
    return template.replace(/\{(\w+)\}/g, (whole, key: string) => {
        if (key in vars) return vars[key];
        console.warn(`[AcademyRunRecap] 台詞缺少代入值 {${key}}，已略過`);
        return '';
    });
}

function achievementNameOf(id: string, lang: AcademyRecapLang): string {
    const entry = ACHIEVEMENT_NAMES.find((a) => a.id === id);
    if (!entry) return '';
    return entry.name[lang] || entry.name['zh-TW'];
}

/**
 * 組出一張結業回顧卡。
 * @param input 一局結業摘要
 * @param lang 輸出語系，預設 zh-TW
 */
export function buildRunRecap(
    input: AcademyRunRecapInput,
    lang: AcademyRecapLang = 'zh-TW',
    config: RecapConfig = ACADEMY_RUN_RECAP_CONFIG,
): AcademyRunRecapCard {
    const traits = academyRunRecapTraits(input);

    const ratingText = config.rating[input.grade];
    const ratingLine = input.titleName
        ? fill(ratingText.withTitle[lang], { title: input.titleName[lang] })
        : ratingText.noTitle[lang];

    const statLine = fill(config.topStat[lang], {
        stat: config.statLabels[input.topStat.key][lang],
        value: String(input.topStat.value),
    });

    const mentorLine =
        input.topMentorName && input.mentorGratitude > 0
            ? fill(config.mentor.some[lang], {
                  gratitude: String(input.mentorGratitude),
                  mentor: input.topMentorName[lang],
              })
            : config.mentor.none[lang];

    const achievementLine = (() => {
        // 不認得的成就 id 不顯示給玩家看（原樣的 id 字串很突兀），略過並警告
        const ids = input.achievementIds.filter((id) => {
            const known = ACHIEVEMENT_NAMES.some((a) => a.id === id);
            if (!known) console.warn(`[AcademyRunRecap] 未知成就 id：${id}，已略過`);
            return known;
        });
        if (ids.length === 0) return config.achievement.none[lang];
        const first = achievementNameOf(ids[0], lang);
        if (ids.length === 1) return fill(config.achievement.one[lang], { achievement: first });
        return fill(config.achievement.many[lang], { count: String(ids.length), achievement: first });
    })();

    const rivalLine = input.rival
        ? fill(config.rival[input.rival.result][lang], { rival: input.rival.name[lang] })
        : config.rival.none[lang];

    // 預設句的挑選種子取本局數值（最高屬性值＋師恩），同一局永遠同一句
    const seed = input.topStat.value + input.mentorGratitude;
    const closing = pickAcademyRunRecapClosing(input.grade, traits, config, seed);

    return {
        grade: input.grade,
        highlights: [ratingLine, statLine, mentorLine, achievementLine, rivalLine],
        summary: closing.text[lang],
        closingId: closing.id,
        traits,
    };
}

// @spec-source → academy-fun-proposals-1212.md 第 1 題「本局主題（學期校訓）」（提案，數值待 PM 確認）
/**
 * AcademyTermTheme — 學府本局主題（學期校訓）：開學時依種子抽一條，回傳各項小幅修正值（純邏輯，不依賴 cc）。
 *
 * 主題與修正值全部在 assets/resources/data/academy-term-themes.json，這裡只做讀取、抽選、文字查詢。
 * 修正值一律是整數百分比（例如 10 = 多一成、-20 = 少兩成），上限由 maxAbsModifierPct 管。
 * 抽選用 DeterministicRngSession，同一個種子、學府、學期一定抽到同一條，存檔重讀不會變。
 * 這次不接畫面也不改訓練數值；呼叫端讀 modifiers 後自己套用（可用 applyTermPct）。
 */
import themesJson from '../../../../resources/data/academy-term-themes.json';
import { DeterministicRngSession, deriveRngSeed } from '../../../shared/foundation/DeterministicRng';

export type AcademyTermLang = 'zh-TW' | 'zh-CN' | 'ja' | 'en';

/** 校訓修正值（百分比整數）。沒有列出的項目視為 0。 */
export interface AcademyTermModifiers {
    /** 文類訓練收穫 */
    readonly wenTrainPct: number;
    /** 武類訓練收穫 */
    readonly wuTrainPct: number;
    /** 外出收穫 */
    readonly outingGainPct: number;
    /** 外出遇到人的機率 */
    readonly outingEncounterPct: number;
    /** 休息恢復量 */
    readonly restRecoverPct: number;
    /** 學識點收入 */
    readonly skillPointPct: number;
    /** 教官好感成長 */
    readonly mentorBondPct: number;
    /** 受傷機率 */
    readonly injuryRatePct: number;
}

export type AcademyTermModifierKey = keyof AcademyTermModifiers;

export interface AcademyTermThemeEntry {
    readonly id: string;
    readonly name: Readonly<Record<AcademyTermLang, string>>;
    readonly desc: Readonly<Record<AcademyTermLang, string>>;
    /** 開學致詞（2～3 句，山長口吻）。 */
    readonly opening: Readonly<Record<AcademyTermLang, string>>;
    /** 結業回顧評語（一句）。 */
    readonly review: Readonly<Record<AcademyTermLang, string>>;
    readonly modifiers: Partial<AcademyTermModifiers>;
}

interface AcademyTermThemeConfig {
    readonly schemaVersion: number;
    readonly maxAbsModifierPct: number;
    readonly themes: readonly AcademyTermThemeEntry[];
}

/** 抽選結果：主題 id 與補滿 0 的完整修正值。 */
export interface AcademyTermThemePick {
    readonly id: string;
    readonly modifiers: AcademyTermModifiers;
}

export const ACADEMY_TERM_MODIFIER_KEYS: readonly AcademyTermModifierKey[] = [
    'wenTrainPct', 'wuTrainPct', 'outingGainPct', 'outingEncounterPct',
    'restRecoverPct', 'skillPointPct', 'mentorBondPct', 'injuryRatePct',
];

const CONFIG = themesJson as unknown as AcademyTermThemeConfig;

/** 全部校訓定義（唯讀）。 */
export const ACADEMY_TERM_THEMES: readonly AcademyTermThemeEntry[] = CONFIG.themes;

/** 修正值絕對值上限（百分點）。 */
export const ACADEMY_TERM_MAX_ABS_PCT: number = CONFIG.maxAbsModifierPct;

/** 補滿 0 並把超出上限的值夾回範圍；非整數或非數字視為 0。 */
function fillModifiers(raw: Partial<AcademyTermModifiers>): AcademyTermModifiers {
    const out = {} as Record<AcademyTermModifierKey, number>;
    for (const key of ACADEMY_TERM_MODIFIER_KEYS) {
        const v = raw[key];
        const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0;
        out[key] = Math.max(-ACADEMY_TERM_MAX_ABS_PCT, Math.min(ACADEMY_TERM_MAX_ABS_PCT, n));
    }
    return out;
}

/** 依 id 查校訓，找不到回 null。 */
export function getTermTheme(id: string): AcademyTermThemeEntry | null {
    return ACADEMY_TERM_THEMES.find(t => t.id === id) ?? null;
}

/** 依 id 取完整修正值；找不到（例如舊存檔）回全 0，不丟錯。 */
export function termModifiersOf(id: string | null | undefined): AcademyTermModifiers {
    const theme = id ? getTermTheme(id) : null;
    return fillModifiers(theme ? theme.modifiers : {});
}

/**
 * 開學抽一條校訓。同一組 (seed, schoolId, termIndex) 永遠得到同一條。
 * @param seed 世界種子（或存檔種子）
 * @param schoolId 學府 id（如 ACAD_YINGCHUAN）
 * @param termIndex 第幾個學期，從 0 起算；每學期可重抽
 */
export function pickTermTheme(seed: string, schoolId: string, termIndex = 0): AcademyTermThemePick {
    const rng = new DeterministicRngSession(deriveRngSeed(seed, 'academyTermTheme', schoolId, termIndex));
    const theme = ACADEMY_TERM_THEMES[rng.nextInt(ACADEMY_TERM_THEMES.length, 'termTheme.pick')];
    return { id: theme.id, modifiers: fillModifiers(theme.modifiers) };
}

/** 校訓名稱；找不到 id 回空字串；缺該語系退回 zh-TW。 */
export function termThemeName(id: string, lang: AcademyTermLang): string {
    const t = getTermTheme(id);
    return t ? (t.name[lang] || t.name['zh-TW']) : '';
}

/** 校訓說明；找不到 id 回空字串；缺該語系退回 zh-TW。 */
export function termThemeDesc(id: string, lang: AcademyTermLang): string {
    const t = getTermTheme(id);
    return t ? (t.desc[lang] || t.desc['zh-TW']) : '';
}

/** 套用百分比修正：round(base * (100 + pct) / 100)，結果不小於 0。 */
export function applyTermPct(base: number, pct: number): number {
    return Math.max(0, Math.round(base * (100 + pct) / 100));
}

/** 校訓開學致詞；找不到 id 回空字串；缺該語系退回 zh-TW。 */
export function termThemeOpening(id: string, lang: AcademyTermLang): string {
    const t = getTermTheme(id);
    return t ? (t.opening[lang] || t.opening['zh-TW']) : '';
}

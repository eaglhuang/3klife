// @spec-source → 學府 G09 結業因子抽取演出（畫面稿 74-graduation-factor-draw）；天賦覺醒一行（畫面稿 75-talent-awakening）；PROG-2-11405
/**
 * AcademyFactorDrawView — 結業因子抽取與天賦覺醒的畫面檢視模型（純函式，不依賴 cc，不接線）。
 *
 * 只把既有資料轉成演出用的三步資料與一行文字：
 * - 輸入：結業產出的 AcademyFactorRecord[]（#3627 已寫回 general.academyGraduationFactors）、評級、武將名、
 *   天賦覺醒狀態（#3575 的 academyTalentAwaken 與快照 talentAwakenEffect）。
 * - 輸出：藍／紅／綠牌（星等、對象、寫回說明）、三步演出（翻牌、飛入傳承檔、已寫入）、天賦覺醒一行文字。
 * - 文字一律經注入的 Translate 取得，鍵前綴為 ui.academy.factordraw.*；本檔不寫死任何玩家可見字串。
 *
 * 不改寫任何存檔或結業結果；不替代 AcademyFlowView／Controller。
 *
 * Unity 對照：像把結算資料交給 UI 的 ViewModel 轉換器，只做格式化，不做規則判定。
 */
import { unnamedTacticName } from '../TacticFallbackName';
import type { AcademyGrade } from './AcademyGraduation';
import {
    GRADUATION_FACTOR_COLORS,
    type AcademyFactorRecord,
    type GraduationFactorColor,
    type GraduationFactorStars,
} from './AcademyGraduationFactors';
import type { TalentAwakenEffect } from './AcademyTalentAwaken';
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from './AcademyTypes';

/** 文字翻譯注入點；params 依序替換鍵內的 {0}、{1}… */
export type FactorDrawTranslate = (key: string, ...params: Array<string | number>) => string;

/** 因子對象的種類：屬性（藍）、壽命（紅）、戰法（綠） */
export type FactorDrawTargetKind = 'stat' | 'lifespan' | 'tactic' | 'unknown';

export interface FactorDrawCardView {
    /** 抽取順序（0 起算），與 FactorDrawStepView.cardIndexes 對應 */
    index: number;
    color: GraduationFactorColor;
    /** 牌面色名，例：藍因子 */
    colorText: string;
    targetKind: FactorDrawTargetKind;
    /** 屬性鍵（str…）、'lifespan'，或戰法 id */
    targetId: string;
    /** 牌面對象名，例：武力、壽命、戰法名 */
    targetText: string;
    stars: GraduationFactorStars;
    /** 五格星列，例：★★★☆☆ */
    starText: string;
    /** 4 星以上閃光加亮（演出用） */
    flash: boolean;
    /** 寫回說明，例：寫入傳承：武力資質 */
    writebackText: string;
}

export interface FactorDrawStepView {
    step: 1 | 2 | 3;
    kind: 'reveal' | 'fly' | 'confirm';
    /** 步驟標題文字 */
    title: string;
    /** 本步要處理的牌（指向 cards 的 index） */
    cardIndexes: number[];
}

export interface FactorDrawView {
    /** 沒有任何有效因子時為 true；此時 steps 為空，emptyText 供 UI 顯示 */
    empty: boolean;
    emptyText: string | null;
    grade: AcademyGrade;
    gradeText: string;
    /** 頁面頂部說明 */
    noteText: string;
    cards: FactorDrawCardView[];
    steps: FactorDrawStepView[];
    /** 天賦覺醒一行文字；未覺醒為 null */
    talentLine: string | null;
}

export interface FactorDrawInput {
    generalName: string;
    grade: AcademyGrade;
    factors: readonly AcademyFactorRecord[];
    /** 天賦覺醒等級與（若有）主修屬性；未覺醒傳 null */
    talentAwaken?: { level: number; stat?: AcademyStatKey } | null;
    /** 覺醒當下快照的效果；舊存檔可能沒有 */
    talentEffect?: TalentAwakenEffect | null;
    /** 戰法 id → 顯示名；未提供或查不到時直接用 id */
    tacticName?: (tacticId: string) => string | undefined;
}

/** 閃光門檻（星等）：4 星以上閃光。呈現用常數，不影響抽取結果。 */
export const FACTOR_DRAW_FLASH_STAR_MIN = 4;

const STAR_SLOTS = 5;

const KEY_PREFIX = 'ui.academy.factordraw';

function isStatKey(key: string): key is AcademyStatKey {
    return (ACADEMY_STAT_KEYS as readonly string[]).indexOf(key) >= 0;
}

function clampStars(value: number): GraduationFactorStars {
    const n = Math.round(Number.isFinite(value) ? value : 1);
    return Math.min(STAR_SLOTS, Math.max(1, n)) as GraduationFactorStars;
}

function starTextOf(stars: GraduationFactorStars): string {
    return '★'.repeat(stars) + '☆'.repeat(STAR_SLOTS - stars);
}

function isValidColor(value: unknown): value is GraduationFactorColor {
    return (GRADUATION_FACTOR_COLORS as readonly unknown[]).indexOf(value) >= 0;
}

/** 過濾掉結構不合格的因子（色不明、鍵為空）；星等夾到 1～5 */
function sanitizeFactors(factors: readonly AcademyFactorRecord[]): AcademyFactorRecord[] {
    const out: AcademyFactorRecord[] = [];
    for (const f of factors) {
        if (!f || !isValidColor(f.color)) continue;
        const key = typeof f.key === 'string' ? f.key.trim() : '';
        if (!key) continue;
        out.push({ color: f.color, key, stars: clampStars(f.stars) });
    }
    return out;
}

function targetOf(
    factor: AcademyFactorRecord,
    t: FactorDrawTranslate,
    tacticName: (id: string) => string | undefined,
): { kind: FactorDrawTargetKind; text: string } {
    if (factor.color === 'blue') {
        if (isStatKey(factor.key)) return { kind: 'stat', text: t(`ui.stat.${factor.key}`) };
        return { kind: 'unknown', text: factor.key };
    }
    if (factor.color === 'red') {
        return { kind: 'lifespan', text: t(`${KEY_PREFIX}.target.lifespan`) };
    }
    return { kind: 'tactic', text: tacticName(factor.key) || unnamedTacticName(factor.key) };
}

function writebackOf(factor: AcademyFactorRecord, targetText: string, t: FactorDrawTranslate): string {
    if (factor.color === 'blue') return t(`${KEY_PREFIX}.writeback.blue`, targetText);
    if (factor.color === 'red') return t(`${KEY_PREFIX}.writeback.red`);
    return t(`${KEY_PREFIX}.writeback.green`, targetText);
}

function talentLineOf(input: FactorDrawInput, t: FactorDrawTranslate): string | null {
    const awaken = input.talentAwaken;
    if (!awaken) return null;
    const level = Math.max(0, Math.floor(awaken.level));
    const effect = input.talentEffect;
    if (!effect) return t(`${KEY_PREFIX}.talent.level_only`, level);
    let line = t(
        `${KEY_PREFIX}.talent.line`,
        level,
        t(`ui.stat.${effect.stat}`),
        effect.statDelta,
        effect.skillPoints,
    );
    if (effect.trainGainPct > 100) line += t(`${KEY_PREFIX}.talent.train`, effect.trainGainPct - 100);
    return line;
}

/**
 * 組出結業因子抽取演出的檢視資料。純函式：同輸入同輸出，不改動輸入。
 * 因子依傳入順序編號（即擲骰順序）；空因子回 empty=true、steps=[]。
 */
export function buildFactorDrawView(input: FactorDrawInput, t: FactorDrawTranslate): FactorDrawView {
    const tacticName = input.tacticName ?? (() => undefined);
    const factors = sanitizeFactors(input.factors ?? []);
    const gradeText = t(`${KEY_PREFIX}.grade`, input.grade);
    const noteText = t(`${KEY_PREFIX}.note`);
    const talentLine = talentLineOf(input, t);

    if (factors.length === 0) {
        return {
            empty: true,
            emptyText: t(`${KEY_PREFIX}.empty`),
            grade: input.grade,
            gradeText,
            noteText,
            cards: [],
            steps: [],
            talentLine,
        };
    }

    const cards: FactorDrawCardView[] = factors.map((factor, index) => {
        const target = targetOf(factor, t, tacticName);
        return {
            index,
            color: factor.color,
            colorText: t(`${KEY_PREFIX}.color.${factor.color}`),
            targetKind: target.kind,
            targetId: factor.key,
            targetText: target.text,
            stars: factor.stars,
            starText: starTextOf(factor.stars),
            flash: factor.stars >= FACTOR_DRAW_FLASH_STAR_MIN,
            writebackText: writebackOf(factor, target.text, t),
        };
    });

    const allIndexes = cards.map((c) => c.index);
    const steps: FactorDrawStepView[] = [
        { step: 1, kind: 'reveal', title: t(`${KEY_PREFIX}.step.reveal`), cardIndexes: allIndexes },
        { step: 2, kind: 'fly', title: t(`${KEY_PREFIX}.step.fly`), cardIndexes: allIndexes },
        { step: 3, kind: 'confirm', title: t(`${KEY_PREFIX}.step.confirm`, input.generalName), cardIndexes: allIndexes },
    ];

    return { empty: false, emptyText: null, grade: input.grade, gradeText, noteText, cards, steps, talentLine };
}

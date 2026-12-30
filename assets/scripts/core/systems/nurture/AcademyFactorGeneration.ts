// @spec-source → 家族傳承雙層規格書 shard-b §3.6（世代累積，12/12 學府深度盤點第 4 項）
/**
 * AcademyFactorGeneration — 傳承因子的「世代累積」（純邏輯，不依賴 cc，不接畫面）。
 *
 * 規則（數值在 academy-factor-generation.json，克制設計）：
 * - 世代數 = 該色該鍵因子「連續出現」的代數；舊存檔沒有世代資料的因子一律視為第 1 代。
 * - 子嗣從父母（來源）收到某因子時，世代數 = 來源中最高世代數 + 1；沒傳到的因子不記（中斷即歸零）。
 * - 世代數達 minGeneration（預設 3：祖、父、子連續）時，每顆因子有 bonusChance（20%）機率多 1 星，
 *   星數不超過 stackStarCap；每個子嗣最多 maxBonusFactorsPerChild（1）顆受惠，取星數最高者優先。
 * - 不改動既有規則：進池 3★ 以上、掉星 25%、因子格上限 6、傳承池來源（自己＋雙親＋祖父母）都由
 *   AcademyFactorInheritance 決定；本檔只在其結果之上加世代註記與小加成。
 * - 亂數：每顆用 deriveRngSeed 導出獨立種子，與順序無關，同輸入同結果。輸入不被改動。
 *
 * Unity 對照：像在抽卡結果上再蓋一層「家傳年資」章，年資夠久才有機會升級一點點。
 */
import { deriveRngSeed } from '../../../shared/foundation/DeterministicRng';
import { AcademyRng } from './AcademyDeterministicRng';
import { DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG, type InheritedAcademyFactor } from './AcademyFactorInheritance';
import configJson from '../../../../resources/data/academy-factor-generation.json';

export interface AcademyFactorGenerationConfig {
    readonly minGeneration: number;
    readonly bonusChance: number;
    readonly bonusStars: number;
    readonly maxBonusFactorsPerChild: number;
    /** 外觀階級門檻（世代數）；達到第 i 個門檻即為階 i+1，供畫面顯示用 */
    readonly tierGenerations: readonly number[];
}

export const DEFAULT_ACADEMY_FACTOR_GENERATION_CONFIG: Readonly<AcademyFactorGenerationConfig> =
    configJson as unknown as AcademyFactorGenerationConfig;

/** 因子世代表：鍵為 `${color}:${key}`，值為連續世代數（缺＝第 1 代）。 */
export type AcademyFactorGenerationMap = Readonly<Record<string, number>>;

export interface AcademyFactorGenerationSource {
    readonly sourceId: string;
    /** 該來源的世代表；舊存檔省略視為空（全部第 1 代） */
    readonly generations?: AcademyFactorGenerationMap;
}

export interface AcademyFactorGenerationInput {
    readonly rootSeedHex: string;
    readonly childId: string;
    /** AcademyFactorInheritance 的傳承結果 granted */
    readonly granted: readonly InheritedAcademyFactor[];
    readonly sources: readonly AcademyFactorGenerationSource[];
    /**
     * 直系上一代（雙親）的 sourceId。有給時只認這些來源的世代，祖父母不算，避免跳代變 6 代；
     * 省略時所有來源都算（舊行為），但來源必須真的帶該因子的世代紀錄才算數。
     */
    readonly parentIds?: readonly string[];
}

export interface GenerationFactor extends InheritedAcademyFactor {
    /** 子嗣這一代的連續世代數（≥2，因為至少來自一位上一代） */
    readonly generation: number;
    /** 是否吃到世代加成（已含在 stars 內） */
    readonly bonus: boolean;
    /** 外觀階級：0＝無，1、2…依 tierGenerations */
    readonly tier: number;
}

export interface AcademyFactorGenerationResult {
    readonly factors: GenerationFactor[];
    /** 子嗣新的世代表（只含這次傳到的因子） */
    readonly generations: Record<string, number>;
}

const ROLL_TAG = 'academy-factor-generation';
const DENOM = 10000;

/** 讀世代數；缺、非整數、小於 1 一律視為第 1 代（舊存檔相容）。 */
export function readFactorGeneration(map: AcademyFactorGenerationMap | undefined, id: string): number {
    const v = map?.[id];
    return typeof v === 'number' && Number.isInteger(v) && v >= 1 ? v : 1;
}

/** 世代數對應的外觀階級。 */
export function factorGenerationTier(
    generation: number,
    config: AcademyFactorGenerationConfig = DEFAULT_ACADEMY_FACTOR_GENERATION_CONFIG,
): number {
    let tier = 0;
    for (const g of config.tierGenerations) if (generation >= g) tier++;
    return tier;
}

export function applyFactorGeneration(
    input: AcademyFactorGenerationInput,
    config: AcademyFactorGenerationConfig = DEFAULT_ACADEMY_FACTOR_GENERATION_CONFIG,
    stackStarCap: number = DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG.stackStarCap,
): AcademyFactorGenerationResult {
    const chance = Number.isFinite(config.bonusChance) ? config.bonusChance : 0;
    const permille = Math.round(Math.max(0, Math.min(1, chance)) * DENOM);
    const direct = input.parentIds ? new Set(input.parentIds) : null;
    const generations: Record<string, number> = {};
    const rows = input.granted.map((f) => {
        const id = `${f.color}:${f.key}`;
        let parentGen = 1;
        for (const s of input.sources) {
            if (direct && !direct.has(s.sourceId)) continue;
            if (s.generations?.[id] === undefined) continue; // 來源沒帶這顆因子就不算上一代
            parentGen = Math.max(parentGen, readFactorGeneration(s.generations, id));
        }
        const generation = parentGen + 1;
        generations[id] = generation;
        const rng = new AcademyRng(deriveRngSeed(input.rootSeedHex, ROLL_TAG, input.childId, f.color, f.key));
        const rolled = generation >= config.minGeneration && rng.chance(permille, DENOM, 'bonus');
        return { f, generation, rolled };
    });

    // 受惠名額：中籤者中星數高者優先（同星依色與鍵 codepoint 排序），穩定且與輸入順序無關
    const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
    const winners = rows
        .filter((r) => r.rolled && !r.f.upgrade && r.f.stars < stackStarCap) // 已升星的不再疊加星
        .sort((a, b) => b.f.stars - a.f.stars || cmp(a.f.color, b.f.color) || cmp(a.f.key, b.f.key))
        .slice(0, Math.max(0, config.maxBonusFactorsPerChild));
    const winSet = new Set(winners.map((w) => w.f));

    const factors: GenerationFactor[] = rows.map(({ f, generation }) => {
        const bonus = winSet.has(f);
        return {
            ...f,
            stars: bonus ? Math.min(stackStarCap, f.stars + config.bonusStars) : f.stars,
            generation,
            bonus,
            tier: factorGenerationTier(generation, config),
        };
    });
    return { factors, generations };
}

/** 存檔讀回世代表：只留「世代數為 2 以上整數」的項目；缺值、壞值回空表（讀取端視為第 1 代）。 */
export function readFactorGenerationMap(raw: unknown): Record<string, number> {
    const out: Record<string, number> = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 2) out[id] = v;
    }
    return out;
}

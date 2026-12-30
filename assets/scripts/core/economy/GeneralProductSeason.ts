/**
 * GeneralProductSeason — 武將每季成品產出（季末入庫意圖，PROG-2-10902，純邏輯、無畫面）
 *
 * 職責：
 *   - 依武將生活技能等級（取等級最高的一項，同級取 skillId 字典序最前者）對照既有技能→成品表，
 *     算出本季應入庫的成品數量（依等級、性格、上限，見 general-product-season.provisional.json）。
 *   - shouldGrantGeneralSeasonProducts：同一季只允許入庫一次（呼叫端以存檔欄位記錄上次入庫的季）。
 * 不負責：扣貨／入庫寫入（GameSession 經 services().api.cmd('item.grant', holder=general)）、掛單、任何畫面。
 * 無技能或技能等級未達 minLevel 的武將不產出。
 */
import seasonData from '../../../resources/data/general-product-season.provisional.json';
import type { GeneralPersonalityType } from '../models/GeneralUnit';
import { DEFAULT_LIFE_GOODS, DEFAULT_PRODUCT_STOCK_CONFIG, goodOfSkill, productItemIdOf, type LifeGood, type ProductStockConfig } from './LifeProductStock';

export interface GeneralProductSeasonConfig {
    minLevel: number;
    levelsPerExtra: number;
    maxPerSeason: number;
    personalityExtra: Partial<Record<GeneralPersonalityType, number>>;
}

export interface GeneralSeasonInput {
    generalId: string;
    personality: GeneralPersonalityType | null;
    /** skillId → 技能等級（Lv0 可省略） */
    levels: Readonly<Record<string, number>>;
}

export interface GeneralSeasonGrant {
    generalId: string;
    skillId: string;
    itemId: string;
    count: number;
}

const PERSONALITY_TYPES: readonly GeneralPersonalityType[] = ['Loyal', 'Brave', 'Wise', 'Playful'];

function fail(msg: string): never {
    throw new Error(`[GeneralProductSeason] ${msg}`);
}

function isNonNegInt(v: unknown): v is number {
    return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

/** 驗證參數（fail-fast，與其他 provisional 資料檔一致）。 */
export function validateGeneralProductSeasonConfig(raw: unknown): GeneralProductSeasonConfig {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('設定檔須為物件');
    const r = raw as Record<string, unknown>;
    if (!isNonNegInt(r.minLevel) || r.minLevel < 1) fail('minLevel 必須為 ≥1 的整數');
    if (!isNonNegInt(r.levelsPerExtra) || r.levelsPerExtra < 1) fail('levelsPerExtra 必須為 ≥1 的整數');
    if (!isNonNegInt(r.maxPerSeason) || r.maxPerSeason < 1) fail('maxPerSeason 必須為 ≥1 的整數');
    const pe = r.personalityExtra;
    if (!pe || typeof pe !== 'object' || Array.isArray(pe)) fail('personalityExtra 缺失');
    const personalityExtra: Partial<Record<GeneralPersonalityType, number>> = {};
    for (const [k, v] of Object.entries(pe as Record<string, unknown>)) {
        if (!PERSONALITY_TYPES.includes(k as GeneralPersonalityType)) fail(`personalityExtra 性格不合法：${k}`);
        if (!isNonNegInt(v)) fail(`personalityExtra.${k} 必須為 ≥0 的整數`);
        personalityExtra[k as GeneralPersonalityType] = v;
    }
    return { minLevel: r.minLevel, levelsPerExtra: r.levelsPerExtra, maxPerSeason: r.maxPerSeason, personalityExtra };
}

export const DEFAULT_GENERAL_PRODUCT_SEASON: GeneralProductSeasonConfig = validateGeneralProductSeasonConfig(seasonData);

/** 本季是否還需要入庫：從未入庫過，或上次入庫的季不是這一季。 */
export function shouldGrantGeneralSeasonProducts(lastGrantedSeason: number | null, season: number): boolean {
    return lastGrantedSeason !== season;
}

/**
 * 規劃每位武將本季的成品入庫（純函式）。
 * 每位武將只取等級最高的一項技能（有對照成品者）；數量 = min(maxPerSeason, 1 + ⌊(等級 − minLevel) ÷ levelsPerExtra⌋ + 性格加成)。
 */
export function planGeneralSeasonProducts(
    inputs: readonly GeneralSeasonInput[],
    cfg: GeneralProductSeasonConfig = DEFAULT_GENERAL_PRODUCT_SEASON,
    goods: ReadonlyMap<string, LifeGood> = DEFAULT_LIFE_GOODS,
    productCfg: ProductStockConfig = DEFAULT_PRODUCT_STOCK_CONFIG,
): GeneralSeasonGrant[] {
    const out: GeneralSeasonGrant[] = [];
    for (const input of inputs) {
        let best: { skillId: string; lv: number; good: LifeGood } | null = null;
        for (const skillId of Object.keys(input.levels).sort()) {
            const lv = input.levels[skillId] ?? 0;
            if (lv < cfg.minLevel) continue;
            const good = goodOfSkill(skillId, goods);
            if (!good) continue;
            if (!best || lv > best.lv) best = { skillId, lv, good };
        }
        if (!best) continue;
        const extra = input.personality ? (cfg.personalityExtra[input.personality] ?? 0) : 0;
        const base = 1 + Math.floor((best.lv - cfg.minLevel) / cfg.levelsPerExtra);
        const count = Math.min(cfg.maxPerSeason, base + extra);
        out.push({ generalId: input.generalId, skillId: best.skillId, itemId: productItemIdOf(best.good.id, productCfg), count });
    }
    return out;
}

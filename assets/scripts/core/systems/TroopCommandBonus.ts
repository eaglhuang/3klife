// @spec-source → 總PM 12/28「安全修補確認與使用者裁決」：所有來源合成一個「統軍加成」，乘在小兵攻防；係數先全為 0；開關 ?troopCommand=1 預設關
/**
 * TroopCommandBonus — 統軍加成（純邏輯，不依賴 cc，不讀 session）。
 *
 * 所有來源合成一個乘數，乘在小兵攻防上。本檔只做算式，輸入是呼叫端已取得的數值：
 *   x_i       = normalizeSource(來源 i 的原始數值)，落在 0～1
 *   bonus_i   = min(cap_i, coef_i × x_i)          單項上限
 *   sum       = Σ bonus_i
 *   total     = min(sum, totalCap)                 總上限
 *   multiplier = 1 + total
 *
 * 係數（coef）目前全為 0，所以乘數恰為 1，不影響既有手感。
 * 戰場尚未接線：呼叫端接上前，請先看 docs/reports/troop-command-1231.md 的「已生效／未生效」表，避免重複計算。
 *
 * 負值、NaN、缺值一律視為 0；係數與上限若為負或非有限數也視為 0。
 *
 * Unity 對照：像一組 StatModifier 堆疊，每個來源先換成 0～1 的強度，乘係數後夾在單項上限內，
 * 最後加總再夾在總上限內，得到一個乘數。
 */
import troopCommandJson from '../../../resources/data/troop-command.provisional.json';
import { applyEquipBonuses, type EquipModifierItem } from './EquipmentBonus';

/** 16 個來源（名聲與官階分開計）。順序即明細輸出的順序。 */
export const TROOP_COMMAND_SOURCE_IDS = [
    'academy',
    'stats',
    'equipment',
    'tactic',
    'ultimate',
    'family',
    'tally',
    'item',
    'network',
    'mood',
    'fame',
    'rank',
    'merit',
    'bloodline',
    'aptitude',
    'stamina',
] as const;

export type TroopCommandSourceId = (typeof TROOP_COMMAND_SOURCE_IDS)[number];

export interface TroopCommandSourceConfig {
    /** 係數：x 為 1 時的加成量（乘數增量，0.1 = +10%） */
    coef: number;
    /** 單項上限（乘數增量） */
    cap: number;
    /** 數值來源的正規化除數：x = raw / norm。列舉型來源（學府、適性、虎符品質、官階）不用。 */
    norm?: number;
}

export interface TroopCommandConfig {
    status: string;
    /** 總上限（乘數增量） */
    totalCap: number;
    sources: Record<TroopCommandSourceId, TroopCommandSourceConfig>;
}

export type SixStatKey = 'str' | 'int' | 'lea' | 'luk' | 'cha' | 'pol';

/** 已取得的數值。全部可省略、可為 null；函式不會去讀存檔或戰場。 */
export interface TroopCommandInput {
    /** 學府評級：S/A/B/C */
    academyGrade?: string | null;
    /** 六圍原始值（預期 0～100） */
    stats?: Partial<Record<SixStatKey, number | null>> | null;
    /** 裝備增量總和：由 equipmentGainOf(applyEquipBonuses 的結果) 算出 */
    equipGain?: number | null;
    /** 已裝備戰法數 */
    tacticCount?: number | null;
    /** 已傳承奧義數 */
    ultimateCount?: number | null;
    /** 同世家（家族）出陣人數 */
    familyCount?: number | null;
    /** 虎符：品質（UR/SSR/SR/R）與星級（1～5） */
    tally?: { quality?: string | null; star?: number | null } | null;
    /** 出陣道具數 */
    itemCount?: number | null;
    /** 人脈關係數 */
    networkCount?: number | null;
    /** 心情（0～100） */
    mood?: number | null;
    /** 名聲（功績點） */
    fame?: number | null;
    /** 官階（1～10） */
    rank?: number | null;
    /** 戰功稱號數 */
    meritCount?: number | null;
    /** 血脈因子數 */
    bloodlineCount?: number | null;
    /** 兵種適性等級：S/A/B/C/D */
    aptitude?: string | null;
    /** 精力（0～100） */
    stamina?: number | null;
}

export interface TroopCommandItem {
    id: TroopCommandSourceId;
    /** 正規化後的強度，0～1 */
    x: number;
    /** 係數（已夾成非負有限數） */
    coef: number;
    /** 夾過單項上限後的加成量 */
    bonus: number;
    /** 是否觸及單項上限 */
    capped: boolean;
}

export interface TroopCommandResult {
    /** 乘在小兵攻防上的乘數，= 1 + total */
    multiplier: number;
    /** 單項加總（未夾總上限） */
    sum: number;
    /** 夾過總上限後的加成量 */
    total: number;
    /** 是否觸及總上限 */
    totalCapped: boolean;
    items: TroopCommandItem[];
}

/** 等第／適性共用的強度表（S 最高、D 為 0） */
const GRADE_X: Readonly<Record<string, number>> = { S: 1, A: 0.75, B: 0.5, C: 0.25, D: 0 };
/** 虎符品質的強度表 */
const QUALITY_X: Readonly<Record<string, number>> = { UR: 1, SSR: 0.75, SR: 0.5, R: 0.25 };
const TALLY_MAX_STAR = 5;
const RANK_MIN = 1;
const RANK_MAX = 10;
/** 六圍未填正規化除數時的預設值 */
const DEFAULT_STAT_NORM = 100;
const SIX_STATS: readonly SixStatKey[] = ['str', 'int', 'lea', 'luk', 'cha', 'pol'];

/** 載入的正式設定（provisional，全部係數為 0）。 */
export const TROOP_COMMAND_CONFIG = troopCommandJson as unknown as TroopCommandConfig;

function hasOwn(table: Readonly<Record<string, number>>, key: unknown): key is string {
    return typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);
}

function lookupStrength(table: Readonly<Record<string, number>>, key: unknown): number {
    return hasOwn(table, key) ? clamp01(table[key]) : 0;
}

/** 非有限數、負數、缺值一律為 0；超過 1 的夾成 1。 */
export function clamp01(value: number): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
    return Math.min(1, Math.max(0, value));
}

function finiteOrZero(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function nonNegativeOrZero(value: unknown): number {
    const n = finiteOrZero(value);
    return n > 0 ? n : 0;
}

function ratioOf(value: unknown, norm: number | undefined, fallbackNorm: number): number {
    const divisor = nonNegativeOrZero(norm) || fallbackNorm;
    return clamp01(finiteOrZero(value) / divisor);
}

/** 把單一來源的原始數值正規化成 0～1。 */
export function normalizeSource(
    id: TroopCommandSourceId,
    input: TroopCommandInput,
    cfg: Partial<TroopCommandSourceConfig> = {},
): number {
    switch (id) {
        case 'academy':
            return lookupStrength(GRADE_X, input.academyGrade);
        case 'stats': {
            const stats = input.stats ?? {};
            const norm = nonNegativeOrZero(cfg.norm) || DEFAULT_STAT_NORM;
            const sum = SIX_STATS.reduce((acc, key) => acc + ratioOf(stats[key], norm, norm), 0);
            return clamp01(sum / SIX_STATS.length);
        }
        case 'equipment':
            return ratioOf(input.equipGain, cfg.norm, 600);
        case 'tactic':
            return ratioOf(input.tacticCount, cfg.norm, 4);
        case 'ultimate':
            return ratioOf(input.ultimateCount, cfg.norm, 3);
        case 'family':
            return ratioOf(input.familyCount, cfg.norm, 3);
        case 'tally': {
            const quality = input.tally?.quality;
            const star = clamp01(finiteOrZero(input.tally?.star) / TALLY_MAX_STAR);
            return lookupStrength(QUALITY_X, quality) * star;
        }
        case 'item':
            return ratioOf(input.itemCount, cfg.norm, 3);
        case 'network':
            return ratioOf(input.networkCount, cfg.norm, 10);
        case 'mood':
            return ratioOf(input.mood, cfg.norm, 100);
        case 'fame':
            return ratioOf(input.fame, cfg.norm, 1500);
        case 'rank': {
            if (input.rank === null || input.rank === undefined || !Number.isFinite(input.rank)) return 0;
            const rank = Math.min(RANK_MAX, Math.max(RANK_MIN, input.rank));
            return clamp01((rank - RANK_MIN) / (RANK_MAX - RANK_MIN));
        }
        case 'merit':
            return ratioOf(input.meritCount, cfg.norm, 10);
        case 'bloodline':
            return ratioOf(input.bloodlineCount, cfg.norm, 6);
        case 'aptitude':
            return lookupStrength(GRADE_X, input.aptitude);
        case 'stamina':
            return ratioOf(input.stamina, cfg.norm, 100);
        default:
            return 0;
    }
}

/**
 * 算統軍乘數與逐項明細。config 預設為正式資料檔；測試可傳入自訂設定。
 * 全為 0 係數時 multiplier 恰為 1。
 */
export function calculateTroopCommandMultiplier(
    input: TroopCommandInput | null | undefined,
    config: TroopCommandConfig = TROOP_COMMAND_CONFIG,
): TroopCommandResult {
    const src: TroopCommandInput = input ?? {};
    let sum = 0;
    const items: TroopCommandItem[] = TROOP_COMMAND_SOURCE_IDS.map((id) => {
        const cfg: Partial<TroopCommandSourceConfig> = config.sources?.[id] ?? {};
        const x = normalizeSource(id, src, cfg);
        const coef = nonNegativeOrZero(cfg.coef);
        const cap = nonNegativeOrZero(cfg.cap);
        const raw = coef * x;
        const bonus = Math.min(cap, raw);
        sum += bonus;
        return { id, x, coef, bonus, capped: raw > cap };
    });
    const totalCap = nonNegativeOrZero(config.totalCap);
    const total = Math.min(sum, totalCap);
    return { multiplier: 1 + total, sum, total, totalCapped: sum > totalCap, items };
}

/** 裝備來源的輸入：把已穿戴的裝備（applyEquipBonuses 規則）合入後，取各屬性的增量總和。 */
export function equipmentGainOf(items: readonly Readonly<EquipModifierItem>[]): number {
    const merged = applyEquipBonuses({}, items);
    return Object.values(merged).reduce<number>((acc, value) => acc + finiteOrZero(value), 0);
}

/** 預覽開關：只有預覽建置且網址帶 ?troopCommand=1 才開，預設關。preview 由呼叫端傳入（PREVIEW）。 */
export function troopCommandEnabled(preview: boolean, search: string | null | undefined): boolean {
    if (!preview) return false;
    return /[?&]troopCommand=1(&|$)/.test(search ?? '');
}

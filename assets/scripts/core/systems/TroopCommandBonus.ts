// @spec-source → 總PM 12/28「安全修補確認與使用者裁決」：所有來源合成一個「統軍加成」，乘在小兵攻防；係數先全為 0；開關 ?troopCommand=1 預設關
/**
 * TroopCommandBonus — 統軍加成（純邏輯，不依賴 cc，不讀 session）。
 *
 * 所有來源合成一個乘數，乘在小兵攻防上。本檔只做算式，輸入是呼叫端已取得的數值：
 *   x_i        = normalizeSource(來源 i 的原始數值)，落在 0～1
 *   bonus_i    = min(cap_i, coef_i × x_i)          單項上限
 *   sum        = (Σ bonus_i) × r                    r＝能力比（c9，見下）
 *   total      = min(sum, totalCap)                 總上限
 *   multiplier = 1 + total
 *
 * 能力比 r（c9）：r＝(str＋int＋lea)／abilityBase，養成加成乘在武將自己的能力上。
 * abilityBase 缺值或為 0 時 r 恰為 1（舊算式）；abilityBase 取自資料檔（273 位史實武將中位數 204，暫定）。
 *
 * 所有常數（表格、除數、上限、係數、能力比基準）都在 assets/resources/data/troop-command.provisional.json，本檔不寫死數字。
 * 資料檔目前是 c9 方向的暫定值（學府、官階、裝備、名聲、奧義、戰功各係數 1，單項上限 0.5，總上限 3.0，精力係數 0）。
 * 開關關閉時本檔不會被呼叫，戰場乘數恰為 1。戰場端的輸入組裝與排除規則見 battle/shared/TroopCommandInputs.ts。
 *
 * 負值、NaN、缺值一律視為 0；係數、上限、除數若為負或非有限數也視為 0。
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

/** 以「原始數值 ÷ norm」正規化的來源。 */
export const TROOP_COMMAND_NUMERIC_SOURCE_IDS: readonly TroopCommandSourceId[] = [
    'stats', 'equipment', 'tactic', 'ultimate', 'family', 'item', 'network', 'mood', 'fame', 'merit', 'bloodline', 'stamina',
];

/** 以列舉表或等級範圍換成強度的來源。 */
export const TROOP_COMMAND_ENUM_SOURCE_IDS: readonly TroopCommandSourceId[] = ['academy', 'tally', 'rank', 'aptitude'];

export interface TroopCommandSourceConfig {
    /** 係數：x 為 1 時的加成量（乘數增量，0.1 = +10%） */
    coef: number;
    /** 單項上限（乘數增量） */
    cap: number;
    /** 數值來源的正規化除數：x = raw / norm。列舉型來源不用。 */
    norm?: number;
}

export interface TroopCommandConfig {
    status: string;
    /** 總上限（乘數增量） */
    totalCap: number;
    /** 能力比基準（c9，暫定）：r＝(str＋int＋lea)／abilityBase；缺值或 0 時 r＝1 */
    abilityBase?: number;
    /** 列舉表：學府等第、虎符品質 → 強度 0～1 */
    tables: {
        grade: Record<string, number>;
        quality: Record<string, number>;
    };
    /** 官階的有效範圍：min 為強度 0，max 為強度 1 */
    rank: { min: number; max: number };
    /** 虎符星級上限（強度 = star / tallyMaxStar） */
    tallyMaxStar: number;
    sources: Record<TroopCommandSourceId, TroopCommandSourceConfig>;
    /** 歷史武將（非學府學生）的學府強度；舊底版量測、暫定（1231d） */
    historical?: { academy?: { defaultStrength?: number; status?: string; source?: string; gradeCounts?: Record<string, number> } };
}

export type SixStatKey = 'str' | 'int' | 'lea' | 'luk' | 'cha' | 'pol';

/** 已取得的數值。全部可省略、可為 null；函式不會去讀存檔或戰場。 */
export interface TroopCommandInput {
    /** 學府評級：S/A/B/C */
    academyGrade?: string | null;
    /** 學府強度（0～1）：沒有評級時使用，例如歷史武將（1231d）；有評級就以評級為準 */
    academyStrength?: number | null;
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
    /** 虎符：品質（UR/SSR/SR/R）與星級 */
    tally?: { quality?: string | null; star?: number | null } | null;
    /** 出陣道具數 */
    itemCount?: number | null;
    /** 人脈關係數 */
    networkCount?: number | null;
    /** 心情（0～100） */
    mood?: number | null;
    /** 名聲（功績點） */
    fame?: number | null;
    /** 官階 */
    rank?: number | null;
    /** 戰功稱號數 */
    meritCount?: number | null;
    /** 武將能力合 str＋int＋lea（c9 能力比用）；缺值視為 0 */
    ability?: number | null;
    /** 血脈因子數 */
    bloodlineCount?: number | null;
    /** 兵種適性等級：S/A/B/C/D */
    aptitude?: string | null;
    /** 精力（0～100，即 vitality 占 maxVitality 的百分比） */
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

/** 數值除以正規化除數；除數缺值或非正數時強度為 0（不猜）。 */
function ratioOf(value: unknown, norm: number | undefined): number {
    const divisor = nonNegativeOrZero(norm);
    if (divisor === 0) return 0;
    return clamp01(finiteOrZero(value) / divisor);
}

/** 把單一來源的原始數值正規化成 0～1。除數與表格全部來自 config。 */
export function normalizeSource(
    id: TroopCommandSourceId,
    input: TroopCommandInput,
    config: TroopCommandConfig = TROOP_COMMAND_CONFIG,
): number {
    const norm = config.sources?.[id]?.norm;
    switch (id) {
        case 'academy': {
            if (input.academyGrade !== undefined && input.academyGrade !== null) return lookupStrength(config.tables.grade, input.academyGrade);
            return typeof input.academyStrength === 'number' && Number.isFinite(input.academyStrength) ? clamp01(input.academyStrength) : 0;
        }
        case 'aptitude':
            return lookupStrength(config.tables.grade, input.aptitude);
        case 'stats': {
            const stats = input.stats ?? {};
            const sum = SIX_STATS.reduce((acc, key) => acc + ratioOf(stats[key], norm), 0);
            return clamp01(sum / SIX_STATS.length);
        }
        case 'equipment':
            return ratioOf(input.equipGain, norm);
        case 'tactic':
            return ratioOf(input.tacticCount, norm);
        case 'ultimate':
            return ratioOf(input.ultimateCount, norm);
        case 'family':
            return ratioOf(input.familyCount, norm);
        case 'tally': {
            const maxStar = nonNegativeOrZero(config.tallyMaxStar);
            const star = maxStar > 0 ? clamp01(finiteOrZero(input.tally?.star) / maxStar) : 0;
            return lookupStrength(config.tables.quality, input.tally?.quality) * star;
        }
        case 'item':
            return ratioOf(input.itemCount, norm);
        case 'network':
            return ratioOf(input.networkCount, norm);
        case 'mood':
            return ratioOf(input.mood, norm);
        case 'fame':
            return ratioOf(input.fame, norm);
        case 'rank': {
            if (input.rank === null || input.rank === undefined || !Number.isFinite(input.rank)) return 0;
            const { min, max } = config.rank;
            if (!(max > min)) return 0;
            const rank = Math.min(max, Math.max(min, input.rank));
            return clamp01((rank - min) / (max - min));
        }
        case 'merit':
            return ratioOf(input.meritCount, norm);
        case 'bloodline':
            return ratioOf(input.bloodlineCount, norm);
        case 'stamina':
            return ratioOf(input.stamina, norm);
        default:
            return 0;
    }
}

/**
 * 算統軍乘數與逐項明細。config 預設為正式資料檔；測試或試係數時可傳入自訂設定。
 * 係數全為 0 或開關關閉時 multiplier 恰為 1。
 */
export function calculateTroopCommandMultiplier(
    input: TroopCommandInput | null | undefined,
    config: TroopCommandConfig = TROOP_COMMAND_CONFIG,
): TroopCommandResult {
    const src: TroopCommandInput = input ?? {};
    let sum = 0;
    const items: TroopCommandItem[] = TROOP_COMMAND_SOURCE_IDS.map((id) => {
        const cfg: Partial<TroopCommandSourceConfig> = config.sources?.[id] ?? {};
        const x = normalizeSource(id, src, config);
        const coef = nonNegativeOrZero(cfg.coef);
        const cap = nonNegativeOrZero(cfg.cap);
        const raw = coef * x;
        const bonus = Math.min(cap, raw);
        sum += bonus;
        return { id, x, coef, bonus, capped: raw > cap };
    });
    const abilityBase = nonNegativeOrZero(config.abilityBase);
    if (abilityBase > 0) sum *= nonNegativeOrZero(src.ability) / abilityBase;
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

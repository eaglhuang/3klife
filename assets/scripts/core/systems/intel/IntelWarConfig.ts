// @spec-source → 戰法場景規格書.md (doc_spec_0039)、doc_spec_0368、doc_spec_0370；戰場規格初稿 1226 第五節
/**
 * IntelWarConfig — 情報戰設定檔的形狀與檢查（純邏輯，不依賴 cc）。
 *
 * 所有數字都在 intel-war-tuning.json；程式裡不留平衡數字。資料壞掉就丟錯，不默默改變結果。
 * Unity 對照：像一個載入時會自我檢查的 ScriptableObject。
 */
import { BattleTactic, TerrainType, TroopType, Weather } from '../../../shared/CommonEnums';
import tuningJson from '../../../../resources/data/intel-war-tuning.json';

/** 一計的結局：failed 沒用成／landed 對方中計／broken 被破解／turned 被將計就計／turnFailed 將計就計失手 */
export type SchemeOutcome = 'failed' | 'landed' | 'broken' | 'turned' | 'turnFailed';
export const SCHEME_OUTCOMES: readonly SchemeOutcome[] = Object.freeze<SchemeOutcome[]>(['failed', 'landed', 'broken', 'turned', 'turnFailed']);

/** 可用的計：六種場景戰法，順序固定（重演時挑計的順序不能變） */
export type SchemeId = Exclude<BattleTactic, BattleTactic.Normal>;
export const SCHEME_IDS: readonly SchemeId[] = Object.freeze<SchemeId[]>([
    BattleTactic.AmbushAttack, BattleTactic.NightRaid, BattleTactic.RockSlide,
    BattleTactic.FloodAttack, BattleTactic.FireAttack, BattleTactic.Siege,
]);

/** 計的短名翻譯鍵 */
export const SCHEME_NAME_KEYS: Readonly<Record<SchemeId, string>> = Object.freeze({
    [BattleTactic.AmbushAttack]: 'intelwar.scheme.ambush',
    [BattleTactic.NightRaid]: 'intelwar.scheme.nightRaid',
    [BattleTactic.RockSlide]: 'intelwar.scheme.rockSlide',
    [BattleTactic.FloodAttack]: 'intelwar.scheme.flood',
    [BattleTactic.FireAttack]: 'intelwar.scheme.fire',
    [BattleTactic.Siege]: 'intelwar.scheme.siege',
});

type Factors<K extends string> = Readonly<Partial<Record<K, number>>>;

export interface SchemeTuning {
    /** 這一計比一般計難（正）或容易（負）多少智力 */
    readonly thresholdOffset: number;
    readonly intelRequired: number;
    readonly attackerOnly: boolean;
    /** 戰場上至少要有其中一種地形；空陣列＝哪裡都能用 */
    readonly requiredTerrains: readonly TerrainType[];
    /** 以下倍率沒列到的一律當 1 */
    readonly weather: Factors<Weather>;
    readonly terrain: Factors<TerrainType>;
    readonly ownTroop: Factors<TroopType>;
    readonly foeTroop: Factors<TroopType>;
}

export interface IntelWarTuning {
    readonly version: number;
    readonly world: { readonly basePercentile: number; readonly fallbackBase: number; readonly fallbackMedian: number; readonly opponentWeight: number };
    readonly success: { readonly baseRate: number; readonly ratePerPoint: number; readonly maxRate: number; readonly belowThresholdRate: number };
    readonly detect: {
        readonly baseRate: number; readonly ratePerIntDiff: number; readonly ratePerIntel: number;
        readonly intelCap: number; readonly minRate: number; readonly maxRate: number;
    };
    readonly counter: {
        readonly baseRate: number; readonly ratePerIntDiff: number; readonly minRate: number; readonly maxRate: number;
        /** 將計就計成功時，用計的一方吃到幾成效果 */
        readonly successStrength: number;
        /** 將計就計失手時，識破的一方吃到幾成效果 */
        readonly failStrength: number;
        /** 自動應對：用雙方主將智力估的成功率到這個數才會將計就計，否則求穩破解 */
        readonly autoTurnMinRate: number;
    };
    readonly misuse: { readonly opponentMoraleDelta: number };
    readonly limits: { readonly maxSchemesPerSide: number; readonly spentOutcomes: readonly SchemeOutcome[] };
    /** 地形乘兵種的倍率上下限；天氣另外乘，才不會被上限吃掉 */
    readonly strength: { readonly min: number; readonly max: number };
    readonly pick: { readonly nearBestRatio: number; readonly minScore: number };
    readonly warning: { readonly vagueIntel: number; readonly exactIntel: number; readonly confidentRate: number };
    readonly schemes: Readonly<Record<SchemeId, SchemeTuning>>;
}

function fail(what: string): never {
    throw new Error(`[intel-war-tuning] ${what}`);
}

function num(section: string, obj: Record<string, unknown>, key: string, min: number, max: number): void {
    const v = obj[key];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail(`${section}.${key} 應為 ${min}～${max} 的數字`);
}

function section(raw: Record<string, unknown>, key: string): Record<string, unknown> {
    const v = raw[key];
    if (!v || typeof v !== 'object' || Array.isArray(v)) return fail(`缺 ${key}`);
    return v as Record<string, unknown>;
}

function factors(where: string, raw: Record<string, unknown>, key: string, allowed: readonly string[]): void {
    const table = section(raw, key);
    for (const code of Object.keys(table)) {
        if (allowed.indexOf(code) < 0) fail(`${where}.${key} 不認得 ${code}`);
        num(`${where}.${key}`, table, code, 0, 10);
    }
}

/** 檢查設定；通過就原樣回傳（不改寫、不補值） */
export function validateIntelWarTuning(raw: unknown): IntelWarTuning {
    if (!raw || typeof raw !== 'object') return fail('不是物件');
    const root = raw as Record<string, unknown>;
    if (!Number.isInteger(root.version)) fail('缺 version');

    const world = section(root, 'world');
    num('world', world, 'basePercentile', 1, 100);
    num('world', world, 'fallbackBase', 0, 1000);
    num('world', world, 'fallbackMedian', 0, 1000);
    num('world', world, 'opponentWeight', 0, 1);

    const success = section(root, 'success');
    for (const k of ['baseRate', 'ratePerPoint', 'maxRate', 'belowThresholdRate']) num('success', success, k, 0, 1);
    if ((success.belowThresholdRate as number) > (success.baseRate as number)) fail('不到門檻的成功率不可高於剛達標');
    if ((success.baseRate as number) > (success.maxRate as number)) fail('success.baseRate 不可高於 maxRate');

    const detect = section(root, 'detect');
    for (const k of ['baseRate', 'ratePerIntDiff', 'ratePerIntel', 'minRate', 'maxRate']) num('detect', detect, k, 0, 1);
    num('detect', detect, 'intelCap', 0, 1000);
    if ((detect.minRate as number) > (detect.maxRate as number)) fail('detect.minRate 不可高於 maxRate');

    const counter = section(root, 'counter');
    for (const k of ['baseRate', 'ratePerIntDiff', 'minRate', 'maxRate', 'successStrength', 'failStrength', 'autoTurnMinRate']) num('counter', counter, k, 0, 1);
    if ((counter.minRate as number) > (counter.maxRate as number)) fail('counter.minRate 不可高於 maxRate');

    num('misuse', section(root, 'misuse'), 'opponentMoraleDelta', 0, 100);

    const limits = section(root, 'limits');
    num('limits', limits, 'maxSchemesPerSide', 0, SCHEME_IDS.length);
    if (!Number.isInteger(limits.maxSchemesPerSide)) fail('limits.maxSchemesPerSide 應為整數');
    const spent = limits.spentOutcomes;
    if (!Array.isArray(spent) || spent.some((o) => SCHEME_OUTCOMES.indexOf(o as SchemeOutcome) < 0)) fail('limits.spentOutcomes 不合法');
    if ((spent as string[]).indexOf('failed') < 0) fail('用計失敗後這一計必須作廢，spentOutcomes 要含 failed');

    // 任何一邊變成必成或必敗，「不可能出現的結局出現了」就等於證明對方有軍師
    const chances: [string, Record<string, unknown>, string[]][] = [
        ['success', success, ['belowThresholdRate', 'maxRate']], ['detect', detect, ['minRate', 'maxRate']], ['counter', counter, ['minRate', 'maxRate']],
    ];
    for (const [name, obj, keys] of chances) {
        for (const k of keys) if (!((obj[k] as number) > 0 && (obj[k] as number) < 1)) fail(`${name}.${k} 要大於 0 且小於 1，否則單場就能推出對方有軍師`);
    }

    const strength = section(root, 'strength');
    num('strength', strength, 'min', 0, 10);
    num('strength', strength, 'max', 0, 10);
    if ((strength.min as number) > (strength.max as number)) fail('strength.min 不可高於 max');

    const pick = section(root, 'pick');
    num('pick', pick, 'nearBestRatio', 0, 1);
    num('pick', pick, 'minScore', 0, 10);

    const warning = section(root, 'warning');
    num('warning', warning, 'vagueIntel', 0, 1000);
    num('warning', warning, 'exactIntel', 0, 1000);
    num('warning', warning, 'confidentRate', 0, 1);
    if ((warning.vagueIntel as number) > (warning.exactIntel as number)) fail('warning.vagueIntel 不可高於 exactIntel');

    const schemes = section(root, 'schemes');
    const terrains = Object.values(TerrainType) as string[];
    for (const id of Object.keys(schemes)) if (SCHEME_IDS.indexOf(id as SchemeId) < 0) fail(`不認得的計 ${id}`);
    for (const id of SCHEME_IDS) {
        const s = section(schemes, id);
        const where = `schemes.${id}`;
        num(where, s, 'thresholdOffset', -100, 100);
        num(where, s, 'intelRequired', 0, 1000);
        if (typeof s.attackerOnly !== 'boolean') fail(`${where}.attackerOnly 應為 true 或 false`);
        const required = s.requiredTerrains;
        if (!Array.isArray(required) || required.some((t) => terrains.indexOf(t as string) < 0)) fail(`${where}.requiredTerrains 不合法`);
        factors(where, s, 'weather', Object.values(Weather));
        factors(where, s, 'terrain', terrains);
        factors(where, s, 'ownTroop', Object.values(TroopType));
        factors(where, s, 'foeTroop', Object.values(TroopType));
    }
    return raw as IntelWarTuning;
}

let cached: IntelWarTuning | null = null;

/** 讀 intel-war-tuning.json（快取） */
export function loadIntelWarTuning(): IntelWarTuning {
    if (!cached) cached = validateIntelWarTuning(tuningJson);
    return cached;
}

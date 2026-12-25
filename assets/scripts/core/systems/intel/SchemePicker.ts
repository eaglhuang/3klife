// @spec-source → 戰法場景規格書.md (doc_spec_0039) B-3；戰場規格初稿 1226 第五節 ⑥
/**
 * SchemePicker — 依天氣、地形、兵種挑計（純邏輯，敵我用同一套）。
 *
 * 挑計只看戰場上看得到的東西與自己的情報，刻意不看任何一方的智力或軍師，
 * 所以「對方打算用什麼計」這件事不會洩漏對方有沒有軍師。
 */
import { TerrainType, TroopType, Weather, type TerrainGrid } from '../../../shared/CommonEnums';
import { SCHEME_IDS, type IntelWarTuning, type SchemeId } from './IntelWarConfig';
import type { IntelWarRoll } from './IntelWarRng';

export type SideId = 'ally' | 'foe';
export type Counts<K extends string> = Readonly<Partial<Record<K, number>>>;

export interface BattlefieldView {
    readonly weather: Weather;
    /** 各地形的格數 */
    readonly terrain: Counts<TerrainType>;
    readonly attacker: SideId;
    /** 雙方各兵種的隊數 */
    readonly troops: Readonly<Record<SideId, Counts<TroopType>>>;
}

export type SchemeBlock = 'unknown-scheme' | 'spent' | 'limit' | 'attacker-only' | 'terrain' | 'intel';

export interface SchemeCandidate {
    readonly scheme: SchemeId;
    readonly strength: number;
}

export function otherSide(side: SideId): SideId {
    return side === 'ally' ? 'foe' : 'ally';
}

/** 把關卡的地形格轉成格數 */
export function terrainCountsOf(grid: TerrainGrid): Partial<Record<TerrainType, number>> {
    const out: Partial<Record<TerrainType, number>> = {};
    for (const row of grid) for (const cell of row) out[cell] = (out[cell] ?? 0) + 1;
    return out;
}

/** 依占比加權的平均倍率；沒列到的種類當 1，完全沒資料也當 1 */
function weightedFactor(counts: Counts<string>, factors: Counts<string>): number {
    let total = 0;
    let sum = 0;
    // 固定排序再加總：浮點加法的順序會影響最後一位，不能跟著呼叫端的欄位順序跑
    for (const key of Object.keys(counts).sort()) {
        const n = counts[key] ?? 0;
        if (!Number.isFinite(n) || n < 0) throw new Error(`[IntelWar] ${key} 的數量不合法：${n}`);
        total += n;
        sum += n * (factors[key] ?? 1);
    }
    return total > 0 ? sum / total : 1;
}

function assertCounts(name: string, counts: Counts<string>, allowed: readonly string[]): void {
    if (!counts || typeof counts !== 'object') throw new Error(`[IntelWar] 缺${name}`);
    for (const key of Object.keys(counts)) {
        if (allowed.indexOf(key) < 0) throw new Error(`[IntelWar] 不認得的${name}：${key}`);
        const n = counts[key] ?? 0;
        if (!Number.isFinite(n) || n < 0) throw new Error(`[IntelWar] ${name} ${key} 的數量不合法`);
    }
}

/** 代碼打錯就丟錯，不默默當成沒有加成（舊的小寫天氣碼請先用 normalizeWeather 轉） */
export function assertField(field: BattlefieldView): void {
    if ((Object.values(Weather) as string[]).indexOf(field.weather) < 0) throw new Error(`[IntelWar] 不認得的天氣：${String(field.weather)}`);
    if (field.attacker !== 'ally' && field.attacker !== 'foe') throw new Error(`[IntelWar] 不認得的攻方：${String(field.attacker)}`);
    assertCounts('地形', field.terrain, Object.values(TerrainType));
    for (const side of ['ally', 'foe'] as const) assertCounts('兵種', field.troops[side], Object.values(TroopType));
}

/** 檢查同一場先前的用計紀錄；壞資料會繞過「每方幾計」的限制 */
export function assertUsage(used: number, spent: readonly SchemeId[]): void {
    if (!Number.isInteger(used) || used < 0) throw new Error(`[IntelWar] 已用計數不合法：${String(used)}`);
    if (!Array.isArray(spent) || spent.length > used || spent.some((s) => SCHEME_IDS.indexOf(s) < 0)) throw new Error('[IntelWar] 作廢清單不合法');
}

/** 這一計此時此地的效果倍率（1＝一般）：地形乘兵種先套上下限，再乘天氣剋計 */
export function schemeStrength(scheme: SchemeId, side: SideId, field: BattlefieldView, tuning: IntelWarTuning): number {
    const s = tuning.schemes[scheme];
    const ground = weightedFactor(field.terrain, s.terrain)
        * weightedFactor(field.troops[side], s.ownTroop)
        * weightedFactor(field.troops[otherSide(side)], s.foeTroop);
    return Math.min(tuning.strength.max, Math.max(tuning.strength.min, ground)) * (s.weather[field.weather] ?? 1);
}

/** 這一計為什麼不能用；可以用回傳 null。只看自己的條件，不看對手智力 */
export function schemeBlockOf(
    scheme: SchemeId, side: SideId, field: BattlefieldView, ownIntel: number, used: number, spent: readonly SchemeId[], tuning: IntelWarTuning,
): SchemeBlock | null {
    const s = SCHEME_IDS.indexOf(scheme) >= 0 ? tuning.schemes[scheme] : undefined;
    if (!s) return 'unknown-scheme';
    if (spent.indexOf(scheme) >= 0) return 'spent';
    if (used >= tuning.limits.maxSchemesPerSide) return 'limit';
    if (s.attackerOnly && field.attacker !== side) return 'attacker-only';
    if (s.requiredTerrains.length > 0 && !s.requiredTerrains.some((t) => (field.terrain[t] ?? 0) > 0)) return 'terrain';
    if (!(ownIntel >= s.intelRequired)) return 'intel';
    return null;
}

/** 現在能用的計，照 SCHEME_IDS 的固定順序 */
export function listSchemes(
    side: SideId, field: BattlefieldView, ownIntel: number, used: number, spent: readonly SchemeId[], tuning: IntelWarTuning,
): SchemeCandidate[] {
    return SCHEME_IDS
        .filter((scheme) => schemeBlockOf(scheme, side, field, ownIntel, used, spent, tuning) === null)
        .map((scheme) => ({ scheme, strength: schemeStrength(scheme, side, field, tuning) }));
}

/** 從最好的幾計裡依效果加權抽一計；都太差就不用計（回傳 null） */
export function pickScheme(candidates: readonly SchemeCandidate[], roll: number, tuning: IntelWarTuning): SchemeId | null {
    let best = 0;
    for (const c of candidates) best = Math.max(best, c.strength);
    const pool = candidates.filter((c) => c.strength > 0 && c.strength >= tuning.pick.minScore && c.strength >= best * tuning.pick.nearBestRatio);
    if (pool.length === 0) return null;
    let total = 0;
    for (const c of pool) total += c.strength;
    let left = roll * total;
    for (const c of pool) {
        left -= c.strength;
        if (left < 0) return c.scheme;
    }
    return pool[pool.length - 1].scheme;
}

/** 某一方自動挑計；label 固定，提醒與正式判定會挑到同一計 */
export function planScheme(
    side: SideId, field: BattlefieldView, ownIntel: number, used: number, spent: readonly SchemeId[], tuning: IntelWarTuning, rollOf: IntelWarRoll,
): SchemeId | null {
    return pickScheme(listSchemes(side, field, ownIntel, used, spent, tuning), rollOf(`${side}.${used}.pick`), tuning);
}

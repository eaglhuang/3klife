// @spec-source → 學府深度稽核 12/12 第 3 項「出身開局天賦」；PROG-2-12038
/**
 * AcademyOriginTalent — 學府出身開局天賦（純邏輯，不依賴 cc，尚未接畫面、未接入學流程）。
 *
 * 出身（childOrigin：biological／orphan／reborn）各帶一個小幅天賦：
 * - 開局五維加減（三種合計都只有 +3，換出身只是偏向不同維度，不改勝負）。
 * - perks：因子過關率加成、傳承爆發機率加成、技能提示數，只回傳數字，由接線端決定怎麼用。
 * - 缺值或無法辨識的出身視為沒有天賦，原樣回傳。
 * - 數值全在 academy-origin-talents.json，不動評級門檻與訓練數值。
 *
 * 接線（flowguard）：入學建立快照前呼叫 applyOriginTalent(initialStats, childOrigin)，
 * 把回傳的 stats 當 initialStats；perks 視需要交給因子過關與傳承爆發計算。
 *
 * Unity 對照：像開局時套一張只讀的職業起手加成表。
 */
import rawConfig from '../../../../resources/data/academy-origin-talents.json';
import { ACADEMY_STAT_CAP, ACADEMY_STAT_KEYS, type AcademyStatKey } from './AcademyTypes';

export interface AcademyOriginPerks {
    /** 傳承因子過關率加成（百分點） */
    readonly factorPassPctBonus: number;
    /** 傳承爆發機率加成（百分點） */
    readonly legacyBurstPctBonus: number;
    /** 額外技能提示數 */
    readonly skillHintCount: number;
}

export interface AcademyOriginTalentDef {
    readonly nameKey: string;
    readonly descKey: string;
    readonly statDelta: Readonly<Record<AcademyStatKey, number>>;
    readonly perks: AcademyOriginPerks;
}

export interface AcademyOriginTalentConfig {
    readonly schemaVersion: number;
    readonly enabled: boolean;
    readonly maxTotalStatDelta: number;
    readonly perkCaps: AcademyOriginPerks;
    readonly origins: Readonly<Record<string, AcademyOriginTalentDef>>;
}

export const ACADEMY_ORIGIN_TALENT_CONFIG = rawConfig as unknown as AcademyOriginTalentConfig;

export const NO_ORIGIN_PERKS: AcademyOriginPerks = { factorPassPctBonus: 0, legacyBurstPctBonus: 0, skillHintCount: 0 };

export interface AcademyOriginTalentResult {
    /** 套用天賦後的開局五維（新物件，不改傳入值） */
    readonly stats: Record<AcademyStatKey, number>;
    readonly perks: AcademyOriginPerks;
    /** 命中的出身 id；無天賦為 null（畫面可用 ACADEMY_ORIGIN_TALENT_CONFIG.origins[id] 取名稱鍵） */
    readonly originId: string | null;
}

/** 取出身天賦定義；未啟用、缺值、無法辨識回 null */
export function getOriginTalent(origin: unknown, config: AcademyOriginTalentConfig = ACADEMY_ORIGIN_TALENT_CONFIG): AcademyOriginTalentDef | null {
    if (!config.enabled || typeof origin !== 'string') return null;
    return Object.prototype.hasOwnProperty.call(config.origins, origin) ? config.origins[origin] : null;
}

function clampPerk(v: number, cap: number | undefined): number {
    return Math.max(0, Math.min(Number.isFinite(cap) ? (cap as number) : 0, Number.isFinite(v) ? v : 0));
}

/** 開局五維套用出身天賦；無天賦時回傳原值的複本與零加成 */
export function applyOriginTalent(
    stats: Readonly<Record<AcademyStatKey, number>>,
    origin: unknown,
    config: AcademyOriginTalentConfig = ACADEMY_ORIGIN_TALENT_CONFIG,
): AcademyOriginTalentResult {
    const out = {} as Record<AcademyStatKey, number>;
    for (const k of ACADEMY_STAT_KEYS) out[k] = stats[k];
    const def = getOriginTalent(origin, config);
    if (!def) return { stats: out, perks: NO_ORIGIN_PERKS, originId: null };
    // 執行期強制 maxTotalStatDelta：正向加成合計超過上限時，依五維順序截斷
    let budget = Number.isFinite(config.maxTotalStatDelta) ? Math.max(0, config.maxTotalStatDelta) : Infinity;
    for (const k of ACADEMY_STAT_KEYS) {
        let delta = def.statDelta[k] ?? 0;
        if (delta > 0) { delta = Math.min(delta, budget); budget -= delta; }
        out[k] = Math.max(0, Math.min(ACADEMY_STAT_CAP, stats[k] + delta));
    }
    // perkCaps 缺值：視為不給加成（0），不讓 JSON 缺欄位變成無上限
    const caps = config.perkCaps ?? NO_ORIGIN_PERKS;
    return {
        stats: out,
        perks: {
            factorPassPctBonus: clampPerk(def.perks.factorPassPctBonus, caps.factorPassPctBonus),
            legacyBurstPctBonus: clampPerk(def.perks.legacyBurstPctBonus, caps.legacyBurstPctBonus),
            skillHintCount: clampPerk(def.perks.skillHintCount, caps.skillHintCount),
        },
        originId: origin as string,
    };
}

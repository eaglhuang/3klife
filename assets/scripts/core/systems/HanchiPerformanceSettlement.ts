// @spec-source → 荷池才藝會與全國才女大會.md (doc_spec_1685) §7；數值＝總PM 12/27 暫定
/**
 * HanchiPerformanceSettlement — 荷池才藝會／全國才女大會的表演獎勵結算（純函式，不依賴 cc、不寫存檔）。
 *
 * - 參賽者限成年（AdultGate；年齡不明不放行）。
 * - 季賽：魁首全屬性 +8、表演者 +3（百分制）；同一季兩者只拿高的（已拿表演者再奪魁只補差額）。
 * - 全國魁首：另算、不佔每年上限；每人一生一次，不逐年累加。
 * - 每年季賽加成總和上限 96（實力值）；全國魁首不在其中。
 * - 百分制名將逐項封頂在戰鬥值上限；大數值層照存，戰場由 StatLayers 截在 362。
 *
 * 尚未接入任何入口：才藝會的報名／比賽流程與 HanchiRewardRecord 的存檔欄位都還沒有。
 */
import rulesJson from '../../../resources/data/lotus-talent-fair.provisional.json';
import { isAdultAge } from './AdultGate';
import {
    addPercentBonus, BATTLE_STAT_CAP, LAYERED_STAT_KEYS, percentToPower, POWER_PER_BATTLE_STAT, powerStatOf, statLayerOf,
    type LayeredStatKey,
} from './StatLayers';

export type HanchiSeasonTier = 'performer' | 'champion';

export type HanchiResult =
    | { readonly kind: 'season'; readonly year: number; readonly season: number; readonly tier: HanchiSeasonTier }
    | { readonly kind: 'national'; readonly year: number };

/** 每位參賽者要保存的領取紀錄 */
export interface HanchiRewardRecord {
    /** 下面兩欄所屬的年份 */
    readonly year: number;
    /** 當年各季（1～4）已結算的檔次 */
    readonly seasons: Readonly<Partial<Record<number, HanchiSeasonTier>>>;
    /** 當年季賽已加的實力值（不含全國魁首） */
    readonly yearPower: number;
    /** 全國魁首獎勵已算過（跨年保留） */
    readonly nationalAwarded: boolean;
}

export type HanchiRefusal = 'not_adult' | 'invalid' | 'past_year' | 'already_settled';

export interface HanchiStatRow {
    readonly key: LayeredStatKey;
    readonly before: number;
    readonly after: number;
}

export interface HanchiSettlement<T> {
    readonly general: T;
    readonly record: HanchiRewardRecord;
    /** 本次實際加的實力值（季賽受年上限，0＝今年已滿） */
    readonly power: number;
    /** 五維加成前後的實力值（畫面演「全屬性往上跳」用） */
    readonly rows: readonly HanchiStatRow[];
}

export const HANCHI_YEAR_POWER_CAP: number = rulesJson.hanchiPerformance.yearPowerCap;

const seasonPower = (tier: HanchiSeasonTier): number => percentToPower(tier === 'champion'
    ? rulesJson.hanchiPerformance.championAllStatBonus
    : rulesJson.hanchiPerformance.participantAllStatBonus);

export function settleHanchiPerformance<T extends object>(
    general: T, age: unknown, record: HanchiRewardRecord | undefined, result: HanchiResult,
): HanchiSettlement<T> | { readonly refused: HanchiRefusal } {
    if (!isAdultAge(age)) return { refused: 'not_adult' };
    if (!Number.isInteger(result.year)) return { refused: 'invalid' };
    if (record && result.year < record.year) return { refused: 'past_year' };
    const current: HanchiRewardRecord = record?.year === result.year ? record
        : { year: result.year, seasons: {}, yearPower: 0, nationalAwarded: record?.nationalAwarded ?? false };

    let power: number;
    let next: HanchiRewardRecord;
    if (result.kind === 'national') {
        if (current.nationalAwarded) return { refused: 'already_settled' };
        power = percentToPower(rulesJson.nationalContest.championAllStatBonus);
        next = { ...current, nationalAwarded: true };
    } else {
        if (![1, 2, 3, 4].includes(result.season)) return { refused: 'invalid' };
        const held = current.seasons[result.season];
        const want = seasonPower(result.tier) - (held ? seasonPower(held) : 0);
        if (want <= 0) return { refused: 'already_settled' };
        power = Math.max(0, Math.min(want, HANCHI_YEAR_POWER_CAP - current.yearPower));
        next = {
            ...current,
            seasons: { ...current.seasons, [result.season]: result.tier },
            yearPower: current.yearPower + power,
        };
    }

    const percentCap = statLayerOf(general) === 'percent' ? BATTLE_STAT_CAP : undefined;
    const after = LAYERED_STAT_KEYS.reduce<T>(
        (g, key) => addPercentBonus(g, key, power / POWER_PER_BATTLE_STAT, percentCap), general);
    return {
        general: after,
        record: next,
        power,
        rows: LAYERED_STAT_KEYS.map((key) => ({ key, before: powerStatOf(general, key) ?? 0, after: powerStatOf(after, key) ?? 0 })),
    };
}

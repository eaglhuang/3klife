/**
 * CoalitionWar — 反制聯盟 A 案草稿（純函式，沒有任何呼叫端；裁定後才接）。
 * 聯盟期間：成員對玩家每年可多宣戰、交情再好也至少有基本次數；成員彼此停戰；同一季來攻的家數有上限。
 * 沿用不動：第一年不來、新手緩衝、不連兩季、和玩家結盟的不加入。
 */
import data from '../../../resources/data/coalition-war.provisional.json';
import { playerWarCap, playerWarHistory, playerWarQuiet, seasonYearOf, type PlayerWarInput } from '../../shared/lords/PlayerWarPace';

export interface CoalitionWarTuning {
    readonly extraWarsPerYear: number;
    readonly minWarsPerYear: number;
    readonly maxAttackersPerSeason: number;
    readonly memberTruce: boolean;
}

export const COALITION_WAR_TUNING: CoalitionWarTuning = data;

export function coalitionMembers(lords: readonly { readonly id: string; readonly fallen?: boolean; readonly allied?: boolean }[]): string[] {
    return lords.filter((l) => !l.fallen && !l.allied).map((l) => l.id);
}

export function coalitionWarCap(relation: number, allied: boolean, tuning = COALITION_WAR_TUNING): number {
    if (allied) return 0;
    return Math.max(tuning.minWarsPerYear, playerWarCap(relation, false) + tuning.extraWarsPerYear);
}

export function coalitionWarOpen(input: PlayerWarInput, attackersThisSeason: number, tuning = COALITION_WAR_TUNING): boolean {
    if (seasonYearOf(input.season) === 0 || playerWarQuiet(input)) return false;
    if (attackersThisSeason >= tuning.maxAttackersPerSeason) return false;
    const { lastStart, thisYear } = playerWarHistory(input.wars, input.lordId, input.season);
    if (lastStart !== undefined && lastStart >= input.season - 1) return false;
    return thisYear < coalitionWarCap(input.relation, input.allied, tuning);
}

export function coalitionTruce(a: string, b: string, members: ReadonlySet<string>, tuning = COALITION_WAR_TUNING): boolean {
    return tuning.memberTruce && members.has(a) && members.has(b);
}

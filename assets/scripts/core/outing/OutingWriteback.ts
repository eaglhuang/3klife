/**
 * OutingWriteback — 出巡結果寫回州郡數值＋冷落的州（PROG-2-12586，純邏輯，不 import 'cc'）
 *
 * 規則（混合版定案 1220）：
 * - 民心／治安／糧產 ±1～5、好感 ±1～3；每州每季累計 ±10；結果夾 0～100。
 * - 本季已寫入量（seasonApplied）由呼叫端傳入；民心的實際累計存在 CityEconomyState.outingSeason（見 CityEconomy.applyOutingMoraleToEconomy）。
 * - 冷落的州：多季無人去、且現有民心或治安偏低 → 下滑與敵將更難，全部由現有地圖值推導。
 */
import { regionRewardOf } from './OutingRegionEvents';

export type ProvinceStat = 'morale' | 'security' | 'grain' | 'favor';
export type StatValues = Record<ProvinceStat, number>;
export type StatDelta = Partial<Record<ProvinceStat, number>>;

export const STAT_STEP_MAX: Record<ProvinceStat, number> = { morale: 5, security: 5, grain: 5, favor: 3 };
export const SEASON_CAP = 10;
export const NEGLECT_SEASONS = 3;
export const NEGLECT_LOW_VALUE = 40;

function clamp(v: number, lo: number, hi: number): number { return v < lo ? lo : v > hi ? hi : v; }

/** 單次出巡的變動量先夾進單項範圍 */
export function clampStep(stat: ProvinceStat, delta: number): number {
    const m = STAT_STEP_MAX[stat];
    return clamp(Math.trunc(delta), -m, m);
}

export interface WritebackResult {
    values: StatValues;
    /** 實際寫入量（含被每季上限截掉後） */
    applied: StatDelta;
    /** 本季累計（加上傳入的 seasonApplied） */
    seasonTotal: StatDelta;
}

/** 寫回：單項夾範圍、每州每季累計上限 ±10、結果夾 0～100；不改傳入物件 */
export function applyWriteback(values: StatValues, delta: StatDelta, seasonApplied: StatDelta = {}): WritebackResult {
    const out: StatValues = { ...values };
    const applied: StatDelta = {};
    const seasonTotal: StatDelta = { ...seasonApplied };
    for (const stat of Object.keys(delta) as ProvinceStat[]) {
        const want = clampStep(stat, delta[stat] ?? 0);
        const used = seasonApplied[stat] ?? 0;
        const room = want >= 0 ? SEASON_CAP - used : -SEASON_CAP - used;
        const step = want >= 0 ? Math.min(want, Math.max(0, room)) : Math.max(want, Math.min(0, room));
        const next = clamp(values[stat] + step, 0, 100);
        applied[stat] = next - values[stat];
        out[stat] = next;
        seasonTotal[stat] = used + (applied[stat] as number);
    }
    return { values: out, applied, seasonTotal };
}

/** 路上事件民心：中 +1、大 +1（大另有特別演出）、小 0（小只演出不給東西） */
export const EVENT_MORALE_BY_REWARD: Record<'小' | '中' | '大', number> = { '小': 0, '中': 1, '大': 1 };
/** 一趟事件民心合計上限（與整趟民心共用每季 ±10 上限，見 applyWriteback） */
export const EVENT_MORALE_CAP = 1;

/** 成功的事件裡有沒有大／小級距（只給演出用，不入帳；一趟可能多次，只記有無） */
export function eventHighlightOf(log: ReadonlyArray<{ cardId: string; optionKey: string; success: boolean }>): { big: boolean; small: boolean } {
    let big = false;
    let small = false;
    for (const l of log) {
        if (!l.success) continue;
        const g = regionRewardOf(l.cardId, l.optionKey);
        if (g === '大') big = true;
        if (g === '小') small = true;
    }
    return { big, small };
}

/** 一趟路上事件的民心合計：只計成功的選項；由各段紀錄（卡＋選項）決定，可重算 */
export function eventMoraleOf(log: ReadonlyArray<{ cardId: string; optionKey: string; success: boolean }>): number {
    let sum = 0;
    for (const l of log) {
        if (!l.success) continue;
        const g = regionRewardOf(l.cardId, l.optionKey);
        if (g) sum += EVENT_MORALE_BY_REWARD[g];
    }
    return Math.min(EVENT_MORALE_CAP, sum);
}

export interface NeglectInfo { neglected: boolean; seasonsAway: number; moraleDrift: number; securityDrift: number; harderEnemy: boolean }

/** 冷落的州：多季無人去、且民心或治安偏低（皆由既有地圖值與既有出巡紀錄推導） */
export function neglectInfo(values: StatValues, seasonsSinceLastOuting: number): NeglectInfo {
    const away = Math.max(0, Math.trunc(seasonsSinceLastOuting));
    const low = values.morale < NEGLECT_LOW_VALUE || values.security < NEGLECT_LOW_VALUE;
    const neglected = away >= NEGLECT_SEASONS && low;
    return {
        neglected, seasonsAway: away,
        moraleDrift: neglected ? -2 : 0,
        securityDrift: neglected ? -2 : 0,
        harderEnemy: neglected,
    };
}

/**
 * 一趟出巡的結果換成州郡變動量（再交給 applyWriteback 套每季上限）。
 * 滿分：民心+3、治安+2、好感+1；過半：民心+1；全敗：民心-1。遠途倍率向下取整後仍受單項上限約束。
 * 數值為草案，待 PM 裁。
 */
export function resultToDelta(wins: number, stages: number, rewardMult: number, perfect: boolean): StatDelta {
    if (stages <= 0) return {};
    const mult = Math.max(1, rewardMult);
    const scale = (n: number) => Math.floor(n * mult);
    if (perfect) return { morale: scale(3), security: scale(2), favor: scale(1) };
    if (wins * 2 > stages) return { morale: scale(1) };
    if (wins === 0) return { morale: -1 };
    return {};
}

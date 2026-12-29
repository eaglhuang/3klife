// @spec-source → v67 預做：奇怪點計算（總PM 2026-12-29 03:28 派工；純邏輯，不接畫面、不加存檔欄位）
/**
 * 規則：
 * - 同一個破綻只算一次。
 * - 點數達門檻進第 1～5 階段；集滿 clearPoints 破關。
 * - 每個階段多開放幾個會掉碎片的系統，往上累加；最後一階全部開放。
 * 已找到的破綻由呼叫端傳入，本檔不存狀態、不抽亂數。
 */
import cfgJson from '../../../resources/data/oddity-points.provisional.json';

export interface OddityConfig {
    readonly stageThresholds: readonly number[];
    readonly clearPoints: number;
    readonly pointsPerFlaw: number;
    readonly stageSystems: readonly (readonly string[])[];
}

export const ODDITY_CONFIG = cfgJson as unknown as OddityConfig;

/** 「所有系統」的代號 */
export const ODDITY_ALL_SYSTEMS = 'all';

export interface OddityFlaw {
    readonly id: string;
    /** 個別點數；沒給就用 pointsPerFlaw */
    readonly points?: number;
}

export interface OddityProgress {
    readonly points: number;
    /** 1 起算 */
    readonly stage: number;
    readonly cleared: boolean;
    /** 距離下一階段還差幾點；已在最後一階則是距離破關，破關後為 0 */
    readonly toNext: number;
}

/** 同一破綻只算一次；沒有 id 或點數不是正整數的不算 */
export function oddityPointsOf(found: readonly OddityFlaw[], cfg: OddityConfig = ODDITY_CONFIG): number {
    const seen = new Set<string>();
    let points = 0;
    for (const flaw of found) {
        const worth = flaw.points ?? cfg.pointsPerFlaw;
        if (!flaw.id || seen.has(flaw.id) || !Number.isInteger(worth) || worth <= 0) continue;
        seen.add(flaw.id);
        points += worth;
    }
    return points;
}

export function oddityProgress(found: readonly OddityFlaw[], cfg: OddityConfig = ODDITY_CONFIG): OddityProgress {
    const points = oddityPointsOf(found, cfg);
    const stage = Math.max(1, cfg.stageThresholds.filter((need) => points >= need).length);
    const next = cfg.stageThresholds[stage] ?? cfg.clearPoints;
    return { points, stage, cleared: points >= cfg.clearPoints, toNext: Math.max(0, next - points) };
}

/** 這一階段會掉碎片的系統（含前面各階）；超出範圍的階段收到最近的一階 */
export function odditySystemsOf(stage: number, cfg: OddityConfig = ODDITY_CONFIG): string[] {
    const upTo = Math.min(cfg.stageSystems.length, Math.max(1, Math.floor(stage) || 1));
    return cfg.stageSystems.slice(0, upTo).reduce<string[]>((all, more) => all.concat(more), []);
}

/** 這個系統在這一階段會不會掉碎片 */
export function oddityDropsFrom(system: string, stage: number, cfg: OddityConfig = ODDITY_CONFIG): boolean {
    const systems = odditySystemsOf(stage, cfg);
    return !!system && (systems.includes(ODDITY_ALL_SYSTEMS) || systems.includes(system));
}

/**
 * FalseIntelService — 計中計／假情報（第一版）。純邏輯，不依賴 cc、不動存檔與戰鬥，亂數由呼叫端給。
 *
 * 前提：已有暗線（任務解鎖 id `false_intel_channel`）。對某國放假情報，敵方信了則該國下一季
 * 針對玩家的敵對行動撲空；識破則照常。預設關閉，成功率尚無資料檔數值（待裁），未給即不生效。
 */
import type { WorldEventInput } from './RivalWorldEvents';

export const FALSE_INTEL_ENABLED = false;
export const FALSE_INTEL_CHANNEL_ID = 'false_intel_channel';

export interface FalseIntelConfig {
    readonly enabled: boolean;
    /** 0～1；null＝待裁，功能不生效 */
    readonly believeChance: number | null;
}

export const DEFAULT_FALSE_INTEL_CONFIG: FalseIntelConfig = { enabled: FALSE_INTEL_ENABLED, believeChance: null };

export type FalseIntelResult =
    | { readonly ok: true; readonly nationId: string; readonly season: number; readonly believed: boolean }
    | { readonly ok: false; readonly reason: 'DISABLED' | 'NO_CHANNEL' | 'UNKNOWN_NATION' };

export function plantFalseIntel(input: {
    readonly nationId: string;
    /** 生效的那一季 */
    readonly season: number;
    readonly unlocks: readonly string[];
    readonly nations: readonly { readonly id: string; readonly fallen?: boolean }[];
    /** 回傳 [0,1) */
    readonly rng: () => number;
    readonly config?: FalseIntelConfig;
}): FalseIntelResult {
    const config = input.config ?? DEFAULT_FALSE_INTEL_CONFIG;
    const chance = config.believeChance;
    if (!config.enabled || chance === null || !(chance >= 0 && chance <= 1)) return { ok: false, reason: 'DISABLED' };
    if (!input.unlocks.includes(FALSE_INTEL_CHANNEL_ID)) return { ok: false, reason: 'NO_CHANNEL' };
    const nation = input.nations.find((n) => n.id === input.nationId);
    if (!nation || nation.fallen || nation.id === 'player') return { ok: false, reason: 'UNKNOWN_NATION' };
    return { ok: true, nationId: nation.id, season: input.season, believed: input.rng() < chance };
}

const HOSTILE: ReadonlySet<string> = new Set(['war', 'scheme', 'assassination']);

/** 敵方信了：濾掉該國該季針對玩家的敵對事件。回新陣列，不改輸入 */
export function applyFalseIntel(events: readonly WorldEventInput[], result: FalseIntelResult): readonly WorldEventInput[] {
    if (!result.ok || !result.believed) return events;
    return events.filter((e) => !(e.season === result.season && e.nationId === result.nationId
        && e.targetNationId === 'player' && HOSTILE.has(e.kind)));
}

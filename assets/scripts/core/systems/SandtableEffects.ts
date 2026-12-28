// @spec-source → doc_spec_1333 §6.3、doc_spec_1335 §6.6～6.7（PROG-2-10095，預覽版 ?sandtableV2=1）
/**
 * SandtableEffects — 沙盤插旗的每季好處（純邏輯）。
 * 數值全在 data/sandtable-territories.json（暫定）；沒安裝資料時一律沒有效果。
 */
export type SandtableEffectType = 'grain_per_season' | 'recruit_pct' | 'fame_per_season';
export type SandtableCapType = SandtableEffectType | 'tournament_power_pct';

export interface SandtableTerritoryEffect {
    readonly type: SandtableEffectType;
    readonly value: number;
    readonly cups: readonly string[];
    readonly cupValue: number;
}

export interface SandtableEffectTable {
    readonly unlockYearIndex: number;
    readonly caps: Readonly<Record<SandtableCapType, number>>;
    readonly effects: Readonly<Record<string, SandtableTerritoryEffect>>;
}

const TYPES: readonly SandtableEffectType[] = ['grain_per_season', 'recruit_pct', 'fame_per_season'];
const positive = (value: unknown): number => (typeof value === 'number' && value > 0 ? value : 0);

export function parseSandtableEffects(raw: unknown): SandtableEffectTable {
    const data = (raw ?? {}) as { unlockYearIndex?: unknown; effectCaps?: Record<string, unknown>; territories?: unknown };
    const caps = {} as Record<SandtableCapType, number>;
    for (const type of [...TYPES, 'tournament_power_pct'] as SandtableCapType[]) caps[type] = positive(data.effectCaps?.[type]);
    const effects: Record<string, SandtableTerritoryEffect> = {};
    for (const row of Array.isArray(data.territories) ? data.territories : []) {
        const item = row as { id?: string; effect?: { type?: SandtableEffectType; value?: unknown }; cupBonus?: { cups?: unknown; value?: unknown } };
        if (!item?.id || !item.effect || !TYPES.includes(item.effect.type as SandtableEffectType) || !positive(item.effect.value)) continue;
        effects[item.id] = {
            type: item.effect.type as SandtableEffectType,
            value: positive(item.effect.value),
            cups: Array.isArray(item.cupBonus?.cups) ? (item.cupBonus!.cups as string[]) : [],
            cupValue: positive(item.cupBonus?.value),
        };
    }
    return { unlockYearIndex: positive(data.unlockYearIndex) || 1, caps, effects };
}

let installed: SandtableEffectTable | null = null;
/** 預覽開關打開時由大廳安裝；傳 null 關掉 */
export function installSandtableEffects(table: SandtableEffectTable | null): void { installed = table; }
export function sandtableEffectTable(): SandtableEffectTable | null { return installed; }

/** 所有已插旗州的合計（套上限）；cupName 有給才算杯賽加成 */
export function sandtableBonus(markers: readonly string[], table: SandtableEffectTable | null = installed, cupName = ''): Record<SandtableCapType, number> {
    const total: Record<SandtableCapType, number> = { grain_per_season: 0, recruit_pct: 0, fame_per_season: 0, tournament_power_pct: 0 };
    if (!table) return total;
    for (const id of markers) {
        const effect = table.effects[id];
        if (!effect) continue;
        total[effect.type] += effect.value;
        if (effect.cups.includes(cupName)) total.tournament_power_pct += effect.cupValue;
    }
    for (const type of Object.keys(total) as SandtableCapType[]) total[type] = Math.min(total[type], table.caps[type]);
    return total;
}

/** 第幾個遊戲年（從 1 起）沙盤才出現 */
export function sandtableYearLocked(totalSeasonsElapsed: number, table: SandtableEffectTable | null = installed): boolean {
    return !!table && Math.floor(totalSeasonsElapsed / 4) + 1 < table.unlockYearIndex;
}

/** 大廳入口的狀態：第 1 年鎖著；開張後還有旗可插就亮點。沒安裝效果表回 null（照原本顯示） */
export function sandtableEntryState(
    totalSeasonsElapsed: number, flagsLeft: number, table: SandtableEffectTable | null = installed,
): { locked: boolean; dot: boolean } | null {
    if (!table) return null;
    const locked = sandtableYearLocked(totalSeasonsElapsed, table);
    return { locked, dot: !locked && flagsLeft > 0 };
}

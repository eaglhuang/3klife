/**
 * PrisonCell — 監獄列表的資料列（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 把 session.prison.prisoners（已關押的俘虜）整理成監獄列表的資料列
 *   - 被關幾季：以入獄季（capturedSeason，缺值退而讀 imprisonedSeason）為準，兩者都缺才顯示「不詳」
 *   - 所屬勢力：讀存檔的 factionId，缺值或未知代號顯示「不詳」
 *
 * 只讀存檔狀態。探望、招降、釋放、贖金的規則都在 GameSession（見 ImprisonedPrisoner.ts），這裡不重算。
 */
import type { PrisonEntry } from './PrisonerOfWar';

export interface PrisonCellRow {
    targetUid: string;
    targetName: string;
    /** 被關了幾季（至少 0）；缺入獄季回 null，畫面顯示「不詳」 */
    seasonsHeld: number | null;
    /** 所屬勢力名（魏／蜀／吳）；缺值或不認得的代號回 null，畫面顯示「不詳」 */
    factionLabel: string | null;
    /** 每季產出情報 */
    intelPerSeason: number;
    /** 每季產出資源 */
    resourcePerSeason: number;
}

const FACTION_NAMES: Readonly<Record<string, string>> = { wei: '魏', shu: '蜀', wu: '吳' };

/** 勢力代號轉顯示名；缺值或未知代號回 null */
export function factionLabelOf(factionId: string | null | undefined): string | null {
    if (!factionId) return null;
    return FACTION_NAMES[factionId] ?? null;
}

/** 被關了幾季；季數倒退回 0；缺入獄季回 null（舊存檔） */
export function seasonsHeldOf(imprisonedSeason: number | null | undefined, nowSeason: number): number | null {
    if (typeof imprisonedSeason !== 'number' || !Number.isFinite(imprisonedSeason)) return null;
    const held = Math.floor(nowSeason) - Math.floor(imprisonedSeason);
    return Number.isFinite(held) && held > 0 ? held : 0;
}

/** 組監獄列表；保持存檔中的關押順序（先關的在前） */
export function buildPrisonCellRows(prisoners: readonly PrisonEntry<unknown>[], nowSeason: number): PrisonCellRow[] {
    return prisoners.map((p) => ({
        targetUid: p.targetUid,
        targetName: p.targetName,
        seasonsHeld: seasonsHeldOf(p.capturedSeason ?? p.imprisonedSeason, nowSeason),
        factionLabel: factionLabelOf(p.factionId),
        intelPerSeason: p.yieldPerSeason.intel,
        resourcePerSeason: p.yieldPerSeason.resource,
    }));
}

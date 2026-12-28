// @spec-source → 天下大勢事件（第 7～10 年新事件，預覽版）
/**
 * LateWorldEvents — 第 7～10 年才出現的天下大勢事件（預覽版，預設關）。
 *
 * 只做兩件事：旗標判斷，以及依季序號取出本季可用的條目（季序號 0＝第一年春，第 7 年春＝24，第 10 年冬＝39）。
 * 條目原文在 late-world-event-catalog.json；併入目錄由 WorldStageDirector.runWorldStageSeason 負責，發生器核心不動。
 */
import { PREVIEW } from 'cc/env';
import lateCatalogJson from '../../../resources/data/world-stage/late-world-event-catalog.json';

/** 只有預覽建置且網址帶 ?lateWorldEvents=1 才併入（同 IntelPurchaseModel 的寫法） */
export function lateWorldEventsFlagged(preview: boolean = PREVIEW, search?: string): boolean {
    if (!preview) return false;
    const query = search ?? (globalThis as { location?: { search?: string } }).location?.search ?? '';
    return /[?&]lateWorldEvents=1(&|$)/.test(query);
}

interface LateCatalogRaw {
    readonly events: readonly ({ readonly minSeason: number; readonly maxSeason: number } & Record<string, unknown>)[];
}

/** 本季（季序號）落在年份窗內的新事件原始條目；交給 normalizeCatalog 轉成目錄條目 */
export function lateWorldEntriesFor(season: number, raw: LateCatalogRaw = lateCatalogJson as unknown as LateCatalogRaw): Record<string, unknown>[] {
    return raw.events.filter((e) => season >= e.minSeason && season <= e.maxSeason);
}

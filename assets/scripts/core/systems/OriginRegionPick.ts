// @spec-source → 開局出身選擇規格書（doc_spec_1351）；總 PM 2026-12-17 審過「先選地區、再選該地區的出身」（core-ux6 第 1～5 頁）
/**
 * OriginRegionPick — 「先選地區、再選出身」的純邏輯（不依賴 cc）。
 *
 * - 根據地（地區）與出身分開存：選哪一州都能選 12 種出身，當地那一種排第一並標「本地多」。
 * - 舊存檔沒有根據地欄位時，照出身查 player-origin-seats.json 推出來（舊檔照樣能讀，行為不變）。
 * - 沒有「跳過」：進頁面就已經選好一州一種，連按確認即可。
 *
 * Unity 對照：角色建立的兩步精靈——先選出生地，再選職業，狀態集中在一個 State 物件。
 */
import han13Raw from '../../../resources/data/hall-map/han13-provinces.json';
import { PLAYER_ORIGIN_DEFS, type PlayerOriginDef } from './PlayerOriginPick';
import { PLAYER_ORIGIN_SEATS, playerSeatForOrigin, type PlayerOriginSeatTable } from './HallMapPlayerSeat';

export type OriginPickStage = 'region' | 'origin' | 'confirm';

export interface OriginRegionDef {
    readonly id: string;
    /** i18n 鍵，沿用既有 ui.origin.seat.<州id> */
    readonly nameKey: string;
    /** 地圖上的位置，0～1，原點左上（取自 han13-provinces.json 的 centroid） */
    readonly centroid: readonly [number, number];
    /** 當地出身（出身→州對照表反查）；沒有（例如冀州）為 null */
    readonly localOriginId: string | null;
}

export interface OriginRegionResult {
    readonly playerOriginId: string;
    /** 玩家選的根據地州，與出身分開存 */
    readonly seatId: string;
}

/** 預設一進頁就選好的州（設計圖第 1 頁：豫州） */
export const DEFAULT_REGION_ID = 'yu';
const FALLBACK_ORIGIN_ID = 'gentry';

function buildRegions(raw: unknown, seats: PlayerOriginSeatTable): OriginRegionDef[] {
    const list = (raw && typeof raw === 'object' && Array.isArray((raw as { provinces?: unknown }).provinces)
        ? (raw as { provinces: Record<string, unknown>[] }).provinces : []);
    const regions: OriginRegionDef[] = [];
    for (const p of list) {
        const id = typeof p.id === 'string' ? p.id : '';
        if (!id) continue;
        const c = Array.isArray(p.centroid) && p.centroid.length >= 2 ? p.centroid : [0.5, 0.5];
        const local = Object.entries(seats.origins).find(([, seat]) => seat === id)?.[0] ?? null;
        regions.push({ id, nameKey: `ui.origin.seat.${id}`, centroid: [Number(c[0]), Number(c[1])], localOriginId: local });
    }
    return regions;
}

export const ORIGIN_REGIONS: readonly OriginRegionDef[] = buildRegions(han13Raw, PLAYER_ORIGIN_SEATS);

export function regionById(id: string | null | undefined, regions: readonly OriginRegionDef[] = ORIGIN_REGIONS): OriginRegionDef | null {
    return regions.find((r) => r.id === id) ?? null;
}

/** 該州可選的 12 種出身，當地那種排第一（其餘照設定檔順序） */
export function originsForRegion(
    regionId: string,
    defs: readonly PlayerOriginDef[] = PLAYER_ORIGIN_DEFS,
    regions: readonly OriginRegionDef[] = ORIGIN_REGIONS,
): PlayerOriginDef[] {
    const local = regionById(regionId, regions)?.localOriginId;
    const first = local ? defs.filter((d) => d.id === local) : [];
    return [...first, ...defs.filter((d) => d.id !== local)];
}

/** 選定的結果；出身不在清單或州不存在回 null（呼叫端不得存檔） */
export function resolveRegionOriginPick(
    regionId: string,
    originId: string,
    defs: readonly PlayerOriginDef[] = PLAYER_ORIGIN_DEFS,
    regions: readonly OriginRegionDef[] = ORIGIN_REGIONS,
): OriginRegionResult | null {
    if (!regionById(regionId, regions)) return null;
    if (!defs.some((d) => d.id === originId)) return null;
    return { playerOriginId: originId, seatId: regionId };
}

/**
 * 玩家根據地：新存檔有自己存的州就用；舊存檔沒有時照出身查表（沒出身為預設荊州）。
 * 存的州不在合法州表內時也退回舊算法，資料壞了地圖不會壞。
 */
export function effectivePlayerSeat(
    savedSeatId: string | null | undefined,
    originId: string | null | undefined,
    validProvinceIds?: ReadonlySet<string>,
    seats: PlayerOriginSeatTable = PLAYER_ORIGIN_SEATS,
): string {
    if (savedSeatId && (validProvinceIds ? validProvinceIds.has(savedSeatId) : true)) return savedSeatId;
    return playerSeatForOrigin(originId, seats, validProvinceIds);
}

/** 三步流程的狀態：地區 → 出身 → 確認 */
export class OriginPickState {
    stage: OriginPickStage = 'region';
    regionId: string;
    originId: string;

    constructor(
        private readonly regions: readonly OriginRegionDef[] = ORIGIN_REGIONS,
        private readonly defs: readonly PlayerOriginDef[] = PLAYER_ORIGIN_DEFS,
    ) {
        this.regionId = regionById(DEFAULT_REGION_ID, regions) ? DEFAULT_REGION_ID : (regions[0]?.id ?? DEFAULT_REGION_ID);
        this.originId = this.defaultOriginFor(this.regionId);
    }

    private defaultOriginFor(regionId: string): string {
        return originsForRegion(regionId, this.defs, this.regions)[0]?.id ?? FALLBACK_ORIGIN_ID;
    }

    selectRegion(regionId: string): void {
        if (!regionById(regionId, this.regions)) return;
        this.regionId = regionId;
        this.originId = this.defaultOriginFor(regionId); // 換州後選回當地出身（設計圖：本地多的排第一）
    }

    /** 左右箭頭：照清單順序循環換州 */
    stepRegion(delta: number): void {
        const n = this.regions.length;
        if (n === 0) return;
        const at = Math.max(0, this.regions.findIndex((r) => r.id === this.regionId));
        this.selectRegion(this.regions[(at + (delta >= 0 ? 1 : n - 1)) % n].id);
    }

    selectOrigin(originId: string): void {
        if (this.defs.some((d) => d.id === originId)) this.originId = originId;
    }

    /** 往下一步；確認步再按回傳 true 表示完成 */
    next(): boolean {
        if (this.stage === 'region') { this.stage = 'origin'; return false; }
        if (this.stage === 'origin') { this.stage = 'confirm'; return false; }
        return true;
    }

    back(): void {
        if (this.stage === 'confirm') this.stage = 'origin';
        else if (this.stage === 'origin') this.stage = 'region';
    }

    result(): OriginRegionResult | null {
        return resolveRegionOriginPick(this.regionId, this.originId, this.defs, this.regions);
    }
}

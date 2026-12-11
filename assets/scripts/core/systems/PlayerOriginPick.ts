// @spec-source → 開局出身選擇規格書（doc_spec_1351）ORG-1；使用者 2026-12-09 裁定「跳過即預設荊州」
/**
 * PlayerOriginPick — 開局出身選擇的純邏輯（不依賴 cc）。
 *
 * - 12 種出身的數值與白話文案 id 全部來自 resources/data/origin/origin-config.json；程式不寫死任何出身數值。
 * - 名稱與說明走 i18n：ui.origin.<id>.name／ui.origin.<id>.desc；根據地州名走 ui.origin.seat.<州id>。
 * - 跳過（或沒選）即 playerOriginId = null，根據地照 HallMapPlayerSeat 退回預設荊州。
 *
 * Unity 對照：像角色建立畫面讀一張職業表，選完只把 id 寫進存檔，其餘交給各系統查表。
 */
import originConfigRaw from '../../../resources/data/origin/origin-config.json';
import { PLAYER_ORIGIN_SEATS, playerSeatForOrigin, type PlayerOriginSeatTable } from './HallMapPlayerSeat';

export interface PlayerOriginDef {
    readonly id: string;
    /** 偽裝難度 1～5 星 */
    readonly coverStars: number;
    readonly coverRisk: number;
    readonly silverRatio: number;
    readonly grainRatio: number;
    /** 聲望（可為負） */
    readonly reputation: number;
    /** 威名 */
    readonly prestige: number;
    readonly shardBonus: number;
    readonly pickerNpcId: string;
    readonly nameKey: string;
    readonly descKey: string;
    /** 對應根據地州 id（由 player-origin-seats.json 查得，查不到即預設州） */
    readonly seatId: string;
    /** 開局小禮物：選定出身後發放一次 */
    readonly gift: PlayerOriginGift;
}

export interface PlayerOriginGiftItem {
    readonly itemId: string;
    readonly count: number;
}

export interface PlayerOriginGift {
    /** 銀兩，入家族銀兩帳本 */
    readonly silver: number;
    /** 糧草；目前僅存資料，尚無入帳介面 */
    readonly grain: number;
    /** 道具，走 GameSession.addItem */
    readonly items: readonly PlayerOriginGiftItem[];
}

export interface PlayerOriginPickResult {
    /** 跳過或沒選時為 null，存檔欄位就不寫 */
    readonly playerOriginId: string | null;
    readonly seatId: string;
}

function numberOr(value: unknown, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeOriginGift(raw: unknown): PlayerOriginGift {
    const g = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const items: PlayerOriginGiftItem[] = [];
    if (Array.isArray(g.items)) {
        for (const it of g.items as Record<string, unknown>[]) {
            const itemId = typeof it?.itemId === 'string' ? it.itemId.trim() : '';
            const count = Math.floor(numberOr(it?.count, 0));
            if (itemId && count > 0) items.push({ itemId, count });
        }
    }
    return {
        silver: Math.max(0, Math.floor(numberOr(g.silver, 0))),
        grain: Math.max(0, Math.floor(numberOr(g.grain, 0))),
        items,
    };
}

/** 把 origin-config.json 轉成出身清單；缺 id、重複 id 的項目略過，數值缺漏用保底值。 */
export function normalizePlayerOriginDefs(raw: unknown, seats: PlayerOriginSeatTable = PLAYER_ORIGIN_SEATS): PlayerOriginDef[] {
    const list = (raw && typeof raw === 'object' && Array.isArray((raw as { origins?: unknown }).origins)
        ? (raw as { origins: unknown[] }).origins : []) as Record<string, unknown>[];
    const seen = new Set<string>();
    const defs: PlayerOriginDef[] = [];
    for (const entry of list) {
        const id = typeof entry?.id === 'string' ? entry.id.trim() : '';
        if (!id || seen.has(id)) continue;
        seen.add(id);
        defs.push({
            id,
            coverStars: Math.max(1, Math.min(5, Math.round(numberOr(entry.coverStars, 1)))),
            coverRisk: numberOr(entry.coverRisk, 1),
            silverRatio: numberOr(entry.silverRatio, 1),
            grainRatio: numberOr(entry.grainRatio, 1),
            reputation: numberOr(entry.reputation, 0),
            prestige: numberOr(entry.prestige, 0),
            shardBonus: Math.max(0, Math.round(numberOr(entry.shardBonus, 0))),
            pickerNpcId: typeof entry.pickerNpcId === 'string' ? entry.pickerNpcId : '',
            nameKey: `ui.origin.${id}.name`,
            descKey: `ui.origin.${id}.desc`,
            seatId: playerSeatForOrigin(id, seats),
            gift: normalizeOriginGift(entry.gift),
        });
    }
    return defs;
}

export const PLAYER_ORIGIN_DEFS: readonly PlayerOriginDef[] = normalizePlayerOriginDefs(originConfigRaw);

/** 每頁幾張卡；預設 4 張（2×2），切頁時用。 */
export function originPickPages(defs: readonly PlayerOriginDef[] = PLAYER_ORIGIN_DEFS, perPage = 4): PlayerOriginDef[][] {
    const size = perPage >= 1 ? Math.floor(perPage) : 4;
    const pages: PlayerOriginDef[][] = [];
    for (let i = 0; i < defs.length; i += size) pages.push(defs.slice(i, i + size));
    return pages;
}

/** 選定（或跳過）後要寫入的結果。出身 id 不在清單內一律視為跳過。 */
export function resolvePlayerOriginPick(
    originId: string | null | undefined,
    defs: readonly PlayerOriginDef[] = PLAYER_ORIGIN_DEFS,
    seats: PlayerOriginSeatTable = PLAYER_ORIGIN_SEATS,
): PlayerOriginPickResult {
    const hit = originId ? defs.find((d) => d.id === originId) : undefined;
    if (!hit) return { playerOriginId: null, seatId: playerSeatForOrigin(null, seats) };
    return { playerOriginId: hit.id, seatId: playerSeatForOrigin(hit.id, seats) };
}

/** 選定出身的開局禮物；跳過（或 id 不在清單）即 null，不發禮物。 */
export function giftForPlayerOrigin(
    originId: string | null | undefined,
    defs: readonly PlayerOriginDef[] = PLAYER_ORIGIN_DEFS,
): PlayerOriginGift | null {
    const hit = originId ? defs.find((d) => d.id === originId) : undefined;
    return hit ? hit.gift : null;
}

// @spec-source → 開局出身選擇規格書（doc_spec_1351）；使用者 2026-12-09 裁定「玩家根據地照開局出身決定，未選預設荊州」
/**
 * HallMapPlayerSeat — 由玩家開局出身決定在天下勢力圖上的根據地州（純邏輯，不依賴 cc）。
 *
 * - 出身 → 州的對照全部來自 hall-map/player-origin-seats.json；程式不認識任何出身或州名。
 * - 沒選出身、或出身不在表內、或對到不存在的州，一律退回 defaultSeat（荊州 jing）。
 * - 結果交給 HallMapOwnership（玩家根據地優先歸位）與 HallMapEventMapper（事件落點）使用。
 *
 * Unity 對照：像依職業查表取出生點的 SpawnPointTable。
 */
import seatTableRaw from '../../../resources/data/hall-map/player-origin-seats.json';

export interface PlayerOriginSeatTable {
    readonly defaultSeat: string;
    /** 出身 id → 州 id */
    readonly origins: Readonly<Record<string, string>>;
}

export const PLAYER_ORIGIN_SEATS: PlayerOriginSeatTable = normalizePlayerOriginSeatTable(seatTableRaw);

export function normalizePlayerOriginSeatTable(raw: unknown): PlayerOriginSeatTable {
    const r = (raw && typeof raw === 'object' ? raw : {}) as { defaultSeat?: unknown; origins?: unknown };
    const origins: Record<string, string> = {};
    if (r.origins && typeof r.origins === 'object') {
        for (const [id, seat] of Object.entries(r.origins as Record<string, unknown>)) {
            if (typeof seat === 'string' && seat) origins[id] = seat;
        }
    }
    return { defaultSeat: typeof r.defaultSeat === 'string' && r.defaultSeat ? r.defaultSeat : 'jing', origins };
}

/**
 * 玩家根據地州 id。
 * @param originId 開局出身 id；沒選填 null／undefined
 * @param validProvinceIds 有給時，對照結果不在其中就退回預設（資料與州表不同步時不讓地圖壞掉）
 */
export function playerSeatForOrigin(
    originId: string | null | undefined,
    table: PlayerOriginSeatTable = PLAYER_ORIGIN_SEATS,
    validProvinceIds?: ReadonlySet<string>,
): string {
    const seat = originId ? table.origins[originId] : undefined;
    if (!seat) return table.defaultSeat;
    if (validProvinceIds && !validProvinceIds.has(seat)) return table.defaultSeat;
    return seat;
}

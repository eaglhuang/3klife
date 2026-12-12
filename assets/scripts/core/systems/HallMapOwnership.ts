// @spec-source → UI-2-0123／UI-2-0126（天下勢力圖讀取最新勢力）；PROG-2-10479（provisional）
/**
 * HallMapOwnership — 由各勢力最新領地數推算「州歸屬」（純邏輯，不依賴 cc）。
 *
 * - 州的歸屬不另存一份獨立規則：依各勢力（含玩家）目前領地數，按比例分配漢末十三州。
 * - 根據地州（nationSeats）優先歸該勢力；其餘州依距離根據地由近到遠認領。
 * - 玩家的根據地由 geometry.seats.player 給（依開局出身，見 HallMapPlayerSeat）；沒給就從剩餘州依列表順序補足。
 * - 領地為 0（滅亡或已失守）的勢力不持有任何州。
 * - 全部數值（比例換算、認領順序）暫定，之後由企劃確認；戰場核心規則不在此檔。
 *
 * Unity 對照：像把各陣營的 Territory 數量烘焙成一張 Region → Owner 貼圖，地圖只讀貼圖，不算規則。
 */

export const PLAYER_OWNER_ID = 'player';

/** 州 id → 持有者 id（勢力 id 或 'player'）；表內沒有的州視為無主。 */
export type HallMapOwnership = Readonly<Record<string, string>>;

export interface HallMapOwnerHolder {
    readonly id: string;
    readonly territories: number;
}

export interface HallMapProvinceGeometry {
    readonly id: string;
    /** 州中心點（0~1，原點左上，與 han13-provinces.json 一致） */
    readonly centroid: readonly number[];
}

export interface HallMapGeometry {
    readonly provinces: readonly HallMapProvinceGeometry[];
    /** 勢力 id → 根據地州 id（hall-map-events.json 的 nationSeats） */
    readonly seats: Readonly<Record<string, string>>;
}

function distanceSq(a: readonly number[], b: readonly number[]): number {
    const dx = (a[0] ?? 0) - (b[0] ?? 0);
    const dy = (a[1] ?? 0) - (b[1] ?? 0);
    return dx * dx + dy * dy;
}

/** 依持有州數做最大餘數法分配；保證總和等於州數。 */
function proportionalQuota(holders: readonly HallMapOwnerHolder[], provinceCount: number): Map<string, number> {
    const total = holders.reduce((sum, h) => sum + h.territories, 0);
    const quota = new Map<string, number>();
    const remainders: Array<{ id: string; frac: number }> = [];
    let assigned = 0;
    for (const h of holders) {
        const exact = (h.territories / total) * provinceCount;
        const whole = Math.floor(exact);
        quota.set(h.id, whole);
        assigned += whole;
        remainders.push({ id: h.id, frac: exact - whole });
    }
    remainders.sort((a, b) => b.frac - a.frac || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (let i = 0; assigned < provinceCount && i < remainders.length; i++) {
        quota.set(remainders[i].id, (quota.get(remainders[i].id) ?? 0) + 1);
        assigned++;
    }
    return quota;
}

/**
 * 由最新領地數推算州歸屬。
 * @param holders 各勢力（含玩家）目前領地數
 * @param geometry 州中心點與根據地對照；州數為 0 時回傳空表
 */
export function allocateHallMapOwnership(
    holders: readonly HallMapOwnerHolder[],
    geometry: HallMapGeometry,
): HallMapOwnership {
    const provinces = geometry.provinces.filter((p) => Array.isArray(p.centroid) && p.centroid.length >= 2);
    const active = holders
        .filter((h) => h.territories > 0)
        .slice()
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (provinces.length === 0 || active.length === 0) return {};

    const byId = new Map(provinces.map((p) => [p.id, p]));
    const seatOf = (holderId: string): HallMapProvinceGeometry | undefined => {
        const seatId = geometry.seats[holderId];
        return seatId ? byId.get(seatId) : undefined;
    };

    const quota = proportionalQuota(active, provinces.length);
    // 有根據地的勢力至少保有一州（根據地本身）；由持有最多的勢力讓出
    for (const h of active) {
        if ((quota.get(h.id) ?? 0) > 0 || !seatOf(h.id)) continue;
        const donor = active
            .filter((d) => (quota.get(d.id) ?? 0) > 1)
            .sort((a, b) => (quota.get(b.id) ?? 0) - (quota.get(a.id) ?? 0) || (a.id < b.id ? -1 : 1))[0];
        if (!donor) break;
        quota.set(donor.id, (quota.get(donor.id) ?? 0) - 1);
        quota.set(h.id, 1);
    }

    const owners: Record<string, string> = {};
    // 第一步：根據地先歸位；玩家根據地（依開局出身）與勢力同州時玩家優先，其他依 id 順序
    const seatOrder = [...active.filter((h) => h.id === PLAYER_OWNER_ID), ...active.filter((h) => h.id !== PLAYER_OWNER_ID)];
    for (const h of seatOrder) {
        const seat = seatOf(h.id);
        if (!seat || (quota.get(h.id) ?? 0) === 0 || owners[seat.id] !== undefined) continue;
        owners[seat.id] = h.id;
        quota.set(h.id, (quota.get(h.id) ?? 0) - 1);
    }

    // 第二步：其餘配額依「離根據地近」認領；玩家無根據地，取州列表順序
    const center = [0.5, 0.5];
    const order = active
        .slice()
        .sort((a, b) => (quota.get(b.id) ?? 0) - (quota.get(a.id) ?? 0) || (a.id < b.id ? -1 : 1));
    for (const h of order) {
        let need = quota.get(h.id) ?? 0;
        if (need <= 0) continue;
        const anchor = seatOf(h.id)?.centroid ?? center;
        const free = provinces
            .filter((p) => owners[p.id] === undefined)
            .sort((a, b) => distanceSq(a.centroid, anchor) - distanceSq(b.centroid, anchor) || (a.id < b.id ? -1 : 1));
        for (const p of free) {
            if (need <= 0) break;
            owners[p.id] = h.id;
            need--;
        }
    }
    return owners;
}

/** 讀存檔的州歸屬：只保留認得的州與非空持有者，缺漏或格式錯誤一律當作空表（舊存檔相容）。 */
export function normalizeHallMapOwnership(raw: unknown): HallMapOwnership {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, string> = {};
    for (const [provinceId, ownerId] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof ownerId === 'string' && ownerId.length > 0) out[provinceId] = ownerId;
    }
    return out;
}

/** 州色標記（州中心點，0~1）；只含有顏色的持有者。 */
export interface HallMapOwnerMark {
    readonly provinceId: string;
    readonly x: number;
    readonly y: number;
    readonly color: string;
}

/**
 * 州歸屬 → 畫面標記。顏色表由 hall-map-events.json 的 nationColors 提供（暫定）；
 * 無州中心、無顏色或無主的州不產生標記。
 */
export function buildHallMapOwnerMarks(
    owners: HallMapOwnership,
    provinces: readonly HallMapProvinceGeometry[],
    colors: Readonly<Record<string, string>>,
): HallMapOwnerMark[] {
    const out: HallMapOwnerMark[] = [];
    for (const p of provinces) {
        const owner = owners[p.id];
        const color = owner ? colors[owner] : undefined;
        if (!color || !Array.isArray(p.centroid) || p.centroid.length < 2) continue;
        out.push({ provinceId: p.id, x: p.centroid[0], y: p.centroid[1], color });
    }
    return out;
}

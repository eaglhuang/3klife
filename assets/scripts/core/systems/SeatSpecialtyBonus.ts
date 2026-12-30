// @spec-source → 使用者 2026-12-09 裁定「玩家根據地照開局出身」；根據地特產加成（PM 設計，數值暫定）
/**
 * SeatSpecialtyBonus — 依根據地州查特產加成的各資源乘數（純邏輯，不依賴 cc）。
 *
 * - 州與勢力的特產、乘數全部來自 hall-map/seat-specialty-bonus.json；程式不認識任何州或資源名。
 * - 只提供查詢，不接既有計算。建議掛點：CityProfile 的 specialties、MarketTradeTick、RivalTrade（呼叫端自行乘上）。
 * - 查不到州、或該資源沒列，一律回 1（不加成），不丟錯。
 *
 * Unity 對照：像依出生地查 ScriptableObject 的資源倍率表。
 */
import bonusRaw from '../../../resources/data/hall-map/seat-specialty-bonus.json';

export interface SeatSpecialtyEntry {
    readonly specialty: string;
    /** 資源 id → 乘數（>0；沒列視為 1） */
    readonly multipliers: Readonly<Record<string, number>>;
}

export interface SeatSpecialtyTable {
    readonly provinces: Readonly<Record<string, SeatSpecialtyEntry>>;
    /** 勢力 id → 根據地州 id */
    readonly nations: Readonly<Record<string, string>>;
}

export const SEAT_SPECIALTY_BONUS: SeatSpecialtyTable = normalizeSeatSpecialtyTable(bonusRaw);

export function normalizeSeatSpecialtyTable(raw: unknown): SeatSpecialtyTable {
    const r = (raw && typeof raw === 'object' ? raw : {}) as { provinces?: unknown; nations?: unknown };
    const provinces: Record<string, SeatSpecialtyEntry> = {};
    if (r.provinces && typeof r.provinces === 'object') {
        for (const [id, v] of Object.entries(r.provinces as Record<string, { specialty?: unknown; multipliers?: unknown }>)) {
            const multipliers: Record<string, number> = {};
            if (v && typeof v.multipliers === 'object' && v.multipliers) {
                for (const [res, m] of Object.entries(v.multipliers as Record<string, unknown>)) {
                    if (typeof m === 'number' && Number.isFinite(m) && m > 0) multipliers[res] = m;
                }
            }
            provinces[id] = { specialty: typeof v?.specialty === 'string' ? v.specialty : '', multipliers };
        }
    }
    const nations: Record<string, string> = {};
    if (r.nations && typeof r.nations === 'object') {
        for (const [id, seat] of Object.entries(r.nations as Record<string, unknown>)) {
            if (typeof seat === 'string' && seat) nations[id] = seat;
        }
    }
    return { provinces, nations };
}

/** 該州所有資源乘數（只含有加成的項目）；查不到回空物件。傳 playerHallMapSeat 即得玩家的加成。 */
export function seatBonusMultipliers(seatId: string | null | undefined, table: SeatSpecialtyTable = SEAT_SPECIALTY_BONUS): Readonly<Record<string, number>> {
    return (seatId ? table.provinces[seatId]?.multipliers : undefined) ?? {};
}

/** 單一資源乘數；沒加成回 1。 */
export function seatBonusMultiplier(seatId: string | null | undefined, resource: string, table: SeatSpecialtyTable = SEAT_SPECIALTY_BONUS): number {
    return seatBonusMultipliers(seatId, table)[resource] ?? 1;
}

/** 勢力的根據地州加成（勢力 id → 州 → 乘數）。 */
export function nationBonusMultipliers(nationId: string, table: SeatSpecialtyTable = SEAT_SPECIALTY_BONUS): Readonly<Record<string, number>> {
    return seatBonusMultipliers(table.nations[nationId], table);
}

/** 特產顯示名；查不到回空字串。 */
export function seatSpecialtyName(seatId: string | null | undefined, table: SeatSpecialtyTable = SEAT_SPECIALTY_BONUS): string {
    return (seatId ? table.provinces[seatId]?.specialty : undefined) ?? '';
}

/** 季報提示用：糧食與黃金收入的加成百分比（四捨五入；都沒加成回 null）。 */
export function seatIncomeNote(seatId: string | null | undefined, table: SeatSpecialtyTable = SEAT_SPECIALTY_BONUS): { seat: string; foodPercent: number; goldPercent: number } | null {
    if (!seatId) return null;
    const foodPercent = Math.round((seatBonusMultiplier(seatId, 'food', table) - 1) * 100);
    const goldPercent = Math.round((seatBonusMultiplier(seatId, 'gold', table) - 1) * 100);
    return foodPercent > 0 || goldPercent > 0 ? { seat: seatId, foodPercent, goldPercent } : null;
}

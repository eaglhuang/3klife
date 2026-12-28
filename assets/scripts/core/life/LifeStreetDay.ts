/**
 * LifeStreetDay — 食肆／茶館當季的來店次數與加到的心情（存檔選填欄位 lifeStreetDay）
 *
 * 只記當季：換季就當作沒有。舊存檔沒有欄位＝本季還沒去過。心情只記「店裡加的量」，讀檔後疊在預設值上。
 */
export interface LifeStreetDaySave {
    season: number;
    /** 街景人物 id → 店（聽書鍵前面帶 listen:）→ 本季次數 */
    visits: Record<string, Record<string, number>>;
    /** 街景人物 id → 本季店裡加的心情 */
    mood: Record<string, number>;
}

export function emptyLifeStreetDay(season = 0): LifeStreetDaySave {
    return { season, visits: {}, mood: {} };
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const int = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0);

export function normalizeLifeStreetDay(value: unknown): LifeStreetDaySave {
    if (!isRecord(value)) return emptyLifeStreetDay();
    const out = emptyLifeStreetDay(Math.max(0, int(value.season)));
    for (const [id, venues] of Object.entries(isRecord(value.visits) ? value.visits : {})) {
        if (!isRecord(venues)) continue;
        const kept = Object.entries(venues).map(([venue, n]) => [venue, int(n)] as const).filter(([, n]) => n > 0);
        if (kept.length > 0) out.visits[id] = Object.fromEntries(kept);
    }
    for (const [id, n] of Object.entries(isRecord(value.mood) ? value.mood : {})) {
        if (int(n) !== 0) out.mood[id] = int(n);
    }
    return out;
}

export function isEmptyLifeStreetDay(save: LifeStreetDaySave): boolean {
    return Object.keys(save.visits).length === 0 && Object.keys(save.mood).length === 0;
}

/** 這一季的紀錄；存的是別季就回空的 */
export function lifeStreetDayOf(save: LifeStreetDaySave, season: number): LifeStreetDaySave {
    return save.season === season ? save : emptyLifeStreetDay(season);
}

export function withStreetVisit(save: LifeStreetDaySave, season: number, id: string, venue: string, count: number, moodDelta = 0): LifeStreetDaySave {
    const now = lifeStreetDayOf(save, season);
    const mood = { ...now.mood };
    if (moodDelta !== 0) mood[id] = (mood[id] ?? 0) + moodDelta;
    return { season, visits: { ...now.visits, [id]: { ...now.visits[id], [venue]: count } }, mood };
}

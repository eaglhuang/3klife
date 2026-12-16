/**
 * LifeDistrictSchedule.ts — 全城作息排程（PROG-2-12180，純函式，不依賴 cc）
 *
 * 每個人（路人以職業、武將以原型）依早午晚落在哪個分區（官府、攤販、商業、貧民、豪宅、軍營、城外野地…），
 * 資料全在 life-district-schedule.json，不寫死街上。分區 id 與 life-city-map.<cityId>.json 對齊；
 * 該地圖沒有的分區由呼叫端用 fallbackDistrict 退回（地圖資料檔合併前先退回 street）。
 */
import type { LifeSlot } from './types';
import type { LifeRng } from './LifeClock';
import scheduleJson from '../../../resources/data/life-district-schedule.json';

export type SchedulePeriod = 'morning' | 'noon' | 'afternoon' | 'evening' | 'night';
export type DistrictWeights = Readonly<Record<string, number>>;

export interface LifeDistrictScheduleData {
    schema: string;
    districts: string[];
    periods: SchedulePeriod[];
    slotPeriod: SchedulePeriod[];
    archetypes: Record<string, Record<SchedulePeriod, DistrictWeights>>;
    occupationArchetype: Record<string, string>;
    defaultCivilianArchetype: string;
    defaultGeneralArchetype: string;
}

export const LIFE_DISTRICT_SCHEDULE = scheduleJson as unknown as LifeDistrictScheduleData;

/** 時段 1～7 → 早午晚段 */
export function periodOfSlot(slot: LifeSlot | number, data: LifeDistrictScheduleData = LIFE_DISTRICT_SCHEDULE): SchedulePeriod {
    const i = Math.min(7, Math.max(1, Math.floor(slot))) - 1;
    return data.slotPeriod[i];
}

/** 路人職業 → 作息原型；沒列的用預設 */
export function archetypeOfOccupation(occupationId: string, data: LifeDistrictScheduleData = LIFE_DISTRICT_SCHEDULE): string {
    return data.occupationArchetype[occupationId] ?? data.defaultCivilianArchetype;
}

/** 某原型在某時段的分區權重（未知原型退回預設路人原型） */
export function districtWeights(archetype: string, slot: LifeSlot | number, data: LifeDistrictScheduleData = LIFE_DISTRICT_SCHEDULE): DistrictWeights {
    const a = data.archetypes[archetype] ?? data.archetypes[data.defaultCivilianArchetype];
    return a[periodOfSlot(slot, data)];
}

/**
 * 依權重挑分區（確定性：同一 rng 序列同結果）。
 * available 給了就只在地圖有的分區裡挑；全都沒有時回 fallbackDistrict。
 */
export function pickDistrict(
    archetype: string,
    slot: LifeSlot | number,
    rng: LifeRng,
    opts: { available?: ReadonlySet<string>; fallbackDistrict?: string; data?: LifeDistrictScheduleData } = {},
): string {
    const data = opts.data ?? LIFE_DISTRICT_SCHEDULE;
    const fallback = opts.fallbackDistrict ?? 'street';
    const entries = Object.entries(districtWeights(archetype, slot, data))
        .filter(([id, w]) => w > 0 && (!opts.available || opts.available.has(id)));
    const total = entries.reduce((s, [, w]) => s + w, 0);
    if (total <= 0) return fallback;
    let r = rng() * total;
    for (const [id, w] of entries) {
        r -= w;
        if (r < 0) return id;
    }
    return entries[entries.length - 1][0];
}

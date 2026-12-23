/**
 * HeroScheduleTable — 企劃作息資料（resources/data/hero-daily-schedule-4seasons.json；舊的春季檔也讀得）的唯一 adapter。
 * 資料只當資料讀；沒有該季的列時沿用春季。
 */
export type SchedulePersona = 'P_BOLD' | 'P_CALM' | 'P_WITTY' | 'P_PROUD';
export type ScheduleRole = 'warrior' | 'strategist' | 'official' | 'female_general';
export type SchedulePeriod = 'morning' | 'noon' | 'afternoon' | 'evening' | 'night';

export interface ScheduleEntry {
    locationId: string;
    activity: string;
    /** 資料中的同伴規則（solo 表示獨自） */
    companionRule: string;
}

export interface ScheduleTable {
    /** season：0 春、1 夏、2 秋、3 冬 */
    base(persona: SchedulePersona, role: ScheduleRole, period: SchedulePeriod, season?: number): ScheduleEntry | null;
    /** 名將特例（用中文姓名查）；沒有回 null */
    named(name: string): { persona: SchedulePersona; period: SchedulePeriod; entry: ScheduleEntry } | null;
}

interface RawRow {
    hero?: string;
    persona?: string;
    personaId?: string;
    roleId?: string;
    period?: string;
    season?: string;
    locationId?: string;
    activityTag?: string;
    companionRule?: string;
}

export const SCHEDULE_SEASONS: readonly string[] = ['spring', 'summer', 'autumn', 'winter'];

export function adaptHeroScheduleTable(raw: unknown): ScheduleTable {
    const src = (raw ?? {}) as { schedules?: RawRow[]; springSchedules?: RawRow[]; namedOverrides?: RawRow[] };
    const rows = new Map<string, ScheduleEntry>();
    for (const r of src.schedules ?? src.springSchedules ?? []) {
        if (r.locationId && r.activityTag) rows.set(`${r.season ?? 'spring'}|${r.personaId}|${r.roleId}|${r.period}`, { locationId: r.locationId, activity: r.activityTag, companionRule: r.companionRule ?? 'solo' });
    }
    const heroes = new Map<string, { persona: SchedulePersona; period: SchedulePeriod; entry: ScheduleEntry }>();
    for (const r of src.namedOverrides ?? []) {
        if (r.hero && r.locationId && r.activityTag) {
            heroes.set(r.hero, { persona: r.persona as SchedulePersona, period: r.period as SchedulePeriod, entry: { locationId: r.locationId, activity: r.activityTag, companionRule: 'solo' } });
        }
    }
    return {
        base: (persona, role, period, season = 0) => rows.get(`${SCHEDULE_SEASONS[season % 4]}|${persona}|${role}|${period}`) ?? rows.get(`spring|${persona}|${role}|${period}`) ?? null,
        named: (name) => heroes.get(name) ?? null,
    };
}

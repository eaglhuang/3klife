/**
 * HeroScheduleTable — 企劃作息資料（resources/data/hero-daily-schedule-spring.json）的唯一 adapter。
 * 企劃之後改成分數表時只換這個檔；資料只當資料讀。第一版只有春季，其他季節沿用。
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
    base(persona: SchedulePersona, role: ScheduleRole, period: SchedulePeriod): ScheduleEntry | null;
    /** 名將特例（用中文姓名查）；沒有回 null */
    named(name: string): { persona: SchedulePersona; period: SchedulePeriod; entry: ScheduleEntry } | null;
}

interface RawRow {
    hero?: string;
    persona?: string;
    personaId?: string;
    roleId?: string;
    period?: string;
    locationId?: string;
    activityTag?: string;
    companionRule?: string;
}

export function adaptHeroScheduleTable(raw: unknown): ScheduleTable {
    const src = (raw ?? {}) as { springSchedules?: RawRow[]; namedOverrides?: RawRow[] };
    const rows = new Map<string, ScheduleEntry>();
    for (const r of src.springSchedules ?? []) {
        if (r.locationId && r.activityTag) rows.set(`${r.personaId}|${r.roleId}|${r.period}`, { locationId: r.locationId, activity: r.activityTag, companionRule: r.companionRule ?? 'solo' });
    }
    const heroes = new Map<string, { persona: SchedulePersona; period: SchedulePeriod; entry: ScheduleEntry }>();
    for (const r of src.namedOverrides ?? []) {
        if (r.hero && r.locationId && r.activityTag) {
            heroes.set(r.hero, { persona: r.persona as SchedulePersona, period: r.period as SchedulePeriod, entry: { locationId: r.locationId, activity: r.activityTag, companionRule: 'solo' } });
        }
    }
    return {
        base: (persona, role, period) => rows.get(`${persona}|${role}|${period}`) ?? null,
        named: (name) => heroes.get(name) ?? null,
    };
}

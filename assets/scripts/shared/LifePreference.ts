/**
 * LifePreference — 喜好分數、大事影響、好友邀約與喜好偏移（純 TS，不依賴 cc）。
 * 企劃資料（doc_spec_1754）的唯一 adapter；資料只當資料讀。只影響作息，不得用於價格、促銷或任何付費對象判斷。
 */
import { LIFE_TRAITS, type LifeEventType, type LifeProfile, type LifeTrait, type TraitVector } from './LifeProfileCodec';
import { SCHEDULE_SEASONS, type SchedulePeriod, type SchedulePersona, type ScheduleRole } from './HeroScheduleTable';

/** 好友邀約接受率（依個性） */
export const INVITE_ACCEPT: Readonly<Record<SchedulePersona, number>> = Object.freeze({ P_BOLD: 0.75, P_WITTY: 0.65, P_CALM: 0.55, P_PROUD: 0.45 });
/** 邀約的地方：低於 dislike 算沒興趣、到 like 算喜歡 */
export const INVITE_TASTE = Object.freeze({ dislike: 50, like: 70 });

export interface Taster {
    persona?: SchedulePersona;
    role?: ScheduleRole;
    delta?: Partial<TraitVector>;
}

/** 這個人多喜歡這件事（0～100）；招牌習慣一律 100，查不到分數當普通（60） */
export function tasteOf(prefs: PreferenceTables, season: number, who: Taster, period: SchedulePeriod, activity: string, habit?: string): number {
    if (habit === activity) return 100;
    const tendency = prefs.tendencyOf(activity);
    const score = tendency && who.persona && who.role ? prefs.score(season, who.persona, who.role, period, tendency) : null;
    return score === null || !tendency ? 60 : Math.max(0, Math.min(100, score + (who.delta?.[tendency] ?? 0)));
}

/** 邀約合不合適：0＝不可邀、1＝一人喜歡另一人不討厭、2＝兩人都喜歡 */
export function inviteFit(a: number, b: number): 0 | 1 | 2 {
    if (a < INVITE_TASTE.dislike || b < INVITE_TASTE.dislike) return 0;
    if (a >= INVITE_TASTE.like && b >= INVITE_TASTE.like) return 2;
    return a >= INVITE_TASTE.like || b >= INVITE_TASTE.like ? 1 : 0;
}

/** 喜好偏移：每季最多、總上限、整季沒往來退多少（各傾向合計） */
export const DRIFT_LIMITS = Object.freeze({ perSeason: 12, total: 30, idlePerSeason: 3 });

export interface EventTendency {
    /** 淡去要幾季；-1＝企劃表標永久，實際天數照作息的大事規則 */
    fadeSeasons: number;
    deltas: Partial<TraitVector>;
}

export interface PreferenceTables {
    /** 0～100；沒有該列回 null。season：0 春…3 冬 */
    score(season: number, persona: SchedulePersona, role: ScheduleRole, period: SchedulePeriod, trait: LifeTrait): number | null;
    tendencyOf(activity: string): LifeTrait | null;
    eventTendency(type: LifeEventType): EventTendency | null;
}

const EVENT_IDS: Readonly<Record<string, LifeEventType>> = Object.freeze({
    ME_BATTLE_DEATH_KIN: 'kinDeath', ME_BATTLE_WIN_BIG: 'bigWin', ME_BATTLE_LOSE: 'defeat', ME_CAPTURED: 'captured', ME_SWORN_OATH: 'sworn', ME_MARRIAGE: 'married',
    ME_CHILD_BORN: 'childBorn', ME_BETRAYAL: 'betrayal', ME_PROMOTE_HIGH: 'promoted', ME_HEAVY_PUNISH: 'punished', ME_HEAVY_REWARD: 'rewarded', ME_REL_MILESTONE: 'threshold',
});

/** 資料表沒列到的一般活動 */
const EXTRA_TENDENCY: Readonly<Record<string, LifeTrait>> = Object.freeze({
    solo_training: 'martial', archery_practice: 'martial', hit_dummy: 'martial', read_scrolls: 'study', quiet_prayer: 'rest', drink_alone: 'rest', drink_social: 'social',
    tea_and_chat: 'social', stroll_market: 'fun', watch_opera: 'fun', relax_bath: 'rest', parttime_work: 'work', walk_outside: 'adventure', time_with_family: 'family',
    ask_enemy: 'adventure', watch_enemy: 'adventure',
});

const isTrait = (v: unknown): v is LifeTrait => LIFE_TRAITS.includes(v as LifeTrait);

export function adaptPreferenceTables(scores: unknown, activityMap: unknown, events: unknown): PreferenceTables {
    const rows = new Map<string, Partial<TraitVector>>();
    for (const r of ((scores ?? {}) as { rows?: Array<{ season: string; personaId: string; roleId: string; period: string; scores: Partial<TraitVector> }> }).rows ?? []) {
        rows.set(`${r.season}|${r.personaId}|${r.roleId}|${r.period}`, r.scores);
    }
    const tags = new Map<string, LifeTrait>();
    for (const m of ((activityMap ?? {}) as { mappings?: Array<{ activityTag: string; tendency: string }> }).mappings ?? []) {
        if (isTrait(m.tendency)) tags.set(m.activityTag, m.tendency);
    }
    const effects = new Map<LifeEventType, EventTendency>();
    for (const e of ((events ?? {}) as { events?: Array<{ id: string; enabled: boolean; fadeSeasons: number; deltas: Partial<TraitVector> }> }).events ?? []) {
        const type = EVENT_IDS[e.id];
        if (type && e.enabled) effects.set(type, { fadeSeasons: e.fadeSeasons, deltas: e.deltas });
    }
    return {
        score: (season, persona, role, period, trait) => rows.get(`${SCHEDULE_SEASONS[season % 4]}|${persona}|${role}|${period}`)?.[trait] ?? null,
        tendencyOf: (activity) => tags.get(activity) ?? EXTRA_TENDENCY[activity] ?? null,
        eventTendency: (type) => effects.get(type) ?? null,
    };
}

const totalOf = (t: Partial<TraitVector>): number => LIFE_TRAITS.reduce((a, k) => a + Math.max(0, t[k] ?? 0), 0);

/** 現在還剩多少偏移（整季沒往來的每季退 3，從偏最多的扣起）；不改檔案 */
export function effectiveDrift(p: Pick<LifeProfile, 'traits' | 'drift'>, season: number): Partial<TraitVector> {
    const out: Partial<TraitVector> = { ...p.traits };
    let lose = p.drift ? Math.max(0, season - p.drift.season - 1) * DRIFT_LIMITS.idlePerSeason : 0;
    while (lose > 0 && totalOf(out) > 0) {
        const top = LIFE_TRAITS.reduce((a, k) => ((out[k] ?? 0) > (out[a] ?? 0) ? k : a), LIFE_TRAITS[0]);
        out[top] = (out[top] ?? 0) - 1;
        lose -= 1;
    }
    return out;
}

/** 把排作息得到的偏移寫回檔案（套每季與總上限）；contacted＝這次有和人往來 */
export function applyDrift(p: LifeProfile, nudges: ReadonlyArray<{ trait: LifeTrait; delta: number }>, contacted: boolean, season: number): void {
    p.traits = effectiveDrift(p, season);
    const touched = contacted || nudges.length > 0;
    let gained = p.drift?.season === season ? p.drift.gained : 0;
    for (const n of nudges) {
        const add = Math.max(0, Math.min(n.delta, DRIFT_LIMITS.perSeason - gained, DRIFT_LIMITS.total - totalOf(p.traits)));
        if (add === 0) continue;
        p.traits[n.trait] = (p.traits[n.trait] ?? 0) + add;
        gained += add;
    }
    if (totalOf(p.traits) === 0) delete p.drift;
    // 沒往來也記到上一季，已經退過的不重退
    else if (touched) p.drift = { season, gained };
    else if (p.drift && p.drift.season < season - 1) p.drift = { season: season - 1, gained: 0 };
}

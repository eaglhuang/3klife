// @spec-source → 生活圈「街上武將練技能、玩家一起練」；PROG-2-12265；入口表見 skillplay/SkillEntryMap.ts
/**
 * LifeStreetPractice.ts — 街上武將依作息去店面練技能，玩家路過可一起練（純邏輯，不依賴 cc、不碰 UI）
 *
 * 職責：
 *  1. pickPracticeSpot：某武將此刻去哪個店面練哪項技能（依作息時段、技能熟練／喜好、景點開放狀態；籌備中不選）；
 *  2. listPracticingGenerals：某店面此刻有哪些武將在練（街上顯示用）；
 *  3. joinPractice：玩家點一下「一起練」的結算（友誼增量、熟練少量增量、台詞 key；含每日上限、同技能加成、冷卻）；
 *  4. LifePracticeJoinState：存檔欄位與讀回正規化。
 * 結果全部是確定性的（種子＝日序號＋武將 id＋時段），存讀檔後同一刻同一結果。
 * 不負責：實際寫入友誼（呼叫端接 FriendshipService.add）與技能經驗（呼叫端接 applyPracticeResult）、畫面與翻譯文字。
 * 數值全在 life-street-practice.json（provisional）。
 */
import { entryAvailability, listSkillEntries } from './skillplay/SkillEntryMap';
import type { SkillEntry } from './skillplay/SkillEntryMap';
import { periodOfSlot } from './LifeDistrictSchedule';
import type { SchedulePeriod } from './LifeDistrictSchedule';
import { makeRng, pickWeighted } from './LifeSeedRng';
import practiceJson from '../../../resources/data/life-street-practice.json';

export interface StreetPracticeData {
    schema: string;
    provisional: boolean;
    chanceByPeriod: Record<SchedulePeriod, number>;
    skillWeight: { base: number; perLevel: number; hobbyMultiplier: number };
    maxPerSpot: number;
    join: {
        friendBase: number;
        sameSkillBonus: number;
        hobbyBonus: number;
        /** 好感每季每位武將上限（換季歸零） */
        seasonCapPerGeneral: number;
        /** 好感每季合計上限（換季歸零） */
        seasonCapTotal: number;
        cooldownSlots: number;
        expBase: number;
        expSameSkillBonus: number;
        expDailyCap: number;
    };
}

export const STREET_PRACTICE_DATA = practiceJson as unknown as StreetPracticeData;

/** 一天幾個時段（與 LifeSlot 1～7 一致） */
export const SLOTS_PER_DAY = 7;

/** 武將（或玩家）的技能資料：skills＝skillId→等級，hobby＝愛好技能（同 life-skills-profile.json 格式） */
export interface PracticeSkillProfile {
    skills: Readonly<Record<string, number>>;
    hobby?: readonly string[];
}

/** 時間：dayKey＝遊戲天序號（整數）、hourSlot＝時段 1～7、seasonIndex＝季序號（第一季＝1，供景點解鎖判斷） */
export interface PracticeTime {
    dayKey: number;
    hourSlot: number;
    seasonIndex: number;
}

export interface PracticeSpotPick {
    generalId: string;
    skillId: string;
    spotId: string;
    hotspotId: string;
}

export interface PracticeRosterEntry {
    generalId: string;
    profile: PracticeSkillProfile;
}

function clampSlot(slot: number): number {
    return Math.min(SLOTS_PER_DAY, Math.max(1, Math.floor(Number.isFinite(slot) ? slot : 1)));
}

/**
 * 此刻武將去哪個店面練哪項技能；不去（作息沒空、沒有可練技能、可練的店面都在籌備中）回 null。
 * 候選＝熟練 ≥ 1 或列為愛好的技能，且入口目前可玩（未到開放季、景點籌備中者排除）。
 */
export function pickPracticeSpot(
    generalId: string,
    hourSlot: number,
    profile: PracticeSkillProfile,
    entryMap: readonly SkillEntry[] = listSkillEntries(),
    opts: { dayKey?: number; seasonIndex?: number; data?: StreetPracticeData } = {},
): PracticeSpotPick | null {
    const data = opts.data ?? STREET_PRACTICE_DATA;
    const slot = clampSlot(hourSlot);
    const dayKey = opts.dayKey ?? 0;
    const seasonIndex = opts.seasonIndex ?? 1;
    if (!generalId) return null;

    const hobby = new Set(profile.hobby ?? []);
    const cands: { entry: SkillEntry; w: number }[] = [];
    for (const entry of entryMap) {
        const level = profile.skills[entry.skillId] ?? 0;
        const isHobby = hobby.has(entry.skillId);
        if (!(level >= 1) && !isHobby) continue;
        if (!entryAvailability(entry, { seasonIndex }).playable) continue;
        const sw = data.skillWeight;
        const w = (sw.base + sw.perLevel * Math.max(0, level)) * (isHobby ? sw.hobbyMultiplier : 1);
        if (w > 0) cands.push({ entry, w });
    }
    if (cands.length === 0) return null;

    const rng = makeRng(`practice|${dayKey}|${generalId}|${slot}`);
    const chance = data.chanceByPeriod[periodOfSlot(slot)] ?? 0;
    if (rng() >= chance) return null;
    const i = pickWeighted(cands.map((c) => c.w), rng);
    if (i < 0) return null;
    const e = cands[i].entry;
    return { generalId, skillId: e.skillId, spotId: e.spotId, hotspotId: e.hotspotId };
}

/**
 * 某店面此刻在練習的武將（上限 maxPerSpot，依武將 id 排序保證穩定；超出者當作沒來）。
 */
export function listPracticingGenerals(
    spotId: string,
    time: PracticeTime,
    roster: readonly PracticeRosterEntry[],
    entryMap: readonly SkillEntry[] = listSkillEntries(),
    data: StreetPracticeData = STREET_PRACTICE_DATA,
): PracticeSpotPick[] {
    const out: PracticeSpotPick[] = [];
    for (const r of roster) {
        const pick = pickPracticeSpot(r.generalId, time.hourSlot, r.profile, entryMap, { dayKey: time.dayKey, seasonIndex: time.seasonIndex, data });
        if (pick && pick.spotId === spotId) out.push(pick);
    }
    out.sort((a, b) => (a.generalId < b.generalId ? -1 : a.generalId > b.generalId ? 1 : 0));
    return out.slice(0, Math.max(0, data.maxPerSpot));
}

// ───────── 存檔欄位 ─────────

export interface LifePracticeJoinState {
    /** 目前計算每日上限的天序號；換天自動歸零（熟練用） */
    dayKey: number;
    /** 目前計算季上限的季序號；換季自動歸零（好感用）；舊檔缺欄位為 0＝視為新季 */
    seasonIndex: number;
    /** 本季各武將已得友誼 */
    friendToday: Record<string, number>;
    /** 今天已得熟練（經驗） */
    expToday: number;
    /** `${generalId}|${skillId}` → 最近一次一起練的時間序號（dayKey*7+時段）；用於冷卻 */
    lastJoin: Record<string, number>;
}

export function emptyPracticeJoinState(): LifePracticeJoinState {
    return { dayKey: 0, seasonIndex: 0, friendToday: {}, expToday: 0, lastJoin: {} };
}

function nonNegInt(v: unknown): number | null {
    return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null;
}

/** 讀檔：格式不對或缺欄位回空狀態；舊檔沒有此欄位走這裡 */
export function normalizePracticeJoinState(raw: unknown): LifePracticeJoinState {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyPracticeJoinState();
    const r = raw as Partial<LifePracticeJoinState>;
    const friendToday: Record<string, number> = {};
    if (r.friendToday && typeof r.friendToday === 'object') {
        for (const [id, v] of Object.entries(r.friendToday)) {
            const n = nonNegInt(v);
            if (n !== null && n > 0) friendToday[id] = n;
        }
    }
    const lastJoin: Record<string, number> = {};
    if (r.lastJoin && typeof r.lastJoin === 'object') {
        for (const [k, v] of Object.entries(r.lastJoin)) {
            const n = nonNegInt(v);
            if (n !== null) lastJoin[k] = n;
        }
    }
    return { dayKey: nonNegInt(r.dayKey) ?? 0, seasonIndex: nonNegInt(r.seasonIndex) ?? 0, friendToday, expToday: nonNegInt(r.expToday) ?? 0, lastJoin };
}

/** 空狀態不寫進存檔（保持舊存檔格式不變） */
export function isEmptyPracticeJoinState(s: LifePracticeJoinState): boolean {
    return s.dayKey === 0 && s.seasonIndex === 0 && s.expToday === 0 && Object.keys(s.friendToday).length === 0 && Object.keys(s.lastJoin).length === 0;
}

// ───────── 一起練 ─────────

/** 台詞 key（zhTW 見 i18n-requests/PROG-2-12265.json，畫面端用 tr(key, zhTW) 取字） */
export const PRACTICE_LINE_KEYS = {
    together: 'life.practice.join.together',
    sameSkill: 'life.practice.join.same_skill',
    hobby: 'life.practice.join.hobby',
    capped: 'life.practice.join.capped',
    cooldown: 'life.practice.join.cooldown',
    notHere: 'life.practice.join.not_here',
} as const;

export type JoinRefusal = 'not_practicing' | 'cooldown';

export interface JoinContext {
    time: PracticeTime;
    /** 該武將的技能資料（判斷他此刻是否在練、是否愛好） */
    generalProfile: PracticeSkillProfile;
    entryMap?: readonly SkillEntry[];
    data?: StreetPracticeData;
}

export interface JoinResult {
    ok: boolean;
    reason?: JoinRefusal;
    /** 友誼增量（已套每日上限，可為 0） */
    friendshipDelta: number;
    /** 熟練（經驗）增量，給玩家（已套每日上限，可為 0） */
    skillExpDelta: number;
    /** 台詞 key（拒絕時為提示 key） */
    lineKey: string;
    sameSkill: boolean;
    /** 友誼或熟練被每日上限截斷 */
    capped: boolean;
    /** 結算後的新狀態（拒絕時原樣回傳同一個物件） */
    state: LifePracticeJoinState;
}

/**
 * 玩家點一下「一起練」。須該武將此刻真的在練這項技能，且距上次一起練已過冷卻。
 * player.skills 有該技能（等級 ≥ 1）即算同技能，友誼與熟練都有加成。
 */
export function joinPractice(
    state: LifePracticeJoinState,
    player: PracticeSkillProfile,
    generalId: string,
    skillId: string,
    ctx: JoinContext,
): JoinResult {
    const data = ctx.data ?? STREET_PRACTICE_DATA;
    const j = data.join;
    const refuse = (reason: JoinRefusal, lineKey: string): JoinResult => ({
        ok: false, reason, friendshipDelta: 0, skillExpDelta: 0, lineKey, sameSkill: false, capped: false, state,
    });

    const pick = pickPracticeSpot(generalId, ctx.time.hourSlot, ctx.generalProfile, ctx.entryMap, {
        dayKey: ctx.time.dayKey, seasonIndex: ctx.time.seasonIndex, data,
    });
    if (!pick || pick.skillId !== skillId) return refuse('not_practicing', PRACTICE_LINE_KEYS.notHere);

    const seq = ctx.time.dayKey * SLOTS_PER_DAY + clampSlot(ctx.time.hourSlot);
    const joinKey = `${generalId}|${skillId}`;
    const last = state.lastJoin[joinKey];
    if (last !== undefined && seq - last < j.cooldownSlots) return refuse('cooldown', PRACTICE_LINE_KEYS.cooldown);

    // 換季歸零好感計數；換天歸零熟練計數
    const sameSeason = state.seasonIndex === ctx.time.seasonIndex;
    const sameDay = state.dayKey === ctx.time.dayKey;
    const friendToday = sameSeason ? { ...state.friendToday } : {};
    const expToday = sameDay ? state.expToday : 0;

    const sameSkill = (player.skills[skillId] ?? 0) >= 1;
    const isHobby = (ctx.generalProfile.hobby ?? []).includes(skillId);
    const wantFriend = j.friendBase + (sameSkill ? j.sameSkillBonus : 0) + (isHobby ? j.hobbyBonus : 0);
    const wantExp = j.expBase + (sameSkill ? j.expSameSkillBonus : 0);

    const gTotal = Object.values(friendToday).reduce((a, b) => a + b, 0);
    const friendRoom = Math.max(0, Math.min(j.seasonCapPerGeneral - (friendToday[generalId] ?? 0), j.seasonCapTotal - gTotal));
    const friendshipDelta = Math.min(wantFriend, friendRoom);
    const skillExpDelta = Math.min(wantExp, Math.max(0, j.expDailyCap - expToday));
    const capped = friendshipDelta < wantFriend || skillExpDelta < wantExp;

    if (friendshipDelta > 0) friendToday[generalId] = (friendToday[generalId] ?? 0) + friendshipDelta;
    const lastJoin: Record<string, number> = {};
    for (const [k, v] of Object.entries(state.lastJoin)) if (seq - v < j.cooldownSlots) lastJoin[k] = v;
    lastJoin[joinKey] = seq;

    const lineKey = friendshipDelta === 0 ? PRACTICE_LINE_KEYS.capped
        : isHobby ? PRACTICE_LINE_KEYS.hobby
            : sameSkill ? PRACTICE_LINE_KEYS.sameSkill
                : PRACTICE_LINE_KEYS.together;

    return {
        ok: true, friendshipDelta, skillExpDelta, lineKey, sameSkill, capped,
        state: { dayKey: ctx.time.dayKey, seasonIndex: ctx.time.seasonIndex, friendToday, expToday: expToday + skillExpDelta, lastJoin },
    };
}

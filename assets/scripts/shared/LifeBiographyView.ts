/**
 * LifeBiographyView — 人物小傳的資料層（純函式，唯讀；不做畫面、不寫存檔、不影響價格或付費）。
 *
 * 輸入：現有的存檔狀態（lordSum／lordDeeds 讀取、lifeProfile 讀取、撞上紀錄讀取）與目前季數。
 * 輸出：熟悉度等級＋該等級可見的各段資料；看不到的段一律是空值，畫面不得自行補。
 *
 * 熟悉度（暫定，待定案）：只用「相處」來算，集中在 familiarityLevel 與 BIO_LEVEL_RULES，可整段換掉。
 *   - 相處次數：lordSum 各動作次數加總，不計發俸（payroll）。
 *   - 最長連續天數：lordSum 的 maxStreak。
 *   - 不使用喜愛度與停留推算（LordDeedsStore 守門測試禁止外部讀取），也不用送禮權重。
 * 熟悉度只決定小傳顯示到哪一段，不得用於價格、促銷、付費解鎖或任何付費對象判斷。
 *
 * 玩家可見文字：本檔只回代號與數字（動作、地點、關係、事件、原因皆為代號），文字由畫面端查 i18n。
 * 不捏造：沒有紀錄的欄位回空值；緣由與年季在關係為縮行時回 null。
 * 天生傾向不在 lifeProfile 內：traitDelta 只回與天生值的差，天生值由呼叫端另算後相加。
 */
import { readLifeEncounters, readLifeProfile, type LifeProfileState } from './LifeProfileStore';
import { recent, summary } from './LordDeedsStore';
import { LIFE_TRAITS, type LifeTrait, type TraitVector } from './LifeProfileCodec';

export type BioLevel = 1 | 2 | 3 | 4 | 5;

export type BioSection =
    | 'basic' | 'firstMeet' | 'actions' | 'deeds' | 'places'
    | 'traits' | 'jobSkills' | 'events' | 'bonds' | 'grudges' | 'encounters';

export const BIO_SECTIONS: readonly BioSection[] = [
    'basic', 'firstMeet', 'actions', 'deeds', 'places',
    'traits', 'jobSkills', 'events', 'bonds', 'grudges', 'encounters',
];

/** 每段最低熟悉度（對應待定表；高級包含低級全部） */
export const BIO_SECTION_MIN_LEVEL: Readonly<Record<BioSection, BioLevel>> = Object.freeze({
    basic: 1,
    firstMeet: 1,
    actions: 2,
    deeds: 2,
    places: 2,
    traits: 3,
    jobSkills: 3,
    events: 3,
    bonds: 4,
    grudges: 5,
    encounters: 5,
});

/** 暫定門檻：達到該級需同時滿足相處次數與最長連續天數（數字待定，只改這裡） */
export const BIO_LEVEL_RULES: ReadonlyArray<{ level: BioLevel; interactions: number; maxStreak: number }> = Object.freeze([
    { level: 2, interactions: 3, maxStreak: 0 },
    { level: 3, interactions: 12, maxStreak: 3 },
    { level: 4, interactions: 30, maxStreak: 7 },
    { level: 5, interactions: 60, maxStreak: 14 },
]);

/** 相處次數不計的動作（發俸是制度行為，不算往來） */
const UNCOUNTED_ACTIONS: ReadonlySet<string> = new Set<string>(['payroll']);

/** 「最近幾件往來」的筆數（暫定） */
export const BIO_RECENT_DEEDS = 5;
/** 「常去哪裡」顯示幾處（暫定） */
export const BIO_PLACE_SHOW = 3;
/** 近況大事只顯示這幾類（敗仗、成親、得子、結義、喪親、打工、吵架、和好、得獎） */
const BIO_EVENT_TYPES: ReadonlySet<string> = new Set<string>(['defeat', 'married', 'childBorn', 'sworn', 'kinDeath', 'worked', 'workGreat', 'quarrel', 'reconcile', 'rewarded', 'beautyFirst', 'beautyPlace']);
/** 結交類關係（4 級起可見） */
const BIO_BOND_KINDS: ReadonlySet<string> = new Set<string>(['married', 'sworn', 'companion', 'gratitude', 'mentor']);

export interface BioFamiliarityFacts {
    /** 相處次數（已排除不計的動作） */
    interactions: number;
    /** 最長連續往來天數 */
    maxStreak: number;
}

/**
 * 熟悉度等級（可換的單一入口）。輸入只用計數，計數只增不減，所以等級不會因此回落。
 * 「只升不降」是否成立仍待定案；目前由計數推算，等同只升。
 */
export function familiarityLevel(facts: BioFamiliarityFacts): BioLevel {
    let level: BioLevel = 1;
    for (const rule of BIO_LEVEL_RULES) {
        if (facts.interactions >= rule.interactions && facts.maxStreak >= rule.maxStreak) level = rule.level;
    }
    return level;
}

/** 還差什麼才看得到某一段：times＝再往來幾次；days＝要連續往來幾天（已達標給 0） */
export interface UnlockNeed { times: number; days: number }

/** 照熟悉度真實門檻算；已解鎖回 null */
export function bioUnlockNeed(
    section: BioSection,
    sum: { actions: ReadonlyArray<{ kind: string; count: number }>; maxStreak: number },
): UnlockNeed | null {
    let interactions = 0;
    for (const a of sum.actions) if (!UNCOUNTED_ACTIONS.has(a.kind)) interactions += a.count;
    const need = BIO_SECTION_MIN_LEVEL[section];
    if (familiarityLevel({ interactions, maxStreak: sum.maxStreak }) >= need) return null;
    const rule = BIO_LEVEL_RULES.filter((r) => r.level === need)[0];
    return { times: Math.max(0, rule.interactions - interactions), days: sum.maxStreak < rule.maxStreak ? rule.maxStreak : 0 };
}

export interface BioActionRow {
    kind: string;
    count: number;
    lastSeason: number;
}

export interface BioDeedRow {
    kind: string;
    target: string;
    result: string;
    season: number;
}

export interface BioPlaceRow {
    id: string;
    count: number;
}

export interface BioEventRow {
    type: string;
    season: number;
    target: string;
}

export interface BioBondRow {
    kind: string;
    target: string;
}

export interface BioGrudgeRow {
    target: string;
    /** 原因代號；縮行後為 null */
    cause: string | null;
    /** 結仇季；縮行後為 null */
    season: number | null;
}

export interface LifeBiographyView {
    generalId: string;
    level: BioLevel;
    /** 各段是否對這一級可見（畫面用；不可見的段資料皆為空值） */
    visible: Readonly<Record<BioSection, boolean>>;
    firstMeet: { season: number; minute: number } | null;
    actions: BioActionRow[];
    deeds: BioDeedRow[];
    places: BioPlaceRow[];
    traitDelta: Partial<TraitVector>;
    job: string;
    skills: string[];
    events: BioEventRow[];
    bonds: BioBondRow[];
    grudges: BioGrudgeRow[];
    /** 本季和仇人狹路相逢的次數（只算本季） */
    encounters: number;
}

export interface LifeBiographyInput {
    state: LifeProfileState;
    generalId: string;
    /** 目前累計季數（撞上紀錄只算這一季） */
    season: number;
}

/**
 * 組出一位武將的小傳資料。唯讀：不改 state。沒有任何紀錄時回傳 1 級、各段空值。
 */
export function buildLifeBiography(input: LifeBiographyInput): LifeBiographyView {
    const { state, generalId, season } = input;
    const sum = summary(state, generalId);
    const profile = readLifeProfile(state, generalId);

    let interactions = 0;
    for (const a of sum.actions) if (!UNCOUNTED_ACTIONS.has(a.kind)) interactions += a.count;
    const level = familiarityLevel({ interactions, maxStreak: sum.maxStreak });

    const visible = {} as Record<BioSection, boolean>;
    for (const key of BIO_SECTIONS) visible[key] = level >= BIO_SECTION_MIN_LEVEL[key];

    const view: LifeBiographyView = {
        generalId,
        level,
        visible,
        firstMeet: null,
        actions: [],
        deeds: [],
        places: [],
        traitDelta: {},
        job: '',
        skills: [],
        events: [],
        bonds: [],
        grudges: [],
        encounters: 0,
    };

    if (visible.firstMeet) {
        for (const a of sum.actions) {
            const cur = view.firstMeet;
            if (cur === null || a.firstSeason < cur.season || (a.firstSeason === cur.season && a.firstMinute < cur.minute)) {
                view.firstMeet = { season: a.firstSeason, minute: a.firstMinute };
            }
        }
    }

    if (visible.actions) {
        view.actions = sum.actions.map((a) => ({ kind: a.kind, count: a.count, lastSeason: a.lastSeason }));
    }

    if (visible.deeds) {
        view.deeds = recent(state, generalId, BIO_RECENT_DEEDS).map((r) => ({
            kind: r.kind, target: r.target, result: r.result, season: r.season,
        }));
    }

    if (profile && visible.places) {
        view.places = profile.places
            .map((p) => ({ id: p.id, count: p.count }))
            .sort((a, b) => b.count - a.count || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
            .slice(0, BIO_PLACE_SHOW);
    }

    if (profile && visible.traits) {
        const delta: Partial<TraitVector> = {};
        for (const t of LIFE_TRAITS as readonly LifeTrait[]) {
            const v = profile.traits[t];
            if (v !== undefined && v !== 0) delta[t] = v;
        }
        view.traitDelta = delta;
    }

    if (profile && visible.jobSkills) {
        view.job = profile.job;
        view.skills = profile.skills.slice();
    }

    if (profile && visible.events) {
        view.events = profile.events
            .filter((e) => BIO_EVENT_TYPES.has(e.type))
            .map((e) => ({ type: e.type, season: e.season, target: e.target }));
    }

    if (profile && visible.bonds) {
        view.bonds = profile.relations
            .filter((r) => BIO_BOND_KINDS.has(r.kind))
            .map((r) => ({ kind: r.kind, target: r.target }));
    }

    if (profile && visible.grudges) {
        view.grudges = profile.relations
            .filter((r) => r.kind === 'grudge')
            .map((r) => ({
                target: r.target,
                cause: r.brief ? null : r.cause,
                season: r.brief ? null : r.season,
            }));
    }

    if (visible.encounters) {
        const foes: ReadonlySet<string> = new Set<string>(
            profile ? profile.relations.filter((r) => r.kind === 'grudge').map((r) => r.target) : [],
        );
        let n = 0;
        for (const r of readLifeEncounters(state)) {
            if (r.season !== season) continue;
            if ((r.selfId === generalId && foes.has(r.enemyId)) || (r.enemyId === generalId && foes.has(r.selfId))) n += r.count ?? 1;
        }
        view.encounters = n;
    }

    return view;
}

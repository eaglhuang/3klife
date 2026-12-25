/**
 * LifeMiniModel.ts — 自主生活小互動的純邏輯（無 cc、無中文）：時段對應、依交情與個性挑人、三拍姿勢。
 * 資料：resources/data/life-mini-interactions.json。零台詞；不給獎勵、不改好感、不記事、不存檔。
 */
import type { StoryPersonality } from './LifeStoryFlow';

export type MiniRelation = 'friend' | 'rival' | 'stranger';
export type MiniPeriod = 'morning' | 'noon' | 'evening';
export type MiniChoice = 'greet' | 'cheer' | 'ignore';
export interface MiniBeat { a: string[]; b: string[]; ia: string; ib: string }
export interface MiniItem {
    id: string; place: string; period: MiniPeriod; roles: StoryPersonality[];
    needs?: MiniRelation; props?: boolean;
    beats: MiniBeat[];
    outcomes?: { friend: MiniBeat; rival: MiniBeat };
    reactions: Record<MiniChoice, MiniBeat>;
}
/** 打工情境（依店與打工結果）；actors=1 時 b 那一側是空的 */
export interface MiniWorkItem { id: string; shop: string; grade: 'great' | 'ok' | 'flop'; actors: 1 | 2; beats: MiniBeat[] }
/** 天氣粒子種類（與街上天氣層同名） */
export type MiniWeatherKind = 'rain' | 'snow' | 'fog' | 'sakura' | 'maple' | 'lightning';
/** 照冷卻偶爾演一次的演出（天氣、店裡日常） */
export interface MiniTimedItem {
    id: string; roles: StoryPersonality[]; needs?: MiniRelation;
    cooldownSec: number; actors: 1 | 2; beats: MiniBeat[];
}
export interface MiniWeatherItem extends MiniTimedItem { weather: MiniWeatherKind }
/** 店裡（或大街）的日常片段 */
export interface MiniDailyItem extends MiniTimedItem { shop: string }
/** 習慣成立時不做的狀況 */
export type HabitSkip = 'quarrel' | 'rain' | 'thunder' | 'working' | 'running' | 'sleeping' | 'praying' | 'resting' | 'mourning' | 'sworn'
    | 'bookshop' | 'tavern' | 'alone' | 'night' | 'home' | 'study' | 'battle' | 'retreat' | 'ceremony' | 'full';
/** 武將習慣小動作：bind＝身分代號或個性字樣；at＝要在哪（店 id，或 door＝任一店門口） */
export interface MiniHabit { id: string; bind: string; intervalSec: number; skip: HabitSkip[]; near?: boolean; at?: string[]; beats: MiniBeat[] }
export interface MiniFile {
    periodSlots: Record<MiniPeriod, number[]>; items: MiniItem[]; work: MiniWorkItem[]; weather: MiniWeatherItem[]; daily: MiniDailyItem[];
    passerby: MiniPasserbyItem[];
    habitLords: string[]; habitTypes: Record<StoryPersonality, string[]>; habits: MiniHabit[];
}

export const MINI_BEAT_SEC = 1.6;
export const MINI_REACT_SEC = 1.6;
export const MINI_ASK_SEC = 6;

export function periodOfSlot(file: MiniFile, slot: number): MiniPeriod {
    if (file.periodSlots.morning.indexOf(slot) >= 0) return 'morning';
    return file.periodSlots.noon.indexOf(slot) >= 0 ? 'noon' : 'evening';
}

export function itemsAt(file: MiniFile, place: string, slot: number): MiniItem[] {
    const period = periodOfSlot(file, slot);
    return file.items.filter((i) => i.place === place && i.period === period);
}

export interface MiniPerson { id: string; personality: StoryPersonality }
export interface MiniPick { item: MiniItem; a: string; b: string; relation: MiniRelation; score: number }

/** 有交情（好友／對頭）的兩人優先 */
export function bondScore(relation: MiniRelation): number {
    return relation === 'friend' ? 1.5 : relation === 'rival' ? 1 : 0;
}

/**
 * 從在場的人裡挑一則與兩位演員（甲、乙）：個性對上角色加分、有交情加分、剛演過的扣分，再加少量亂數。
 * 要求好友／對頭的只給符合的兩人；沒有可演的回 null。
 */
export function pickMini(
    items: readonly MiniItem[], people: readonly MiniPerson[], relationOf: (a: string, b: string) => MiniRelation,
    rnd: () => number, recent: readonly string[] = [],
): MiniPick | null {
    let best: MiniPick | null = null;
    let top = -Infinity;
    for (let x = 0; x < people.length; x++) {
        for (let y = 0; y < people.length; y++) {
            if (x === y) continue;
            const a = people[x];
            const b = people[y];
            const relation = relationOf(a.id, b.id);
            for (let k = 0; k < items.length; k++) {
                const item = items[k];
                if (item.needs && item.needs !== relation) continue;
                const fit = (a.personality === item.roles[0] ? 2 : 0) + (b.personality === item.roles[1] ? 2 : 0);
                const score = fit + bondScore(relation) - (recent.indexOf(item.id) >= 0 ? 4 : 0) + rnd() * 2;
                if (score > top) { top = score; best = { item, a: a.id, b: b.id, relation, score }; }
            }
        }
    }
    return best;
}

/** 第三拍依交情換結局 */
export function miniBeats(item: MiniItem, relation: MiniRelation): MiniBeat[] {
    const end = item.outcomes && relation !== 'stranger' ? item.outcomes[relation] : item.beats[2];
    return [item.beats[0], item.beats[1], end];
}

/** dx＝往對方靠近的身寬倍數；dy＝身高倍數；away＝背對對方 */
export interface MiniPose { dx: number; dy: number; sx: number; sy: number; away: boolean; low?: boolean }
export const REST_POSE: MiniPose = { dx: 0, dy: 0, sx: 1, sy: 1, away: false };

const SHIFT: Readonly<Record<string, number>> = { fwd: 0.2, ret: -0.25, chase: 0.6, leave: -1 };

function applyOp(base: MiniPose, op: string, t: number): MiniPose {
    const p = { ...base };
    const wave = Math.sin(Math.PI * t);
    if (op === 'in') p.dx = base.dx - 0.6 * (1 - t);
    else if (SHIFT[op] !== undefined) { p.dx = base.dx + SHIFT[op] * t; if (op === 'leave') p.away = true; if (op === 'chase') p.away = false; }
    else if (op === 'crouch') p.low = true;
    else if (op === 'rise') p.low = false;
    else if (op === 'back') p.away = true;
    else if (op === 'face') p.away = false;
    else if (op === 'hop') p.dy = 0.14 * wave;
    else if (op === 'hop2') p.dy = 0.14 * Math.abs(Math.sin(2 * Math.PI * t));
    else if (op === 'squash') { p.sx = 1 + 0.12 * wave; p.sy = 1 - 0.15 * wave; }
    else if (op === 'stretch') { p.sx = 1 - 0.08 * wave; p.sy = 1 + 0.15 * wave; }
    else if (op === 'sway') p.dx = base.dx + 0.1 * Math.sin(4 * Math.PI * t);
    else if (op === 'spin') p.away = t > 0.25 && t < 0.75 ? !base.away : base.away;
    return p;
}

/** 先套完前面各拍，再演第 index 拍到 t（0..1）；位移與轉向會累積，彈跳與縮放做完回原樣 */
export function poseAt(beats: readonly MiniBeat[], side: 'a' | 'b', index: number, t: number): MiniPose {
    let pose = REST_POSE;
    for (let i = 0; i <= index && i < beats.length; i++) {
        const ops = beats[i][side];
        const u = (i < index ? 1 : Math.max(0, Math.min(1, t))) * ops.length;
        for (let k = 0; k < ops.length && u > k; k++) {
            const local = Math.min(1, u - k);
            const next = applyOp(pose, ops[k], local);
            pose = local >= 1 ? { ...next, dy: 0, sx: 1, sy: 1 } : next;
        }
    }
    // 蹲低（閃到腰）會一直維持到 rise
    return pose.low ? { ...pose, sx: 1.12, sy: 0.82 } : pose;
}

/** 這家店、這個打工結果對應的那一則；沒有資料回 null */
export function pickWorkMini(items: readonly MiniWorkItem[], shop: string, grade: string): MiniWorkItem | null {
    return items.find((i) => i.shop === shop && i.grade === grade) ?? null;
}

/** 兩則天氣行為／日常片段之間至少隔幾秒（避免接連演完） */
export const MINI_WEATHER_GAP_SEC = 15;

/** 街上畫出的天氣粒子決定行為池：打雷天（雨＋閃電）用閃電池；沒有天氣回 null */
export function weatherPoolOf(effects: readonly MiniWeatherKind[]): MiniWeatherKind | null {
    return effects.indexOf('lightning') >= 0 ? 'lightning' : effects[0] ?? null;
}

export interface MiniTimedPick<T extends MiniTimedItem = MiniTimedItem> { item: T; a: string; b: string | null }

/** 這個場景此刻可演的：該店（大街）的日常片段，大街再加目前天氣池 */
export function timedItemsAt(file: MiniFile, place: string, pool: MiniWeatherKind | null): MiniTimedItem[] {
    const daily: MiniTimedItem[] = file.daily.filter((i) => i.shop === place);
    return daily.concat(file.weather.filter((i) => i.weather === pool));
}

/**
 * 挑一則與演員：冷卻中的不挑；雙人的要站得夠近、交情符合；個性對上加分。
 * lastAt＝各則上次開演的時刻（秒）。
 */
export function pickTimedMini<T extends MiniTimedItem>(
    items: readonly T[], people: readonly MiniPerson[],
    relationOf: (a: string, b: string) => MiniRelation, near: (a: string, b: string) => boolean,
    now: number, lastAt: Readonly<Record<string, number>>, rnd: () => number,
): MiniTimedPick<T> | null {
    let best: MiniTimedPick<T> | null = null;
    let top = -Infinity;
    for (const item of items) {
        if (lastAt[item.id] !== undefined && now - lastAt[item.id] < item.cooldownSec) continue;
        const jitter = rnd() * 3;
        for (const a of people) {
            const partners: (MiniPerson | null)[] = item.actors === 1 ? [null]
                : people.filter((b) => b.id !== a.id && near(a.id, b.id) && (!item.needs || relationOf(a.id, b.id) === item.needs));
            for (const b of partners) {
                const fit = (a.personality === item.roles[0] ? 2 : 0) + (b && b.personality === item.roles[1] ? 2 : 0);
                const score = fit + jitter + rnd();
                if (score > top) { top = score; best = { item, a: a.id, b: b ? b.id : null }; }
            }
        }
    }
    return best;
}

/** 兩個習慣小動作之間至少隔幾秒（全場） */
export const MINI_HABIT_GAP_SEC = 6;
/** 女性與學生只用這五種動作 */
const DEMURE_OPS: readonly string[] = ['still', 'sway', 'squash', 'stretch', 'hop'];

export interface HabitPerson {
    id: string; personality: StoryPersonality; age?: number; female?: boolean; role?: string;
    str?: number; int?: number; pol?: number; skills?: Readonly<Record<string, number>>;
}

const SKILL_IDENTITY: Readonly<Record<string, string>> = {
    smithing: 'artisan', decoction: 'healer', trading: 'merchant', music_tea: 'musician', singing: 'musician',
};

/** 身分代號；看不出來回 null（只有個性習慣） */
export function habitIdentityOf(p: HabitPerson, lords: readonly string[]): string | null {
    if (lords.indexOf(p.id) >= 0) return 'lord';
    if (p.age !== undefined && p.age >= 50) return 'elder';
    if (p.age !== undefined && p.age < 20) return 'student';
    const best = Object.keys(SKILL_IDENTITY).filter((k) => (p.skills?.[k] ?? 0) >= 2)
        .sort((x, y) => p.skills![y] - p.skills![x])[0];
    if (best) return SKILL_IDENTITY[best];
    if (p.role === 'Combat' || p.role === 'Warrior') return 'warrior';
    if (p.role === 'Advisor' || p.role === 'Planner' || ((p.int ?? 0) >= 80 && (p.int ?? 0) > (p.str ?? 0))) return 'strategist';
    return (p.pol ?? 0) >= 70 ? 'official' : null;
}

/** 這位武將的個性字樣（好動、沈穩…）；同一人固定 */
export function traitOf(file: MiniFile, id: string, personality: StoryPersonality): string {
    let seed = 0;
    for (let i = 0; i < id.length; i++) seed = (seed * 31 + id.charCodeAt(i)) >>> 0;
    const names = file.habitTypes[personality];
    return names[seed % names.length];
}

/** 女性與學生：不在五種動作內的換成站定 */
export function demureOps(p: HabitPerson, lords: readonly string[], ops: readonly string[]): string[] {
    const demure = !!p.female || habitIdentityOf(p, lords) === 'student';
    return ops.map((op) => (!demure || DEMURE_OPS.indexOf(op) >= 0 ? op : 'still'));
}

/** 這位武將的習慣：身分一個（看得出來才有）＋個性一個；同一人固定 */
export function habitsOf(file: MiniFile, p: HabitPerson): MiniHabit[] {
    const binds = [habitIdentityOf(p, file.habitLords), traitOf(file, p.id, p.personality)];
    return file.habits.filter((h) => binds.indexOf(h.bind) >= 0).map((h) => (
        { ...h, beats: h.beats.map((b) => ({ ...b, a: demureOps(p, file.habitLords, b.a) })) }));
}

/**
 * 到點而且沒被略過的習慣；第一次看到只排時間（不立刻做）。
 * due＝各人各習慣下次可做的時刻（秒），呼叫端保存、不進存檔。
 */
export function dueHabit(
    habits: readonly MiniHabit[], personId: string, facts: ReadonlySet<HabitSkip>, spots: ReadonlySet<string>, hasNear: boolean,
    now: number, due: Record<string, number>, rnd: () => number,
): MiniHabit | null {
    for (const h of habits) {
        const key = `${personId}|${h.id}`;
        if (due[key] === undefined) { due[key] = now + h.intervalSec * (0.2 + 0.8 * rnd()); continue; }
        if (now < due[key] || h.skip.some((s) => facts.has(s))) continue;
        if (h.near && !hasNear) continue;
        if (h.at && !h.at.some((a) => spots.has(a))) continue;
        return h;
    }
    return null;
}

/**
 * 大街路人小片段（無名百姓）；weather／period 是出現條件；hero＝演完後旁邊同個性武將的反應。
 * art＝各演員要用的路人 Q 圖檔名（'*'＝一般百姓都行）；沒有 art＝找不到現成圖，不播。
 */
export interface MiniPasserbyItem {
    id: string; actors: 1 | 2; sec: number; weather?: MiniWeatherKind; period?: MiniPeriod; art?: string[];
    beats: MiniBeat[]; hero?: { trait: string; ops: string[] };
}
/** 兩段路人小片段之間至少隔幾秒（全街一次只演一段） */
export const MINI_PASSERBY_GAP_SEC = 30;
/** 同一段至少隔幾秒才再演 */
export const MINI_PASSERBY_COOLDOWN_SEC = 120;

/** 目前天氣與時段下能演的路人片段 */
export function passerbyItemsAt(
    items: readonly MiniPasserbyItem[], weathers: readonly MiniWeatherKind[], period: MiniPeriod,
): MiniPasserbyItem[] {
    return items.filter((i) => (!i.weather || weathers.indexOf(i.weather) >= 0) && (!i.period || i.period === period));
}

/**
 * 挑一段與路人（編號）：冷卻中不挑；圖要合身分；雙人的要站得夠近；湊不到人回 null。
 * walkers＝此刻可上場（沒在說話、沒被任何東西蓋住）的路人。
 */
export function pickPasserbySkit(
    items: readonly MiniPasserbyItem[], walkers: readonly number[], artOf: (i: number) => string | null,
    near: (a: number, b: number) => boolean, now: number, lastAt: Readonly<Record<string, number>>, rnd: () => number,
): { item: MiniPasserbyItem; who: number[] } | null {
    const fits = (want: string, i: number): boolean => {
        const art = artOf(i);
        return !!art && (want === '*' ? art !== 'yamen_constable' : art === want);
    };
    const castOf = (item: MiniPasserbyItem): number[][] => {
        const art = item.art;
        if (!art || art.length !== item.actors) return [];
        const out: number[][] = [];
        for (const a of walkers) {
            if (!fits(art[0], a)) continue;
            if (item.actors === 1) { out.push([a]); continue; }
            for (const b of walkers) if (a !== b && fits(art[1], b) && near(a, b)) out.push([a, b]);
        }
        return out;
    };
    const open = items.filter((i) => lastAt[i.id] === undefined || now - lastAt[i.id] >= MINI_PASSERBY_COOLDOWN_SEC)
        .map((item) => ({ item, casts: castOf(item) })).filter((o) => o.casts.length > 0);
    if (open.length === 0) return null;
    const at = <T>(list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(rnd() * list.length))];
    const pick = at(open);
    return { item: pick.item, who: at(pick.casts) };
}

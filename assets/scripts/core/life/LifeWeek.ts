/**
 * LifeWeek — 「一週劇情」故事檔（life-week.v1）的讀取與推算（純 TS，不 import cc、不碰存檔、不放中文）。
 *
 * 讀一則故事＋已選清單 → 每天畫面、交情、結局。全部由已選清單即時算出，改任一天只要換清單重算。
 * 條件沿用 shared/foundation/Condition：旗標 `pick.<天>.<選項id>`、數值 `meter`、`count.<選項id>`（只算當天之前）。
 * 故事資料在 resources/data/life-weeks/；格式說明見 cloud/B-intel 分支的 docs/design/life-week-format-1226f.md。
 */
import { isLineBlockedFor } from '../systems/AdultGate';
import { ConditionError, createConditionEvaluator, type Condition, type ConditionFacts } from '../../shared/foundation/Condition';

export const LIFE_WEEK_SCHEMA = 'life-week.v1';
export const LIFE_WEEK_GENDER_SUFFIX = { male: 'he', female: 'she' } as const;

export interface LifeWeekActor {
    readonly who: string;
    readonly x: number;
    readonly pose?: readonly string[];
    readonly mood?: string;
    readonly moodX?: number;
    readonly when?: Condition;
}

export interface LifeWeekProp {
    readonly icon: string;
    readonly x: number;
    readonly h: number;
    readonly rot?: number;
    readonly lift?: number;
    readonly faded?: boolean;
    readonly front?: boolean;
    readonly when?: Condition;
}

/** 武將開口：引用台詞庫裡那位本人的一句（不放文字） */
export interface LifeWeekSay {
    readonly who: string;
    /** greet／request／thanks／mission_done／mission_fail＝affinity-lines；skill＝life-skill-lines */
    readonly lib: 'greet' | 'request' | 'thanks' | 'mission_done' | 'mission_fail' | 'skill';
    readonly stage?: 'stranger' | 'acquaint' | 'friend' | 'close';
    readonly index?: number;
    readonly skill?: string;
    readonly part?: 'start' | 'good' | 'fail_or_idle';
    readonly when?: Condition;
}

export interface LifeWeekVariant {
    readonly when?: Condition;
    readonly sceneId: string;
    readonly time: string;
    readonly actors: readonly LifeWeekActor[];
    readonly props?: readonly LifeWeekProp[];
    readonly fx?: string;
    readonly captionKey?: string;
    readonly says?: readonly LifeWeekSay[];
}

export interface LifeWeekOption {
    readonly id: string;
    readonly labelKey: string;
    readonly icon: string;
    readonly meter: number;
    /** 有寫＝依這個角色的性別在 labelKey 後接 .he／.she */
    readonly genderOf?: string;
    /** 選完後，下一天畫面先顯示這句結果 */
    readonly noteKey?: string;
}

export interface LifeWeekDay {
    readonly day: number;
    readonly variants: readonly LifeWeekVariant[];
    readonly choice?: { readonly options: readonly LifeWeekOption[] };
}

export interface LifeWeekEnding {
    readonly id: string;
    readonly when?: Condition;
    readonly shortKey: string;
    readonly titleKey?: string;
    readonly meterShow: number | 'single';
    readonly variants: readonly LifeWeekVariant[];
}

export interface LifeWeek {
    readonly schema: typeof LIFE_WEEK_SCHEMA;
    readonly id: string;
    readonly titleKey: string;
    /** 線索編號（之後照線索總表填）；只在內容資料，不進存檔，沒填不影響 */
    readonly clueId?: string;
    readonly cast: Readonly<Record<string, { readonly generalId: string }>>;
    readonly requires: { readonly minAge: number; readonly maxAge?: number; readonly seasons: readonly number[]; readonly when?: Condition };
    readonly tags?: readonly string[];
    readonly meter: { readonly start: number; readonly min: number; readonly max: number };
    readonly fallbackSceneId: string;
    readonly days: readonly LifeWeekDay[];
    readonly endings: readonly LifeWeekEnding[];
}

/** 已選清單：天 → 選項 id */
export type LifeWeekPicks = Readonly<Record<number, string>>;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isList = (v: unknown): v is unknown[] => Array.isArray(v) && v.length > 0;

const STAGED = ['greet', 'request', 'thanks'];
/** 一個畫面最多幾句開口（橫式再多會擠掉舞台） */
export const LIFE_WEEK_MAX_SAYS = 2;
const isSay = (s: unknown): boolean => {
    if (!isObj(s) || !isStr(s.who) || !isStr(s.lib)) return false;
    if (s.lib === 'skill') return isStr(s.skill) && ['start', 'good', 'fail_or_idle'].indexOf(s.part as string) >= 0;
    if (s.lib !== 'mission_done' && s.lib !== 'mission_fail' && STAGED.indexOf(s.lib) < 0) return false;
    if (STAGED.indexOf(s.lib) >= 0 && ['stranger', 'acquaint', 'friend', 'close'].indexOf(s.stage as string) < 0) return false;
    return isNum(s.index) && s.index >= 0;
};

const isVariant = (v: unknown): boolean => isObj(v) && isStr(v.sceneId) && isStr(v.time)
    && isList(v.actors) && v.actors.every((a) => isObj(a) && isStr(a.who) && isNum(a.x) && (a.pose === undefined || Array.isArray(a.pose)))
    && (v.props === undefined || (Array.isArray(v.props) && v.props.every((p) => isObj(p) && isStr(p.icon) && isNum(p.x) && isNum(p.h))))
    && (v.says === undefined || (Array.isArray(v.says) && v.says.length <= LIFE_WEEK_MAX_SAYS && v.says.every(isSay)));

const isOption = (o: unknown): boolean => isObj(o) && isStr(o.id) && isStr(o.labelKey) && isStr(o.icon) && isNum(o.meter);

const isDay = (d: unknown): boolean => isObj(d) && isNum(d.day) && isList(d.variants) && d.variants.every(isVariant)
    && (d.choice === undefined || (isObj(d.choice) && isList(d.choice.options) && d.choice.options.every(isOption)));

const isEnding = (e: unknown): boolean => isObj(e) && isStr(e.id) && isStr(e.shortKey)
    && (isNum(e.meterShow) || e.meterShow === 'single') && isList(e.variants) && e.variants.every(isVariant);

/** 讀一則故事；形狀不對回 null（呼叫端略過這一則、記 log）。內容正確性由檢查測試把關。 */
export function normalizeLifeWeek(raw: unknown): LifeWeek | null {
    if (!isObj(raw) || raw.schema !== LIFE_WEEK_SCHEMA || !isStr(raw.id) || !isStr(raw.titleKey) || !isStr(raw.fallbackSceneId)) return null;
    const { cast, requires, meter, days, endings } = raw;
    if (!isObj(cast) || !Object.keys(cast).length || !Object.keys(cast).every((k) => { const c = cast[k]; return isObj(c) && isStr(c.generalId); })) return null;
    if (!isObj(requires) || !isNum(requires.minAge) || !isList(requires.seasons) || !requires.seasons.every((s) => s === 1 || s === 2 || s === 3 || s === 4)) return null;
    if (raw.tags !== undefined && !(Array.isArray(raw.tags) && raw.tags.every(isStr))) return null;
    if (!isObj(meter) || !isNum(meter.start) || !isNum(meter.min) || !isNum(meter.max)) return null;
    if (!isList(days) || !days.every(isDay) || !isList(endings) || !endings.every(isEnding)) return null;
    const known = (who: unknown): boolean => who === undefined || Object.keys(cast).indexOf(who as string) >= 0;
    if (!(days as LifeWeekDay[]).every((d) => (d.choice?.options ?? []).every((o) => known(o.genderOf)))) return null;
    const variants = (days as LifeWeekDay[]).reduce<LifeWeekVariant[]>((all, d) => all.concat(d.variants), [])
        .concat((endings as LifeWeekEnding[]).reduce<LifeWeekVariant[]>((all, e) => all.concat(e.variants), []));
    if (!variants.every((v) => (v.says ?? []).every((s) => known(s.who)))) return null;
    return raw as unknown as LifeWeek;
}

export function choiceDays(week: LifeWeek): LifeWeekDay[] {
    return week.days.filter((d) => d.choice !== undefined);
}

const optionOf = (day: LifeWeekDay, id: string | undefined): LifeWeekOption | null =>
    day.choice?.options.find((o) => o.id === id) ?? null;

/** 第 day 天看得到的事實（只算之前的選擇；結局傳 days.length + 1） */
export function lifeWeekFacts(week: LifeWeek, picks: LifeWeekPicks, day: number): ConditionFacts & { meter: number } {
    const past = choiceDays(week).filter((d) => d.day < day)
        .map((d) => ({ day: d.day, option: optionOf(d, picks[d.day]) }))
        .filter((p): p is { day: number; option: LifeWeekOption } => p.option !== null);
    const sum = past.reduce((s, p) => s + p.option.meter, week.meter.start);
    const meter = Math.max(week.meter.min, Math.min(week.meter.max, sum));
    return {
        meter,
        getFlag: (key) => past.some((p) => key === `pick.${p.day}.${p.option.id}`),
        getNumber: (fact) => {
            if (fact === 'meter') return meter;
            if (fact.indexOf('count.') === 0) return past.filter((p) => p.option.id === fact.slice(6)).length;
            return undefined;
        },
    };
}

const evaluator = createConditionEvaluator();

/** 沒寫條件＝成立；條件寫錯＝不成立（檢查測試會先擋下） */
export function lifeWeekWhen(when: Condition | undefined, facts: ConditionFacts): boolean {
    if (when === undefined) return true;
    try {
        return evaluator.evaluate(when, facts);
    } catch (e) {
        if (e instanceof ConditionError) return false;
        throw e;
    }
}

/** 由上往下挑第一個成立的版本，並濾掉條件不成立的人物與道具 */
function screenOf(variants: readonly LifeWeekVariant[], facts: ConditionFacts): LifeWeekVariant | null {
    const v = variants.find((x) => lifeWeekWhen(x.when, facts));
    if (!v) return null;
    return {
        ...v,
        actors: v.actors.filter((a) => lifeWeekWhen(a.when, facts)),
        props: (v.props ?? []).filter((p) => lifeWeekWhen(p.when, facts)),
        says: (v.says ?? []).filter((s) => lifeWeekWhen(s.when, facts)),
    };
}

export interface LifeWeekPrevious { readonly day: number; readonly optionId: string; readonly icon: string; readonly daysAgo: number }

function previousPick(week: LifeWeek, picks: LifeWeekPicks, day: number): LifeWeekPrevious | null {
    let previous: LifeWeekPrevious | null = null;
    for (const c of choiceDays(week)) {
        const o = c.day < day ? optionOf(c, picks[c.day]) : null;
        if (o) previous = { day: c.day, optionId: o.id, icon: o.icon, daysAgo: day - c.day };
    }
    return previous;
}

export interface LifeWeekDayView {
    readonly day: number;
    readonly screen: LifeWeekVariant | null;
    readonly meter: number;
    readonly options: readonly LifeWeekOption[];
    readonly picked: string | null;
    /** 「昨天／前天」小牌：上一次做的選擇；相隔超過 2 天時畫面只畫圖示 */
    readonly previous: LifeWeekPrevious | null;
}

export function lifeWeekDayView(week: LifeWeek, picks: LifeWeekPicks, day: number): LifeWeekDayView | null {
    const d = week.days.find((x) => x.day === day);
    if (!d) return null;
    const facts = lifeWeekFacts(week, picks, day);
    return {
        day,
        screen: screenOf(d.variants, facts),
        meter: facts.meter,
        options: d.choice?.options ?? [],
        picked: optionOf(d, picks[day])?.id ?? null,
        previous: previousPick(week, picks, day),
    };
}

export function isLifeWeekComplete(week: LifeWeek, picks: LifeWeekPicks): boolean {
    return choiceDays(week).every((d) => optionOf(d, picks[d.day]) !== null);
}

export interface LifeWeekEndingView {
    readonly id: string;
    readonly shortKey: string;
    readonly titleKey?: string;
    readonly meterShow: number | 'single';
    readonly screen: LifeWeekVariant | null;
    /** 結局畫面（第 days.length＋1 天）的「昨天／前天」小牌 */
    readonly previous: LifeWeekPrevious | null;
}

/** 選擇沒做完回 null */
export function lifeWeekEnding(week: LifeWeek, picks: LifeWeekPicks): LifeWeekEndingView | null {
    if (!isLifeWeekComplete(week, picks)) return null;
    const day = week.days.length + 1;
    const facts = lifeWeekFacts(week, picks, day);
    const e = week.endings.find((x) => lifeWeekWhen(x.when, facts));
    return e ? { id: e.id, shortKey: e.shortKey, titleKey: e.titleKey, meterShow: e.meterShow, screen: screenOf(e.variants, facts), previous: previousPick(week, picks, day) } : null;
}

export function lifeWeekLabelKey(option: LifeWeekOption, genderOfWho: (who: string) => 'male' | 'female'): string {
    return option.genderOf === undefined ? option.labelKey : `${option.labelKey}.${LIFE_WEEK_GENDER_SUFFIX[genderOfWho(option.genderOf)]}`;
}

/** 這則故事會用到的全部翻譯鍵（性別鍵依目前 cast 的性別展開） */
export function lifeWeekTextKeys(week: LifeWeek, genderOfWho: (who: string) => 'male' | 'female'): string[] {
    const keys = [week.titleKey];
    for (const d of week.days) {
        for (const o of d.choice?.options ?? []) {
            keys.push(lifeWeekLabelKey(o, genderOfWho));
            if (o.noteKey) keys.push(o.noteKey);
        }
        for (const v of d.variants) if (v.captionKey) keys.push(v.captionKey);
    }
    for (const e of week.endings) {
        keys.push(e.shortKey);
        if (e.titleKey) keys.push(e.titleKey);
        for (const v of e.variants) if (v.captionKey) keys.push(v.captionKey);
    }
    return keys.filter((k, i) => keys.indexOf(k) === i);
}

/** 台詞庫檔（data/<dir>/<語系>/<name>） */
export function lifeWeekSayFile(say: LifeWeekSay): { dir: string; name: string } {
    return say.lib === 'skill' ? { dir: 'life-skill-lines', name: say.skill ?? '' } : { dir: 'affinity-lines', name: say.lib };
}

/** 從台詞庫檔取那一句；沒有回空字串 */
export function lifeWeekSayText(file: unknown, generalId: string, say: LifeWeekSay): string {
    const mine = isObj(file) ? file[generalId] : undefined;
    let line: unknown;
    if (say.lib === 'skill') line = isObj(mine) ? mine[say.part ?? ''] : undefined;
    else {
        const list = say.lib === 'mission_done' || say.lib === 'mission_fail' ? mine : isObj(mine) ? mine[say.stage ?? ''] : undefined;
        line = Array.isArray(list) ? list[say.index ?? 0] : undefined;
    }
    return typeof line === 'string' && !isLineBlockedFor(generalId, line) ? line.trim() : '';
}

/** 故事裡引用到的全部台詞 */
export function lifeWeekSays(week: LifeWeek): Array<{ say: LifeWeekSay; generalId: string }> {
    const variants = week.days.reduce<LifeWeekVariant[]>((all, d) => all.concat(d.variants), [])
        .concat(week.endings.reduce<LifeWeekVariant[]>((all, e) => all.concat(e.variants), []));
    return variants.reduce<Array<{ say: LifeWeekSay; generalId: string }>>(
        (all, v) => all.concat((v.says ?? []).map((say) => ({ say, generalId: week.cast[say.who].generalId }))), []);
}

/** 角色代號：少年故事不綁定武將，代入玩家交情最深的兩位學員 */
export const LIFE_WEEK_YOUTH = '@youth';
export const LIFE_WEEK_PEER = '@peer';

export const isLifeWeekDynamic = (week: LifeWeek): boolean =>
    Object.keys(week.cast).some((k) => week.cast[k].generalId.charAt(0) === '@');

/** 把代號換成實際武將 id */
export function resolveLifeWeekCast(week: LifeWeek, youthId: string, peerId: string): LifeWeek {
    const cast: Record<string, { generalId: string }> = {};
    for (const k of Object.keys(week.cast)) {
        const id = week.cast[k].generalId;
        cast[k] = { generalId: id === LIFE_WEEK_YOUTH ? youthId : id === LIFE_WEEK_PEER ? peerId : id };
    }
    return { ...week, cast };
}

/**
 * 六位學員裡交情最深的兩位；同分時街上看得到的優先、再照名單順序。
 * 室友同住，第二位從與第一位同性別的人裡挑。湊不出回 null。
 */
export function lifeWeekBestPair(youths: readonly string[], friendshipOf: (id: string) => number,
    genderOf: (id: string) => 'male' | 'female', usable: (id: string) => boolean,
    onStreet: (id: string) => boolean): { youthId: string; peerId: string } | null {
    const ranked = youths.filter(usable).map((id, order) => ({ id, order }))
        .sort((a, b) => friendshipOf(b.id) - friendshipOf(a.id)
            || Number(onStreet(b.id)) - Number(onStreet(a.id)) || a.order - b.order);
    for (const first of ranked) {
        const second = ranked.find((x) => x.id !== first.id && genderOf(x.id) === genderOf(first.id));
        if (second) return { youthId: first.id, peerId: second.id };
    }
    return null;
}

export interface LifeWeekRoster {
    /** 是否在自己名冊；有給時，故事至少要有一位是自己的（其餘可以是街上訪客） */
    owned?(generalId: string): boolean;
    /** 引用的台詞查得到；有給時缺一句整則不出現 */
    hasSay?(generalId: string, say: LifeWeekSay): boolean;
    season: number;
    /** 開局起累計季數（第一年春＝0） */
    seasonsElapsed?: number;
    /** 在隊且可出場（被俘、已故回 false） */
    available(generalId: string): boolean;
    /** 目前年齡（不是資料檔的靜態值） */
    ageOf(generalId: string): number | undefined;
    genderOf(generalId: string): 'male' | 'female';
    flag(key: string): boolean;
    /** 四語都有這個鍵 */
    hasText(key: string): boolean;
}

/** 這則故事現在能不能出現 */
export function isLifeWeekOpen(week: LifeWeek, roster: LifeWeekRoster): boolean {
    if (week.requires.seasons.indexOf(roster.season) < 0) return false;
    const ids = Object.keys(week.cast).map((k) => week.cast[k].generalId);
    if (!ids.every((id) => {
        const age = roster.ageOf(id) ?? 0;
        return roster.available(id) && age >= week.requires.minAge && age <= (week.requires.maxAge ?? Infinity);
    })) return false;
    const owned = roster.owned;
    if (owned && !ids.some((id) => owned(id))) return false;
    const hasSay = roster.hasSay;
    if (hasSay && !lifeWeekSays(week).every((x) => hasSay(x.generalId, x.say))) return false;
    const facts: ConditionFacts = { getFlag: (k) => roster.flag(k), getNumber: (f) => (f === 'season' ? roster.season : f === 'seasons' ? roster.seasonsElapsed ?? 0 : undefined) };
    if (!lifeWeekWhen(week.requires.when, facts)) return false;
    return lifeWeekTextKeys(week, (who) => roster.genderOf(week.cast[who].generalId)).every((k) => roster.hasText(k));
}

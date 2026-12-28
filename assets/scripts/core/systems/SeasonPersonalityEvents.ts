// @spec-source → 大廳季度推進時間發動機與武將性格事件狀態機規格書.md (doc_spec_1169) §二-2；PROG-2-2201（LOOP-01）
/**
 * SeasonPersonalityEvents — 換季時依武將性格抽 1~2 起自發事件，玩家二選一（純邏輯，不依賴 cc）。
 *
 * 事件池（規格 §二-2）：豪爽→軍中索酒、謀士→預修水利、戰狂→校場苦練、仁者→撫恤遺孤。
 * 性格判定沿用 offlinePersonalityOf（Brave／Wise／Loyal）；戰狂沒有對應的性格型別，用具名名將表（呂布、魏延）。
 * 貪玩（Playful）規格沒有事件，不會被抽中。
 *
 * 暫定（可逆，遊戲目前沒有對應系統）：
 * - 士氣、治安、步騎適性 +5 不結算，只寫在文案。
 * - 木材改扣等量黃金；民心折成等量名聲；武力經驗每 10 點折 1 點武力（上限 100）。
 * - 好感用忠誠度（轉蛋名將忠誠鎖定 100，不變）。
 * - 沒回應的事件下一季換季時作廢，視同第二個選項（無影響）。
 * - 抽 2 起的機率 50%；同一季同一事件只出一次。
 *
 * 2026-12-08 擴充（PROG-2-11189）：
 * - 每種性格可有多件事件（季節文案）；抽中武將後，從符合條件的件中隨機挑一件（用傳入的亂數）。
 * - 冬季件（season: 'winter'）只在冬季觸發；未標季節的件全年可抽。
 * - 同一年內盡量不重複同一件（usedYear／usedInYear 存在季狀態裡，跨年重置）；沒有其他選擇時才會重複。
 * - 文字走 i18n（UI_SEASON_EVENT_<id>_*），本檔的 zh-TW 字串是譯文缺漏時的退回值。
 *
 * Unity 對照：像一張 ScriptableObject 事件表，加上換季時呼叫一次的抽籤函式。
 */
import type { GeneralPersonalityType } from '../models/GeneralUnit';
import { offlinePersonalityOf, type OfflineBehaviorGeneral } from './OfflinePersonalityBehavior';
import { isAdultAge } from './AdultGate';

export type SeasonPersonalityEventId = 'FEAST_REQUEST' | 'LEVEE_REPAIR' | 'DRILL_TRAINING' | 'ORPHAN_RELIEF'
    | 'NEW_S01' | 'NEW_S02' | 'NEW_S03' | 'NEW_S04' | 'NEW_S05' | 'NEW_S06'
    | 'NEW_S07' | 'NEW_S08' | 'NEW_S09' | 'NEW_S10' | 'NEW_S11' | 'NEW_S12';
export type SeasonEventArchetype = 'Brave' | 'Wise' | 'Warlike' | 'Benevolent';
/** 季節閘門：事件只在指定季節觸發；未標示者全年可抽 */
export type SeasonEventSeason = 'spring' | 'summer' | 'autumn' | 'winter';
const SEASONS_OF_YEAR: readonly SeasonEventSeason[] = ['spring', 'summer', 'autumn', 'winter'];

/** 季序號（與大廳季數同一套，0 為春）換成一年中的季節 */
export function seasonOfYearOf(season: number): SeasonEventSeason {
    return SEASONS_OF_YEAR[((Math.floor(season) % 4) + 4) % 4];
}

/** 選項效果；數量皆為正數，cost 由玩家付出 */
export interface SeasonEventEffect {
    costGold?: number;
    costFood?: number;
    loyalty?: number;
    fame?: number;
    strExp?: number;
    /** 本季農耕產出倍率 */
    farmMultiplier?: number;
    /** 本季免受天災（治理事件作廢） */
    disasterImmune?: boolean;
}

export interface SeasonEventOptionDef {
    label: string;
    effect: SeasonEventEffect;
    /** 玩家看得到的效果說明；只寫確實會結算的項目（士氣、適性、治安尚未接上結算，不寫進來，PROG-2-9994） */
    note: string;
}

export interface SeasonPersonalityEventDef {
    id: SeasonPersonalityEventId;
    archetype: SeasonEventArchetype;
    /** 季節閘門；未給代表全年可抽 */
    season?: SeasonEventSeason;
    /** 年份閘門（第幾年，含頭含尾）；沒給就不限 */
    minYear?: number;
    maxYear?: number;
    title: string;
    /** {Name} 會換成武將名 */
    desc: string;
    options: readonly [SeasonEventOptionDef, SeasonEventOptionDef];
}

export const SEASON_PERSONALITY_TUNING = Object.freeze({
    minAge: 15,
    secondEventChance: 0.5,
    maxEvents: 2,
    strExpPerPoint: 10,
    strCap: 100,
    loyaltyMax: 100,
});

/** 戰狂／剛毅：性格型別沒有這一類，用具名名將表 */
export const WARLIKE_GENERAL_IDS: readonly string[] = Object.freeze(['lu-bu', 'wei-yan']);

const ARCHETYPE_OF_PERSONALITY: Readonly<Record<GeneralPersonalityType, SeasonEventArchetype | null>> = {
    Brave: 'Brave',
    Wise: 'Wise',
    Loyal: 'Benevolent',
    Playful: null,
};

export const SEASON_PERSONALITY_EVENTS: readonly SeasonPersonalityEventDef[] = Object.freeze([
    {
        id: 'FEAST_REQUEST', archetype: 'Brave', title: '軍中索酒',
        desc: '{Name}：「主公，操演方畢，弟兄們辛苦，可否撥款犒賞全軍？」',
        options: [
            { label: '撥款犒賞（黃金 -50）', effect: { costGold: 50, loyalty: 10 }, note: '忠誠 +10，弟兄們喝得開心' },
            { label: '嚴詞拒絕', effect: {}, note: '沒有損失，只是弟兄們有點哀怨' },
        ],
    },
    {
        id: 'LEVEE_REPAIR', archetype: 'Wise', title: '預修水利',
        desc: '{Name}：「臣夜觀星象，恐有水患，請修築堤防以保收成。」',
        options: [
            { label: '批准（黃金 -100）', effect: { costGold: 100, farmMultiplier: 1.15, disasterImmune: true }, note: '本季免受天災，農耕產出 +15%' },
            { label: '暫緩', effect: {}, note: '無影響' },
        ],
    },
    {
        id: 'DRILL_TRAINING', archetype: 'Warlike', title: '校場苦練',
        desc: '{Name}：「我筋骨發癢，自往校場閉門苦練十日！」',
        options: [
            { label: '親往校閱', effect: { strExp: 20 }, note: '武力經驗 +20' },
            { label: '由他自練', effect: { strExp: 10 }, note: '武力經驗 +10' },
        ],
    },
    {
        id: 'ORPHAN_RELIEF', archetype: 'Benevolent', title: '撫恤遺孤',
        desc: '{Name}：「臣巡視城鄉，見陣亡士卒家屬困苦，請開倉施粥。」',
        options: [
            { label: '撥糧施粥（糧草 -50）', effect: { costFood: 50, fame: 15 }, note: '民心 +15 折為名聲' },
            { label: '庫存吃緊', effect: {}, note: '無影響' },
        ],
    },
    {
        id: 'NEW_S01', archetype: 'Brave', season: 'winter', title: '炭火熱酒',
        desc: '{Name}：「天寒地凍，守夜的弟兄們手都凍僵了！主公，撥些炭火和熱酒給他們暖暖身子吧！」',
        options: [
            { label: '撥款犒賞（黃金 -40）', effect: { costGold: 40, loyalty: 10 }, note: '忠誠 +10，弟兄們喝得開心' },
            { label: '婉拒，請弟兄們自行取暖', effect: {}, note: '無影響' },
        ],
    },
    {
        id: 'NEW_S02', archetype: 'Brave', season: 'winter', title: '雪地熱湯',
        desc: '{Name}：「雪地拉練回來，弟兄們手腳都凍僵了！主公，賞一鍋熱湯吧，喝完保證個個精神十足！」',
        options: [
            { label: '撥款犒賞（黃金 -50）', effect: { costGold: 50, loyalty: 10 }, note: '黃金 -50，忠誠 +10，弟兄們喝得暖洋洋的' },
            { label: '婉拒，改日再說', effect: {}, note: '無影響' },
        ],
    },
    {
        id: 'NEW_S03', archetype: 'Brave', title: '擂台彩頭',
        desc: '{Name}：「主公！咱們的比武擂台要加點彩頭啦，主公出些賞錢，讓弟兄們打得更痛快！」',
        options: [
            { label: '撥款設彩頭（黃金 -40）', effect: { costGold: 40, loyalty: 10, fame: 5 }, note: '忠誠 +10、名聲 +5，弟兄們笑開懷' },
            { label: '婉拒，改日再說', effect: {}, note: '無影響' },
        ],
    },
    {
        id: 'NEW_S04', archetype: 'Wise', season: 'winter', title: '囤炭過冬',
        desc: '{Name}：「臣夜觀星象，今冬恐有寒流來襲，宜早備炭薪，免得屆時手忙腳亂。」',
        options: [
            { label: '撥款購炭（黃金 -60）', effect: { costGold: 60, loyalty: 10 }, note: '黃金 -60，忠誠 +10，眾人都暖和了' },
            { label: '暫且觀望', effect: {}, note: '無影響' },
        ],
    },
    {
        id: 'NEW_S05', archetype: 'Wise', season: 'winter', title: '雪季修補',
        desc: '{Name}：「雪下得正好，趁這時候把屋舍和城牆的縫隙補一補吧。來年開春，大家都能睡得暖和又安心。」',
        options: [
            { label: '撥款修補（黃金 -40）', effect: { costGold: 40, loyalty: 8 }, note: '黃金 -40，忠誠 +8，弟兄們感激主公體恤' },
            { label: '暫緩至春日', effect: {}, note: '無影響' },
        ],
    },
    {
        id: 'NEW_S06', archetype: 'Wise', title: '開設講堂',
        desc: '{Name}：「主公，聽說城東空屋能改成講堂，弟兄們都想識字讀書。若能撥些書錢，往後大夥兒行軍議事都能多個幫手呢！」',
        options: [
            { label: '撥書錢開講堂（黃金 -40）', effect: { costGold: 40, loyalty: 10 }, note: '忠誠 +10，講堂很快開課，弟兄們都很開心' },
            { label: '暫緩，待來年再議', effect: {}, note: '無影響' },
        ],
    },
    {
        id: 'NEW_S07', archetype: 'Warlike', season: 'winter', title: '雪林冬獵',
        desc: '{Name}：「這場雪下得正好！咱們去雪林狩獵，順便練練膽子！」',
        options: [
            { label: '撥款添購弓箭（黃金 -40）', effect: { costGold: 40, loyalty: 5, strExp: 15 }, note: '黃金 -40，忠誠 +5，武力經驗 +15，弟兄們雪林中大展身手' },
            { label: '婉言勸其暫緩', effect: {}, note: '無影響' },
        ],
    },
    {
        id: 'NEW_S08', archetype: 'Warlike', title: '求甲練槍',
        desc: '{Name}：「主公！弟兄們嚷著要加練槍棒，可身上這副甲太薄了，還請主公賞一套好甲，咱們保證把敵人打得片甲不留！」',
        options: [
            { label: '撥款打造好甲（黃金 -60）', effect: { costGold: 60, loyalty: 10, strExp: 10 }, note: '黃金 -60，忠誠 +10，武力經驗 +10，弟兄們練得更起勁' },
            { label: '溫言婉拒，請他先練基本功', effect: {}, note: '無影響' },
        ],
    },
    {
        id: 'NEW_S09', archetype: 'Warlike', title: '比武切磋',
        desc: '{Name}：「主公，弟兄們近來手癢得很，想找舊部比劃比劃，還請主公准許！」',
        options: [
            { label: '撥款犒賞（黃金 -50）', effect: { costGold: 50, loyalty: 10, strExp: 15 }, note: '黃金 -50，忠誠 +10，武力經驗 +15，弟兄們打得痛快' },
            { label: '婉言暫緩', effect: {}, note: '無影響' },
        ],
    },
    {
        id: 'NEW_S10', archetype: 'Benevolent', season: 'winter', title: '開粥棚',
        desc: '{Name}：「外頭風雪好大，街角有不少百姓天冷又缺糧，主公可否開個粥棚，讓大家喝口熱粥暖暖身子呀？」',
        options: [
            { label: '開設粥棚（黃金 -40、糧草 -30）', effect: { costGold: 40, costFood: 30, loyalty: 10, fame: 8 }, note: '忠誠 +10、名聲 +8，百姓暖身又暖心' },
            { label: '暫緩再議', effect: {}, note: '無影響' },
        ],
    },
    {
        id: 'NEW_S11', archetype: 'Benevolent', season: 'winter', title: '求藥送暖',
        desc: '{Name}：「天寒地凍，營中已有弟兄咳得厲害，藥材也快見底了，還請主公撥些藥材，讓大家暖和過冬。」',
        options: [
            { label: '撥藥救治（黃金 -60）', effect: { costGold: 60, loyalty: 10, fame: 5 }, note: '黃金 -60，忠誠 +10，名聲 +5，弟兄們感念主公恩德' },
            { label: '婉拒，待來春再議', effect: {}, note: '無影響' },
        ],
    },
    {
        id: 'NEW_S12', archetype: 'Benevolent', title: '安置流民',
        desc: '{Name}：「逃難來的鄉親們風餐露宿怪可憐的，咱們把空著的屋舍修一修，讓他們有個能遮風擋雨的落腳處吧。」',
        options: [
            { label: '出資修屋（黃金 -60）', effect: { costGold: 60, loyalty: 10, fame: 5 }, note: '忠誠 +10、名聲 +5，流民們感激得直磕頭' },
            { label: '暫緩再議', effect: {}, note: '無影響' },
        ],
    },
]);

export interface SeasonEventInstance {
    eventId: SeasonPersonalityEventId;
    generalId: string;
    generalName: string;
}

/** 一季的事件紀錄：pending 待玩家回應；farmMultiplier／disasterImmune 是本季已批准的效果 */
export interface SeasonPersonalityState {
    season: number;
    pending: SeasonEventInstance[];
    farmMultiplier: number;
    disasterImmune: boolean;
    /** 目前記錄的年份（season 除以 4 取整）；跨年後 usedInYear 視為空 */
    usedYear: number;
    /** 該年已出過的事件 id，用來讓同年盡量不重複 */
    usedInYear: SeasonPersonalityEventId[];
}

export const EMPTY_SEASON_PERSONALITY_STATE: Readonly<SeasonPersonalityState> = Object.freeze({
    season: -1, pending: [], farmMultiplier: 1, disasterImmune: false, usedYear: -1, usedInYear: [],
});

export interface SeasonEventCandidate extends OfflineBehaviorGeneral {
    status?: string;
    isMentorCard?: boolean;
}

export function seasonEventDef(id: string): SeasonPersonalityEventDef | undefined {
    return SEASON_PERSONALITY_EVENTS.find((def) => def.id === id);
}

export function seasonEventArchetypeOf(general: SeasonEventCandidate): SeasonEventArchetype | null {
    if (WARLIKE_GENERAL_IDS.includes(general.id)) return 'Warlike';
    return ARCHETYPE_OF_PERSONALITY[offlinePersonalityOf(general)];
}

/** 抽一位候選：沒有（或全等）經歷權重時等同均勻抽法；有權重時照比例，最近有重大經歷、連敗、被冷落者較容易被抽到 */
function pickCandidateIndex(ids: readonly string[], random: () => number, weights?: Readonly<Record<string, number>>): number {
    const w = ids.map((id) => Math.max(0, weights?.[id] ?? 1));
    const uniform = w.every((x) => x === w[0]);
    if (!weights || uniform) return Math.min(ids.length - 1, Math.floor(random() * ids.length));
    const total = w.reduce((a, b) => a + b, 0);
    let roll = random() * total;
    for (let i = 0; i < w.length; i++) {
        roll -= w[i];
        if (roll < 0) return i;
    }
    return ids.length - 1;
}

/** 同一性格可用的事件：季節閘門須符合、本季未被其他武將抽走 */
/** 內容有酒的季節事件：只給滿 18 */
export const DRINKING_EVENTS: readonly SeasonPersonalityEventId[] = ['FEAST_REQUEST', 'NEW_S01'];

function eligibleDefs(archetype: SeasonEventArchetype, seasonOfYear: SeasonEventSeason, gameYear: number, taken: readonly SeasonPersonalityEventId[]): SeasonPersonalityEventDef[] {
    return SEASON_PERSONALITY_EVENTS.filter((d) => d.archetype === archetype && (!d.season || d.season === seasonOfYear)
        && gameYear >= (d.minYear ?? gameYear) && gameYear <= (d.maxYear ?? gameYear) && !taken.includes(d.id));
}

/**
 * 換季抽事件：在役、成年、非教官卡、有可用事件的武將才可被抽。
 * 同一季同一事件只出一次；每位武將從其性格的符合季節件中隨機挑一件；同年已出過的件盡量不再出（沒有其他選擇才重複）。
 * previous 為上一季狀態，用來延續「同年已出過」的紀錄；沒給或已跨年時視為本年尚未出過任何事件。
 */
export function rollSeasonPersonalityEvents(
    generals: readonly SeasonEventCandidate[], season: number, random: () => number,
    /** 與經歷相關的抽選權重（武將心智 MIND-2）：generalId → 權重，缺值為 1；全為 1 或不給時走原本的均勻抽法 */
    experienceWeights?: Readonly<Record<string, number>>,
    previous?: Readonly<SeasonPersonalityState>,
): SeasonPersonalityState {
    const year = Math.floor(season / 4);
    const usedInYear = previous && previous.usedYear === year ? previous.usedInYear : [];
    const seasonOfYear = seasonOfYearOf(season);
    let candidates = generals
        .filter((g) => g.status !== 'dead' && !g.isMentorCard && (g.age ?? SEASON_PERSONALITY_TUNING.minAge) >= SEASON_PERSONALITY_TUNING.minAge)
        .filter((g) => seasonEventArchetypeOf(g) !== null);
    const wanted = random() < SEASON_PERSONALITY_TUNING.secondEventChance ? SEASON_PERSONALITY_TUNING.maxEvents : 1;
    const pending: SeasonEventInstance[] = [];
    const pickedIds: SeasonPersonalityEventId[] = [];
    while (pending.length < wanted) {
        const options = candidates
            .map((general) => ({ general, defs: eligibleDefs(seasonEventArchetypeOf(general) as SeasonEventArchetype, seasonOfYear, year + 1, pickedIds).filter((d) => isAdultAge(general.age) || !DRINKING_EVENTS.includes(d.id)) }))
            .filter((option) => option.defs.length > 0);
        if (options.length === 0) break;
        const chosen = options[pickCandidateIndex(options.map((option) => option.general.id), random, experienceWeights)];
        const fresh = chosen.defs.filter((d) => !usedInYear.includes(d.id));
        const defPool = fresh.length > 0 ? fresh : chosen.defs;
        const def = defPool[defPool.length === 1 ? 0 : pickUniformIndex(defPool.length, random)];
        pending.push({ eventId: def.id, generalId: chosen.general.id, generalName: chosen.general.name ?? chosen.general.id });
        pickedIds.push(def.id);
        candidates = candidates.filter((g) => g.id !== chosen.general.id);
    }
    return { season, pending, farmMultiplier: 1, disasterImmune: false, usedYear: year, usedInYear: Array.from(new Set([...usedInYear, ...pickedIds])) };
}

function pickUniformIndex(length: number, random: () => number): number {
    return Math.min(length - 1, Math.floor(random() * length));
}

export function seasonEventDesc(instance: SeasonEventInstance): string {
    return (seasonEventDef(instance.eventId)?.desc ?? '').split('{Name}').join(instance.generalName);
}

/** 付不起時回傳缺的資源名；付得起回傳 null */
export function seasonEventShortfall(effect: SeasonEventEffect, stock: { gold: number; food: number }): string | null {
    if ((effect.costGold ?? 0) > stock.gold) return '黃金';
    if ((effect.costFood ?? 0) > stock.food) return '糧草';
    return null;
}

/** 武力經驗折武力點數（每 10 點經驗 1 點，上限 100）；回傳新武力 */
export function strAfterExp(str: number, strExp: number): number {
    const gain = Math.floor(Math.max(0, strExp) / SEASON_PERSONALITY_TUNING.strExpPerPoint);
    return Math.max(str, Math.min(SEASON_PERSONALITY_TUNING.strCap, str + gain));
}

/** 本季已批准效果的農耕倍率；其他季為 1 */
export function seasonEventFarmMultiplier(state: Readonly<SeasonPersonalityState>, taskId: string, season: number): number {
    return state.season === season && taskId === 'farming' ? state.farmMultiplier : 1;
}

/** 讀檔：壞資料與未知事件丟掉；舊存檔沒有此欄時為空狀態 */
export function normalizeSeasonPersonalityState(raw: unknown): SeasonPersonalityState {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...EMPTY_SEASON_PERSONALITY_STATE, pending: [], usedInYear: [] };
    const r = raw as Record<string, unknown>;
    const season = typeof r.season === 'number' && Number.isInteger(r.season) ? r.season : -1;
    const pending: SeasonEventInstance[] = [];
    for (const entry of Array.isArray(r.pending) ? r.pending : []) {
        const e = entry as Partial<SeasonEventInstance> | null;
        if (!e || typeof e.eventId !== 'string' || !seasonEventDef(e.eventId) || typeof e.generalId !== 'string') continue;
        pending.push({ eventId: e.eventId, generalId: e.generalId, generalName: typeof e.generalName === 'string' ? e.generalName : e.generalId });
    }
    const farm = typeof r.farmMultiplier === 'number' && Number.isFinite(r.farmMultiplier) && r.farmMultiplier > 0 ? r.farmMultiplier : 1;
    const usedYear = typeof r.usedYear === 'number' && Number.isInteger(r.usedYear) ? r.usedYear : -1;
    const usedInYear: SeasonPersonalityEventId[] = [];
    for (const id of Array.isArray(r.usedInYear) ? r.usedInYear : []) {
        if (typeof id === 'string' && seasonEventDef(id) && !usedInYear.includes(id as SeasonPersonalityEventId)) usedInYear.push(id as SeasonPersonalityEventId);
    }
    return { season, pending, farmMultiplier: farm, disasterImmune: r.disasterImmune === true, usedYear, usedInYear };
}

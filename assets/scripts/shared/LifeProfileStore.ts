/**
 * LifeProfileStore — 武將人生檔案的讀寫、等級、關係推導、大事與仇恨（純 TS，不依賴 cc）。
 *
 * 存檔欄位 lifeProfile（選填，版號不升）：{ d: 字典戳記, p: { 武將id: 字串 } }
 * 對象編號沿用互動底層的共用字典 lordDict。戳記 = 長度.檢查碼（寫入當下字典的前段）。
 * 字典只增不改時戳記一直相符；字典壞掉搬代、另起新字典時戳記不符：
 *   原字串搬到 <id>~keptN（不丟），傾向／職業／地點／技能沿用，關係與大事對象作廢，絕不指到別人。
 */
import { decodeLordDict, dictChecksum } from './LordDeedsCodec';
import { internLordDictIds, topInteractionIds, type LordDeedState } from './LordDeedsStore';
import {
    TRAIT_DELTA_LIMIT, decodeLifeProfile, emptyLifeProfile, encodeLifeProfile,
    type LifeCause, type LifeEvent, type LifeEventType, type LifeProfile, type LifeRelation, type LifeTier, type LifeTrait,
} from './LifeProfileCodec';
import type { RelationSeedTable } from './HeroRelationSeeds';
import { ENCOUNTER_LIMIT, SCHEDULE_PERIODS, type EncounterRecord } from './LifeSchedule';

export interface LifeProfileSave {
    d?: string;
    p?: Record<string, string>;
    /** 撞上紀錄（只留節流要用的）：自己.仇人.日.季.時段,…；編號沿用 lordDict */
    e?: string;
    /** 新生兒出生快照：孩子.11字元,…；編號沿用 lordDict，字典換代即作廢 */
    n?: string;
}

/** 字典（lordDict）與檔案放在一起的狀態；GameSession 傳入互動底層狀態＋lifeProfile */
export interface LifeProfileState extends LordDeedState {
    lifeProfile?: LifeProfileSave;
}

export const LIFE_TIER_LIMITS: Readonly<Record<LifeTier, { relations: number; events: number }>> = Object.freeze({
    fine: { relations: 12, events: 16 },
    mid: { relations: 8, events: 8 },
    coarse: { relations: 3, events: 2 },
});
/** 細的最多幾位 */
export const LIFE_FINE_LIMIT = 100;
/** lifeProfile 加 lordDict 的硬上限（位元組） */
export const LIFE_BYTES_LIMIT = 36 * 1024;
/** 超過這裡就開始壓（比硬上限早 1500 位元組，寫入後仍留餘裕） */
export const LIFE_BYTES_START = LIFE_BYTES_LIMIT - 1500;
/** 超過開始線時一次壓到這裡，免得每次寫入都重壓 */
const LIFE_BYTES_TARGET = LIFE_BYTES_LIMIT - 1536;

/** 半進位取整（determinism 檢查禁用 Math.round，見 tools_node/check-battle-determinism.js） */
const roundHalfUp = (v: number): number => Math.floor(v + 0.5);

const TIER_RANK: Readonly<Record<LifeTier, number>> = { coarse: 0, mid: 1, fine: 2 };
const KEPT = '~kept';
const PLACE_LIMIT = 3;
const SKILL_LIMIT = 3;
const SEASONS_PER_YEAR = 4;

/** 不化解、不淡化的原因（父母、子女、配偶、結義被殺，兇手本人） */
const PERMANENT_CAUSES: ReadonlySet<LifeCause> = new Set<LifeCause>(['P', 'Q', 'R', 'O']);
/** 每年淡化點數（其餘原因） */
const FADE_PER_YEAR: Readonly<Partial<Record<LifeCause, number>>> = { B: 2, L: 5, F: 5, I: 3, H: 5 };
/** 宿怨最重只到這裡（會淡、不會拒絕同隊） */
export const OLD_FEUD_FLOOR = -40;

export function normalizeLifeProfileSave(raw: unknown): LifeProfileSave | undefined {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const src = raw as LifeProfileSave;
    const p: Record<string, string> = {};
    if (src.p && typeof src.p === 'object' && !Array.isArray(src.p)) {
        for (const [id, s] of Object.entries(src.p)) if (typeof s === 'string' && s !== '') p[id] = s;
    }
    const log = typeof src.e === 'string' && src.e !== '' ? src.e : undefined;
    const some = Object.keys(p).length > 0;
    const born = typeof src.n === 'string' && src.n !== '' ? src.n : undefined;
    if (!some && !log && !born) return undefined;
    return { ...(typeof src.d === 'string' && src.d !== '' ? { d: src.d } : {}), ...(some ? { p } : {}), ...(log ? { e: log } : {}), ...(born ? { n: born } : {}) };
}

const stampOf = (ids: readonly string[]): string => `${ids.length.toString(36)}.${dictChecksum(ids.join(','))}`;

/** 目前字典是否仍是寫入檔案時的那一本（只增不改） */
/** 字典戳記（改字典內容的轉換要跟著重蓋） */
export function lifeDictStamp(ids: readonly string[]): string {
    return stampOf(ids);
}

function stampMatches(stamp: string | undefined, ids: readonly string[]): boolean {
    if (!stamp) return false;
    const len = parseInt(stamp.split('.')[0], 36);
    return Number.isInteger(len) && len >= 0 && len <= ids.length && stampOf(ids.slice(0, len)) === stamp;
}

/** 字典換代時，對象編號全部作廢，只沿用不靠字典的欄位 */
function salvage(raw: string): LifeProfile | null {
    const parts = raw.split('|');
    if (parts.length !== 8) return null;
    parts[6] = '';
    parts[7] = '';
    return decodeLifeProfile(parts.join('|'), []);
}

/** 讀一位武將的檔案（不改狀態）；沒有或讀不懂回 null */
export function readLifeProfile(state: LifeProfileState, id: string): LifeProfile | null {
    const raw = state.lifeProfile?.p?.[id];
    if (raw === undefined || id.includes(KEPT)) return null;
    const dict = decodeLordDict(state.lordDict);
    if (!dict.readable || !stampMatches(state.lifeProfile?.d, dict.ids)) return salvage(raw);
    return decodeLifeProfile(raw, dict.ids);
}

function keptKey(map: Record<string, string>, id: string): string {
    let n = 1;
    while (`${id}${KEPT}${n}` in map) n++;
    return `${id}${KEPT}${n}`;
}

/** 字典換代：所有現行字串搬到保留鍵，另寫不含對象的版本 */
function rebaseIfDictChanged(state: LifeProfileState): void {
    const save = state.lifeProfile;
    if (!save) return;
    const dict = decodeLordDict(state.lordDict);
    if (dict.readable && stampMatches(save.d, dict.ids)) return;
    if (!save.p) {
        if (save.n !== undefined) state.lifeProfile = undefined;
        return;
    }
    const next: Record<string, string> = {};
    for (const [id, s] of Object.entries(save.p)) if (id.includes(KEPT)) next[id] = s;
    for (const [id, s] of Object.entries(save.p)) {
        if (id.includes(KEPT)) continue;
        next[keptKey(next, id)] = s;
        const kept = salvage(s);
        if (kept) next[id] = encodeLifeProfile(kept, []);
    }
    state.lifeProfile = { p: next, d: stampOf([]) };
}

function weight(r: LifeRelation): number {
    if (PERMANENT_CAUSES.has(r.cause) && r.kind === 'grudge') return 10000;
    const step = r.kind === 'sworn' || r.kind === 'married' || r.kind === 'mentor' ? 3 : r.kind === 'grudge' || r.kind === 'gratitude' ? 2 : 1;
    return step * 1000 + Math.abs(r.strength);
}

const EVENT_WEIGHT: Readonly<Partial<Record<LifeEventType, number>>> = { kinDeath: 3, sworn: 3, married: 3, childBorn: 3, betrayal: 2, captured: 2 };

/** 依等級裁到上限：永久仇恨不丟；大事先丟分量輕、年代舊的。不認得的大事佔名額，輕的認得大事丟完才丟它 */
function trim(p: LifeProfile): LifeProfile {
    const limit = LIFE_TIER_LIMITS[p.tier];
    if (p.relations.length > limit.relations) {
        const kept = p.relations.filter(isVitalRelation);
        const rest = p.relations.filter((r) => !isVitalRelation(r)).sort((a, b) => weight(b) - weight(a));
        p.relations = kept.concat(rest.slice(0, Math.max(0, limit.relations - kept.length)));
    }
    while (p.events.length + (p.unknownEvents?.length ?? 0) > limit.events) {
        let drop = 0;
        for (let i = 1; i < p.events.length; i++) {
            if ((EVENT_WEIGHT[p.events[i].type] ?? 1) < (EVENT_WEIGHT[p.events[drop].type] ?? 1)) drop = i;
        }
        if (p.unknownEvents?.length && (p.events.length === 0 || (EVENT_WEIGHT[p.events[drop].type] ?? 1) > 1)) p.unknownEvents.shift();
        else p.events.splice(drop, 1);
    }
    return p;
}

/** 任何情況都不丟、不縮：結義、結親、血緣之仇、深仇 */
export function isVitalRelation(r: LifeRelation): boolean {
    if (r.kind === 'sworn' || r.kind === 'married') return true;
    return r.kind === 'grudge' && (PERMANENT_CAUSES.has(r.cause) || r.cause === 'B' || r.cause === 'L' || r.strength <= -70);
}

const VITAL_EVENTS: ReadonlySet<LifeEventType> = new Set<LifeEventType>(['kinDeath', 'sworn', 'married']);

const sizeOf = (state: LifeProfileState): number => (state.lifeProfile ? JSON.stringify(state.lifeProfile).length + (state.lordDict?.length ?? 0) : 0);

/**
 * 超過 36 KB 時分段縮到目標以下（每段做完就檢查）：
 * 舊代備份 → 淡又久沒動的關係縮成一行 → 大事去掉對象 → 丟次要大事 → 丟地點與技能 → 丟已縮成一行的關係。
 * 重要關係（isVitalRelation）與親人過世、結義、結親大事永遠保留；只剩重要的仍超過就維持原樣。
 */
export function compactLifeProfiles(state: LifeProfileState): number {
    let size = sizeOf(state);
    if (size <= LIFE_BYTES_START || !state.lifeProfile?.p) return size;
    const map: Record<string, string> = {};
    for (const [id, s] of Object.entries(state.lifeProfile.p)) if (!id.includes(KEPT)) map[id] = s;
    const dict = decodeLordDict(state.lordDict);
    if (!dict.readable || !stampMatches(state.lifeProfile.d, dict.ids)) return size;
    state.lifeProfile = { ...state.lifeProfile, p: map };
    size = sizeOf(state);
    const all = Object.keys(map).map((id) => ({ id, p: decodeLifeProfile(map[id], dict.ids) })).filter((x): x is { id: string; p: LifeProfile } => !!x.p);
    const rewrite = (x: { id: string; p: LifeProfile }): void => {
        const next = encodeLifeProfile(x.p, dict.ids);
        size += next.length - map[x.id].length;
        map[x.id] = next;
    };
    const eachRelation = (apply: (p: LifeProfile, r: LifeRelation) => void): void => {
        // 最淡、最久沒動的先
        const list = all.reduce<Array<{ x: { id: string; p: LifeProfile }; r: LifeRelation }>>((out, x) => out.concat(x.p.relations.filter((r) => !isVitalRelation(r)).map((r) => ({ x, r }))), [])
            .sort((a, b) => Math.abs(a.r.strength) - Math.abs(b.r.strength) || a.r.season - b.r.season);
        for (const { x, r } of list) {
            if (size <= LIFE_BYTES_TARGET) return;
            apply(x.p, r);
            rewrite(x);
        }
    };
    const eachProfile = (apply: (p: LifeProfile) => void): void => {
        for (const x of all) {
            if (size <= LIFE_BYTES_TARGET) return;
            apply(x.p);
            rewrite(x);
        }
    };
    eachRelation((_p, r) => { r.brief = true; });
    eachProfile((p) => p.events.forEach((e) => { if (!VITAL_EVENTS.has(e.type)) e.target = ''; }));
    eachProfile((p) => { p.events = p.events.filter((e) => VITAL_EVENTS.has(e.type)); });
    eachProfile((p) => { delete p.unknownEvents; });
    eachProfile((p) => { p.places = p.places.slice(0, 1); p.skills = p.skills.slice(0, 1); });
    eachProfile((p) => { p.places = []; p.skills = []; });
    eachRelation((p, r) => { p.relations = p.relations.filter((o) => o !== r); });
    return sizeOf(state);
}

/** 撞上紀錄最多幾對（每對只留最近一筆，超過丟最舊） */
export const ENCOUNTER_LOG_LIMIT = 60;

/** 字典沒換代時才沿用紀錄與快照（編號才指得到同一人） */
const carried = (state: LifeProfileState, dictIds: readonly string[]): Pick<LifeProfileSave, 'e' | 'n'> => {
    const save = state.lifeProfile;
    if (!save || !stampMatches(save.d, dictIds)) return {};
    return { ...(save.e ? { e: save.e } : {}), ...(save.n ? { n: save.n } : {}) };
};

/** 出生快照最多幾位；超過丟最舊（那位退回照父母重算） */
export const NEWBORN_SNAPSHOT_LIMIT = 32;

function newbornEntries(state: LifeProfileState): Array<[string, string]> {
    const raw = state.lifeProfile?.n;
    if (typeof raw !== 'string') return [];
    const dict = decodeLordDict(state.lordDict);
    if (!dict.readable || !stampMatches(state.lifeProfile?.d, dict.ids)) return [];
    return raw.split(',').reduce<Array<[string, string]>>((out, item) => {
        const [index, code] = item.split('.');
        const id = dict.ids[parseInt(index, 36)];
        if (id !== undefined && code) out.push([id, code]);
        return out;
    }, []);
}

export function readNewbornSnapshot(state: LifeProfileState, childId: string): string | null {
    return newbornEntries(state).find((x) => x[0] === childId)?.[1] ?? null;
}

/** 記一位新生兒的快照（出生時寫一次，已有就不改）；keep 回 false 的舊紀錄順手清掉 */
export function putNewbornSnapshot(state: LifeProfileState, childId: string, code: string, keep: (id: string) => boolean = () => true): void {
    if (!childId) return;
    rebaseIfDictChanged(state);
    const list = newbornEntries(state);
    if (list.some((x) => x[0] === childId)) return;
    const next = list.filter((x) => keep(x[0])).concat([[childId, code]]).slice(-NEWBORN_SNAPSHOT_LIMIT);
    const dictIds = internLordDictIds(state, next.map((x) => x[0]));
    rebaseIfDictChanged(state);
    const index = new Map(dictIds.map((id, i) => [id, i.toString(36)]));
    const p = state.lifeProfile?.p;
    const log = carried(state, dictIds).e;
    state.lifeProfile = { d: stampOf(dictIds), ...(p ? { p } : {}), ...(log ? { e: log } : {}), n: next.map((x) => `${index.get(x[0])}.${x[1]}`).join(',') };
    if (sizeOf(state) > LIFE_BYTES_START) compactLifeProfiles(state);
}

/** 讀撞上紀錄（不改狀態）；沒有或讀不懂的略過 */
export function readLifeEncounters(state: LifeProfileState): EncounterRecord[] {
    const raw = state.lifeProfile?.e;
    if (typeof raw !== 'string') return [];
    const dict = decodeLordDict(state.lordDict);
    if (!dict.readable || !stampMatches(state.lifeProfile?.d, dict.ids)) return [];
    const out: EncounterRecord[] = [];
    for (const item of raw.split(',')) {
        const m = /^([0-9a-z]+)\.([0-9a-z]+)\.([0-9a-z]+)\.([0-9a-z]+)\.([0-4])(?:\.([0-9a-z]+))?$/.exec(item);
        if (!m) continue;
        const selfId = dict.ids[parseInt(m[1], 36)];
        const enemyId = dict.ids[parseInt(m[2], 36)];
        if (selfId === undefined || enemyId === undefined) continue;
        out.push({ selfId, enemyId, day: parseInt(m[3], 36), season: parseInt(m[4], 36), period: SCHEDULE_PERIODS[Number(m[5])], ...(m[6] ? { count: parseInt(m[6], 36) } : {}) });
    }
    return out;
}

/**
 * 併入新的撞上紀錄並清掉過季的。每對只存最近一筆，本季次數記在該筆上。season 是目前累計季數、today 是目前遊戲日（跨季累加、不歸零）；
 * 上一季只留還在「同一對至少隔幾天」之內的。
 */
export function recordLifeEncounters(state: LifeProfileState, added: readonly EncounterRecord[], season: number, today: number): void {
    rebaseIfDictChanged(state);
    const latest = new Map<string, EncounterRecord>();
    for (const r of readLifeEncounters(state).concat(added.slice().sort((a, b) => a.day - b.day))) {
        const key = r.selfId < r.enemyId ? `${r.selfId}|${r.enemyId}` : `${r.enemyId}|${r.selfId}`;
        const prev = latest.get(key);
        if (prev && r.day <= prev.day) continue;
        const count = (r.count ?? 1) + (prev && prev.season === r.season ? prev.count ?? 1 : 0);
        latest.set(key, count > 1 ? { ...r, count } : r);
    }
    const kept = Array.from(latest.values())
        .filter((r) => r.season >= season || (r.season === season - 1 && today - r.day < ENCOUNTER_LIMIT.pairGapDays))
        .sort((a, b) => a.day - b.day)
        .slice(-ENCOUNTER_LOG_LIMIT);
    if (kept.length === 0) {
        if (!state.lifeProfile?.e) return;
        const rest: LifeProfileSave = { ...state.lifeProfile };
        delete rest.e;
        state.lifeProfile = rest.p || rest.n ? rest : undefined;
        return;
    }
    const dictIds = internLordDictIds(state, kept.reduce<string[]>((out, r) => out.concat(r.selfId, r.enemyId), []));
    rebaseIfDictChanged(state);
    const index = new Map(dictIds.map((id, i) => [id, i.toString(36)]));
    const log = kept.map((r) => `${index.get(r.selfId)}.${index.get(r.enemyId)}.${r.day.toString(36)}.${r.season.toString(36)}.${SCHEDULE_PERIODS.indexOf(r.period)}${r.count ? `.${r.count.toString(36)}` : ''}`).join(',');
    const p = state.lifeProfile?.p;
    const born = carried(state, dictIds).n;
    state.lifeProfile = { d: stampOf(dictIds), ...(p ? { p } : {}), e: log, ...(born ? { n: born } : {}) };
    if (sizeOf(state) > LIFE_BYTES_START) compactLifeProfiles(state);
}

/** 唯一寫入點：讀出（沒有就建）→ 修改 → 裁切 → 寫回。tier 只升不降 */
export function updateLifeProfile(state: LifeProfileState, id: string, tier: LifeTier, change: (p: LifeProfile) => void): LifeProfile | null {
    if (!id || id.includes(KEPT)) return null;
    rebaseIfDictChanged(state);
    const existing = state.lifeProfile?.p?.[id];
    let p = readLifeProfile(state, id);
    if (existing !== undefined && !p) {
        // 讀不懂的原字串保留
        state.lifeProfile!.p![keptKey(state.lifeProfile!.p!, id)] = existing;
    }
    if (tier === 'fine' && p?.tier !== 'fine') {
        const fine = Object.entries(state.lifeProfile?.p ?? {}).filter(([k, v]) => k !== id && !k.includes(KEPT) && v.split('|')[1] === 'f').length;
        if (fine >= LIFE_FINE_LIMIT) tier = 'mid';
    }
    p = p ?? emptyLifeProfile(tier);
    if (TIER_RANK[tier] > TIER_RANK[p.tier]) p.tier = tier;
    change(p);
    trim(p);
    const targets = p.relations.map((r) => r.target).concat(p.events.map((e) => e.target)).filter((t) => t !== '');
    const dictIds = internLordDictIds(state, targets);
    // internLordDictIds 可能剛把壞字典換代
    rebaseIfDictChanged(state);
    const rest = carried(state, dictIds);
    state.lifeProfile = { d: stampOf(dictIds), p: { ...(state.lifeProfile?.p ?? {}), [id]: encodeLifeProfile(p, dictIds) }, ...rest };
    if (sizeOf(state) > LIFE_BYTES_START) compactLifeProfiles(state);
    return p;
}

export interface LifeTierFacts {
    /** 名將（characterCategory famed／mythical 或名將特例） */
    famed: boolean;
    married: boolean;
    /** 旗下武將或子嗣 */
    owned: boolean;
}

export { topInteractionIds };

export function lifeTierFor(facts: LifeTierFacts, topInteraction: boolean): LifeTier {
    if (facts.famed || facts.married || topInteraction) return 'fine';
    return facts.owned ? 'mid' : 'coarse';
}

/** 關係只記一段對同一人；前面步驟（誓約 > 恩仇 > 常在一起）不被後面蓋過；永久仇恨蓋過一切 */
export function putRelation(p: LifeProfile, rel: LifeRelation): void {
    const next: LifeRelation = { ...rel, strength: Math.max(rel.cause === 'H' ? OLD_FEUD_FLOOR : -100, Math.min(100, roundHalfUp(rel.strength))) };
    const i = p.relations.findIndex((r) => r.target === rel.target);
    if (i < 0) { p.relations.push(next); return; }
    const old = p.relations[i];
    const rank = (r: LifeRelation): number => Math.floor(weight(r) / 1000);
    if (rank(next) > rank(old) || (rank(next) === rank(old) && (next.kind !== 'grudge' || Math.abs(next.strength) >= Math.abs(old.strength)))) p.relations[i] = next;
}

export function addLifeEvent(p: LifeProfile, event: LifeEvent): void {
    if (p.events.some((e) => e.type === event.type && e.target === event.target && e.season === event.season)) return;
    p.events.push({ ...event });
}

/** 結算事件裡要記進人生檔案的欄位（LifeHappening 的子集） */
export interface LifeHappeningFacts {
    readonly kind: string;
    readonly actorId: string;
    readonly targetId?: string | null;
    readonly extra?: Readonly<Record<string, unknown>>;
}

export interface LifeEventNote { id: string; type: LifeEventType; target: string }

/**
 * 一件生活事件要寫哪些大事：打工只記第一次與大成功；吵架、和好兩邊各記一筆並記對方。
 * 「第一次」靠檔案裡還有沒有打工大事判斷，舊的被淘汰後會再記一次（不另加存檔欄位）。
 */
export function lifeEventsOfHappening(state: LifeProfileState, h: LifeHappeningFacts): LifeEventNote[] {
    if (!h.actorId) return [];
    if (h.kind === 'work') {
        if (h.extra?.grade === 'great') return [{ id: h.actorId, type: 'workGreat', target: '' }];
        const seen = readLifeProfile(state, h.actorId)?.events.some((e) => e.type === 'worked' || e.type === 'workGreat');
        return seen ? [] : [{ id: h.actorId, type: 'worked', target: '' }];
    }
    if ((h.kind !== 'quarrel' && h.kind !== 'reconcile') || !h.targetId || h.targetId === h.actorId) return [];
    return [
        { id: h.actorId, type: h.kind, target: h.targetId },
        { id: h.targetId, type: h.kind, target: h.actorId },
    ];
}

/** 首任主帥凱旋（le_02）：主將在出征名單內且會戰勝，檔案還沒有 bigWin 才記一次 */
export function isFirstBigWinDue(state: LifeProfileState, generalId: string | null, deployedIds: readonly string[], result: string): boolean {
    if (result !== 'player-win' || !generalId || !deployedIds.includes(generalId)) return false;
    return !readLifeProfile(state, generalId)?.events.some((e) => e.type === 'bigWin');
}

export function nudgeTrait(p: LifeProfile, trait: LifeTrait, delta: number): void {
    p.traits[trait] = Math.max(-TRAIT_DELTA_LIMIT, Math.min(TRAIT_DELTA_LIMIT, (p.traits[trait] ?? 0) + roundHalfUp(delta)));
}

export function noteLifePlace(p: LifeProfile, placeId: string): void {
    const hit = p.places.find((x) => x.id === placeId);
    if (hit) hit.count += 1;
    else if (p.places.length < PLACE_LIMIT) p.places.push({ id: placeId, count: 1 });
    else {
        // 只留前三名：新地點先扣最少的那一個，扣光才換人
        const low = p.places.reduce((a, b) => (b.count < a.count ? b : a));
        if (low.count <= 1) { low.id = placeId; low.count = 1; } else low.count -= 1;
    }
    p.places.sort((a, b) => b.count - a.count);
}

export function setLifeSkills(p: LifeProfile, skills: readonly string[]): void {
    p.skills = skills.slice(0, SKILL_LIMIT);
}

export function isPermanentGrudge(r: LifeRelation): boolean {
    return r.kind === 'grudge' && PERMANENT_CAUSES.has(r.cause);
}

/** 目前感受強度（讀取時推算淡化，不改存檔） */
export function effectiveStrength(r: LifeRelation, season: number): number {
    if (r.kind !== 'grudge' || PERMANENT_CAUSES.has(r.cause)) return r.strength;
    const fade = Math.floor(Math.max(0, season - r.season) / SEASONS_PER_YEAR) * (FADE_PER_YEAR[r.cause] ?? 0);
    return r.strength < 0 ? Math.min(0, r.strength + fade) : Math.max(0, r.strength - fade);
}

/** 和解：永久仇恨不能化解 */
export function reconcileGrudge(state: LifeProfileState, id: string, target: string): boolean {
    const p = readLifeProfile(state, id);
    const r = p?.relations.find((x) => x.target === target && x.kind === 'grudge');
    if (!p || !r || isPermanentGrudge(r)) return false;
    updateLifeProfile(state, id, p.tier, (q) => { q.relations = q.relations.filter((x) => x.target !== target); });
    return true;
}

/** 血緣與誓約查現有資料，不存進檔案 */
export interface KinContext {
    parentsOf(id: string): readonly string[];
    spouseOf(id: string): readonly string[];
    swornOf(id: string): readonly string[];
    /** 血脈代號；沒有回空字串 */
    bloodlineOf(id: string): string;
    /** 史實手足／宗族（家譜沒有父母資料時） */
    siblingsOf?(id: string): readonly string[];
    clanmatesOf?(id: string): readonly string[];
}

export type KinKind = 'parent' | 'child' | 'spouse' | 'sworn' | 'sibling' | 'clan';

/** other 是 self 的什麼人 */
export function kinKindOf(ctx: KinContext, self: string, other: string): KinKind | null {
    if (self === other) return null;
    const mine = ctx.parentsOf(self);
    const theirs = ctx.parentsOf(other);
    if (mine.includes(other)) return 'parent';
    if (theirs.includes(self)) return 'child';
    if (ctx.spouseOf(self).includes(other)) return 'spouse';
    if (ctx.swornOf(self).includes(other)) return 'sworn';
    if (mine.some((x) => theirs.includes(x)) || ctx.siblingsOf?.(self).includes(other)) return 'sibling';
    const grand = (ids: readonly string[]): string[] => ids.reduce<string[]>((out, x) => out.concat(ctx.parentsOf(x)), []);
    const myElders = mine.concat(grand(mine));
    const theirElders = theirs.concat(grand(theirs));
    const line = ctx.bloodlineOf(self);
    if (myElders.includes(other) || theirElders.includes(self) || myElders.some((x) => theirElders.includes(x)) || ctx.clanmatesOf?.(self).includes(other) || (line !== '' && line === ctx.bloodlineOf(other))) return 'clan';
    return null;
}

const GRUDGE_BY_KIN: Readonly<Record<KinKind | 'friend', { strength: number; cause: LifeCause }>> = {
    parent: { strength: -100, cause: 'P' },
    child: { strength: -100, cause: 'Q' },
    spouse: { strength: -100, cause: 'R' },
    sworn: { strength: -100, cause: 'O' },
    sibling: { strength: -80, cause: 'B' },
    clan: { strength: -40, cause: 'L' },
    friend: { strength: -50, cause: 'F' },
};
/** 好友門檻：常在一起且強度達此值 */
const FRIEND_STRENGTH = 40;

export interface LifeDeath {
    victimId: string;
    /** 直接下手的人；病老死或查不到時空字串 */
    killerId: string;
    /** 被人所殺（戰死、被斬） */
    slain: boolean;
}

export interface LifeDeathResult {
    mourners: string[];
    grudges: Array<{ who: string; against: string; cause: LifeCause }>;
    /** 親人被殺但查不到兇手（不產生仇人） */
    missingKiller: string[];
    /** 每位該難過的人與分量（含不寫進檔案的普通朋友） */
    weights: Array<{ who: string; victim: string; weight: number }>;
}

/** 死亡完成處呼叫：親友記「親人過世」；知道兇手時產生仇人 */
export function applyLifeDeaths(
    state: LifeProfileState, ctx: KinContext, deaths: readonly LifeDeath[], livingIds: readonly string[], season: number,
    tierOf: (id: string) => LifeTier = () => 'mid',
    seeds?: RelationSeedTable,
): LifeDeathResult {
    const out: LifeDeathResult = { mourners: [], grudges: [], missingKiller: [], weights: [] };
    for (const death of deaths) {
        let missing = false;
        for (const id of livingIds) {
            if (id === death.victimId) continue;
            const weight = mourningWeight(state, ctx, id, death.victimId);
            if (weight > 0) out.weights.push({ who: id, victim: death.victimId, weight });
            const friend = readLifeProfile(state, id)?.relations.some((r) => r.target === death.victimId && r.kind === 'companion' && r.strength >= FRIEND_STRENGTH) === true;
            const kin: KinKind | 'friend' | null = kinKindOf(ctx, id, death.victimId) ?? (friend ? 'friend' : null);
            if (!kin) continue;
            const grudge = death.slain && death.killerId !== '' && death.killerId !== id ? GRUDGE_BY_KIN[kin] : null;
            if (death.slain && death.killerId === '') missing = true;
            updateLifeProfile(state, id, tierOf(id), (p) => {
                addLifeEvent(p, { type: 'kinDeath', season, target: death.victimId });
                if (grudge) putRelation(p, { target: death.killerId, kind: 'grudge', strength: grudge.strength, cause: grudge.cause, season });
            });
            out.mourners.push(id);
            if (grudge) out.grudges.push({ who: id, against: death.killerId, cause: grudge.cause });
        }
        // 史實深仇的前提事件在本存檔發生了：宿怨升成不化解的深仇（主使者即使不是下手的人也算）
        for (const up of death.slain ? (seeds?.upgradesFor(death.victimId, death.killerId) ?? []) : []) {
            if (!livingIds.includes(up.from) || up.from === up.to) continue;
            updateLifeProfile(state, up.from, tierOf(up.from), (p) => {
                addLifeEvent(p, { type: 'kinDeath', season, target: death.victimId });
                putRelation(p, { target: up.to, kind: 'grudge', strength: up.strength, cause: up.cause, season });
            });
            out.grudges.push({ who: up.from, against: up.to, cause: up.cause });
        }
        if (missing) out.missingKiller.push(death.victimId);
    }
    return out;
}

/** 喪親分量（作息用）：血親、配偶、結義 1；好友 0.6；普通朋友 0.3；沒交情 0 */
export const MOURNING_WEIGHT = { kin: 1, friend: 0.6, acquaintance: 0.3 } as const;
export function mourningWeight(state: LifeProfileState, ctx: KinContext, self: string, victim: string): number {
    if (self === victim) return 0;
    if (kinKindOf(ctx, self, victim)) return MOURNING_WEIGHT.kin;
    const r = readLifeProfile(state, self)?.relations.find((x) => x.target === victim);
    if (r?.kind === 'sworn' || r?.kind === 'married') return MOURNING_WEIGHT.kin;
    if (r?.kind !== 'companion' || r.strength <= 0) return 0;
    return r.strength >= FRIEND_STRENGTH ? MOURNING_WEIGHT.friend : MOURNING_WEIGHT.acquaintance;
}

/** 子女繼承父母的仇：強度對折，會慢慢淡（原因 I） */
export function inheritGrudges(state: LifeProfileState, childId: string, parentIds: readonly string[], season: number, tier: LifeTier = 'mid'): number {
    const found: LifeRelation[] = [];
    for (const pid of parentIds) {
        for (const r of readLifeProfile(state, pid)?.relations ?? []) {
            const s = effectiveStrength(r, season);
            if (r.kind === 'grudge' && r.target !== childId && s < 0) found.push({ target: r.target, kind: 'grudge', strength: s / 2, cause: 'I', season });
        }
    }
    if (found.length === 0) return 0;
    updateLifeProfile(state, childId, tier, (p) => found.forEach((r) => putRelation(p, r)));
    return found.length;
}

export interface LifeBetween {
    /** 1 血緣、2 誓約、3 恩仇、4 常在一起、5 朋友的朋友／仇人的朋友 */
    step: 1 | 2 | 3 | 4 | 5;
    kind: KinKind | LifeRelation['kind'] | 'friendOfFriend' | 'enemyOfFriend';
    strength: number;
}

/** 依序問五個問題，前面有答案就停；seeds 是史實底稿（不存檔），存檔裡自己發生的事優先 */
export function relationBetween(state: LifeProfileState, ctx: KinContext, a: string, b: string, season: number, seeds?: RelationSeedTable): LifeBetween | null {
    const kin = kinKindOf(ctx, a, b);
    const own = readLifeProfile(state, a)?.relations ?? [];
    const rel = own.find((r) => r.target === b) ?? seeds?.feelingsOf(a).find((r) => r.target === b);
    // 永久仇恨不被血緣或誓約蓋掉
    if (rel && isPermanentGrudge(rel)) return { step: 3, kind: 'grudge', strength: rel.strength };
    if (kin) return { step: kin === 'sworn' || kin === 'spouse' ? 2 : 1, kind: kin, strength: kin === 'clan' ? 40 : 80 };
    if (rel) {
        const step = rel.kind === 'sworn' || rel.kind === 'married' || rel.kind === 'mentor' ? 2 : rel.kind === 'companion' ? 4 : 3;
        return { step, kind: rel.kind, strength: effectiveStrength(rel, season) };
    }
    // 只推一層：我親近的人怎麼看 b
    const close = own.filter((r) => effectiveStrength(r, season) >= FRIEND_STRENGTH).map((r) => ({ id: r.target, mine: effectiveStrength(r, season) }))
        .concat(ctx.swornOf(a).map((id) => ({ id, mine: 80 })));
    let best: LifeBetween | null = null;
    for (const mid of close) {
        const theirs = readLifeProfile(state, mid.id)?.relations.find((r) => r.target === b) ?? seeds?.feelingsOf(mid.id).find((r) => r.target === b);
        if (!theirs) continue;
        const strength = roundHalfUp((effectiveStrength(theirs, season) * mid.mine) / 200);
        if (strength !== 0 && (!best || Math.abs(strength) > Math.abs(best.strength))) best = { step: 5, kind: strength > 0 ? 'friendOfFriend' : 'enemyOfFriend', strength };
    }
    return best;
}

/**
 * a、b 兩人拒絕同隊的機率（0、0.5、1）。純判定，不接編組畫面；
 * 每季固定一次、人數不足不拒絕、前 10 關不觸發等細則由呼叫端處理。
 */
export function refuseTeamChance(state: LifeProfileState, ctx: KinContext, a: string, b: string, season: number, seeds?: RelationSeedTable): number {
    let worst = 0;
    for (const [x, y] of [[a, b], [b, a]]) {
        const r = relationBetween(state, ctx, x, y, season, seeds);
        if (r && r.kind === 'grudge') worst = Math.min(worst, r.strength);
    }
    return worst <= -90 ? 1 : worst <= -70 ? 0.5 : 0;
}

export interface TheaterBondSource {
    readonly state: LifeProfileState;
    /** 血緣、結親、結義（現有家譜、盟約、史實底稿） */
    readonly kin: KinContext;
    /** 人生檔案的史實底稿 */
    readonly seeds: RelationSeedTable;
    /** 是否割袍斷義 */
    severed(a: string, b: string): boolean;
}

function relationsBothWays(src: TheaterBondSource, a: string, b: string): LifeRelation[] {
    const out: LifeRelation[] = [];
    for (const [x, y] of [[a, b], [b, a]]) {
        for (const r of (readLifeProfile(src.state, x)?.relations ?? []).concat(src.seeds.feelingsOf(x))) {
            if (r.target === y) out.push(r);
        }
    }
    return out;
}

/** 殺親之仇（含結義被殺）：任一方的人生檔案記著不化解的仇 */
export function theaterKillKin(src: TheaterBondSource, a: string, b: string): boolean {
    return relationsBothWays(src, a, b).some(isPermanentGrudge);
}

/** 紀錄裡的身分關係：親子（含手足、夫妻）、結義、師徒；查無資料、有深仇或割袍回 null（改看好感） */
export function theaterBondOf(src: TheaterBondSource, a: string, b: string): 'family' | 'oath' | 'mentor' | null {
    if (a === b || src.severed(a, b)) return null;
    const rels = relationsBothWays(src, a, b);
    if (rels.some(isPermanentGrudge)) return null;
    const kin = kinKindOf(src.kin, a, b);
    if (kin === 'sworn') return 'oath';
    if (kin !== null && kin !== 'clan') return 'family';
    if (rels.some((r) => r.kind === 'married')) return 'family';
    if (rels.some((r) => r.kind === 'sworn')) return 'oath';
    return rels.some((r) => r.kind === 'mentor') ? 'mentor' : null;
}

// @spec-source → 街頭奇遇企劃（PROG-2-12369）；資料見 resources/data/street-encounters.json
/**
 * StreetEncounterRoller — 街頭奇遇的資料檢查與抽選（純邏輯，不依賴 cc、不碰存檔格式）
 *
 * 兩層：大奇遇每季 1 件、有永久獎勵；小奇遇走近才出現、每季最多 N 件、只給小獎勵。
 * 規則：不接／輸／過期一律不罰；小奇遇資料若填了永久加成（reward.perm），載入檢查直接擋下。
 * 亂數：呼叫端傳入 LifeRng（createLifeRngFor 派生），同季同結果。
 * 不負責：畫面、任務實例、獎勵發放、存檔（狀態物件由呼叫端保管）。
 */
import type { LifeRng } from './LifeClock';

export type EncounterTier = 'major' | 'minor';

export interface StreetEncounterDef {
    readonly id: string;
    readonly tier: EncounterTier;
    readonly where: { readonly scenes: readonly string[]; readonly radius: number };
    readonly when: { readonly timeOfDay?: readonly string[]; readonly seasons?: readonly number[] };
    readonly task: { readonly kind: string; readonly skill?: string };
    readonly reward: { readonly perm?: Readonly<Record<string, number>>; readonly [k: string]: unknown };
    readonly lines: Readonly<Record<string, readonly string[]>>;
}

export interface StreetEncounterLimits {
    readonly majorPerSeason: number;
    readonly majorShareCapWithHelp: number;
    readonly majorOpenSeasons: number;
    readonly majorCooldownSeasons: number;
    readonly minorPerSeason: number;
    readonly minorSimultaneous: number;
    readonly minorCooldownSeasons: number;
    readonly declineCooldownSeasons: number;
    readonly minorChance: number;
}

export interface StreetEncounterData {
    readonly limits: StreetEncounterLimits;
    readonly firstVisit: { readonly minor: string; readonly major: string };
    /** 可以走動的場景：人物進場景時只先抽好，主角走近約 radius 格才冒出來；其餘（店內）一進門就出現 */
    readonly walkableScenes?: readonly string[];
    readonly encounters: readonly StreetEncounterDef[];
}

/** 呼叫端保管、隨存檔走的狀態（此模組只讀寫它，不決定存哪裡） */
export interface StreetEncounterState {
    season: number;
    minorUsed: number;
    majorUsed: number;
    /** 目前站在場上的小奇遇 id（同時最多 minorSimultaneous） */
    minorActive: string[];
    /** 各奇遇上次出現的季（冷卻用） */
    lastSeenSeason: Record<string, number>;
    /** 婉拒後到哪一季前不重提 */
    declinedUntil: Record<string, number>;
    /** 是否已給過第一次逛大街的保底 */
    firstVisitDone: boolean;
}

export interface RollContext {
    readonly sceneId: string;
    readonly timeOfDay: string;
    readonly season: number;
    /** 第一次進大街 */
    readonly firstStreetVisit: boolean;
}

export function createStreetEncounterState(season = 0): StreetEncounterState {
    return { season, minorUsed: 0, majorUsed: 0, minorActive: [], lastSeenSeason: {}, declinedUntil: {}, firstVisitDone: false };
}

/** 換季：本季計數歸零，場上人物清空，冷卻與婉拒記錄保留 */
export function rolloverSeason(state: StreetEncounterState, season: number): void {
    if (state.season === season) return;
    state.season = season;
    state.minorUsed = 0;
    state.majorUsed = 0;
    state.minorActive = [];
}

/**
 * 舊存檔：季別曾恆為 1，冷卻與婉拒記錄是用那個假季序寫的。若記錄的季比現在還後面（現在季序較小，例如剛上線的新存檔
 * 或除錯往回調），夾回「現在」，冷卻照常跑完就解除，不會因為記錄在未來而永久鎖住。
 */
export function clampStaleSeasonStamps(data: StreetEncounterData, state: StreetEncounterState, season: number): void {
    for (const [id, last] of Object.entries(state.lastSeenSeason)) {
        if (last > season) state.lastSeenSeason[id] = season;
    }
    const maxUntil = season + data.limits.declineCooldownSeasons;
    for (const [id, until] of Object.entries(state.declinedUntil)) {
        if (until > maxUntil) state.declinedUntil[id] = maxUntil;
    }
}

/** 資料檢查：回傳錯誤清單（空＝可用）。小奇遇不得有永久加成，大奇遇必須有。 */
export function validateStreetEncounters(raw: unknown): string[] {
    const errs: string[] = [];
    const d = raw as Partial<StreetEncounterData> | null;
    if (!d || !Array.isArray(d.encounters) || !d.limits) return ['缺少 limits 或 encounters'];
    const ids = new Set<string>();
    for (const e of d.encounters) {
        if (!e || typeof e.id !== 'string' || !e.id) { errs.push('有一筆沒有 id'); continue; }
        if (ids.has(e.id)) errs.push(`${e.id}：id 重複`);
        ids.add(e.id);
        if (e.tier !== 'major' && e.tier !== 'minor') errs.push(`${e.id}：tier 只能是 major 或 minor`);
        if (!e.where || !Array.isArray(e.where.scenes) || e.where.scenes.length === 0) errs.push(`${e.id}：缺少 where.scenes`);
        const perm = e.reward?.perm;
        if (e.tier === 'minor' && perm && Object.keys(perm).length > 0) errs.push(`${e.id}：小奇遇不得給永久加成（reward.perm）`);
        if (e.tier === 'major' && !(perm && Object.keys(perm).length > 0)) errs.push(`${e.id}：大奇遇需要永久獎勵（reward.perm）`);
        if (!e.lines || !Array.isArray(e.lines.ask) || e.lines.ask.length === 0) errs.push(`${e.id}：缺少 lines.ask`);
        const text = JSON.stringify(e.lines ?? {});
        if (/AI|系統/.test(text)) errs.push(`${e.id}：台詞不得出現「AI」「系統」`);
    }
    if (d.firstVisit) {
        if (!ids.has(d.firstVisit.minor)) errs.push('firstVisit.minor 找不到對應奇遇');
        if (!ids.has(d.firstVisit.major)) errs.push('firstVisit.major 找不到對應奇遇');
    }
    return errs;
}

function eligible(def: StreetEncounterDef, ctx: RollContext, state: StreetEncounterState, cooldown: number): boolean {
    if (!def.where.scenes.includes(ctx.sceneId)) return false;
    const tod = def.when.timeOfDay;
    if (tod && tod.length > 0 && !tod.includes(ctx.timeOfDay)) return false;
    const seasons = def.when.seasons;
    if (seasons && seasons.length > 0 && !seasons.includes(ctx.season % 4)) return false;
    const du = state.declinedUntil[def.id];
    if (du !== undefined && ctx.season < du) return false;
    const last = state.lastSeenSeason[def.id];
    if (last !== undefined && ctx.season - last < cooldown) return false;
    return true;
}

/**
 * 小奇遇：走進區域時呼叫。回傳要出現的人物或 null；出現時已寫入狀態（計數、場上、冷卻）。
 * 第一次逛大街保底：固定出 firstVisit.minor（不吃機率，仍受每季上限）。
 */
export function rollMinor(data: StreetEncounterData, state: StreetEncounterState, ctx: RollContext, rng: LifeRng): StreetEncounterDef | null {
    rolloverSeason(state, ctx.season);
    clampStaleSeasonStamps(data, state, ctx.season);
    const lim = data.limits;
    if (state.minorUsed >= lim.minorPerSeason) return null;
    if (state.minorActive.length >= lim.minorSimultaneous) return null;
    const minors = data.encounters.filter((e) => e.tier === 'minor');
    let pick: StreetEncounterDef | null = null;
    if (ctx.firstStreetVisit && !state.firstVisitDone) {
        state.firstVisitDone = true;
        pick = minors.find((e) => e.id === data.firstVisit.minor) ?? null;
    } else {
        const pool = minors.filter((e) => eligible(e, ctx, state, lim.minorCooldownSeasons));
        if (pool.length === 0) return null;
        if (rng() >= lim.minorChance) return null;
        pick = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
    }
    if (!pick) return null;
    state.minorUsed += 1;
    state.minorActive.push(pick.id);
    state.lastSeenSeason[pick.id] = ctx.season;
    return pick;
}

/** 離開區域或做完：人物消失 */
export function dismissMinor(state: StreetEncounterState, id: string): void {
    state.minorActive = state.minorActive.filter((x) => x !== id);
}

/**
 * 大奇遇：換季後進大街呼叫。openCount＝目前開著的大奇遇＋大廳求助件數（合計上限 majorShareCapWithHelp）。
 * 首年每則各出一次：優先抽「從沒出過」的；第一次逛大街保底 firstVisit.major。
 */
export function rollMajor(data: StreetEncounterData, state: StreetEncounterState, ctx: RollContext, openCount: number, rng: LifeRng): StreetEncounterDef | null {
    rolloverSeason(state, ctx.season);
    clampStaleSeasonStamps(data, state, ctx.season);
    const lim = data.limits;
    if (state.majorUsed >= lim.majorPerSeason) return null;
    if (openCount >= lim.majorShareCapWithHelp) return null;
    const majors = data.encounters.filter((e) => e.tier === 'major');
    let pick: StreetEncounterDef | null = null;
    const notDeclined = (e: StreetEncounterDef) => !(state.declinedUntil[e.id] !== undefined && ctx.season < state.declinedUntil[e.id]);
    if (ctx.firstStreetVisit && state.lastSeenSeason[data.firstVisit.major] === undefined) {
        pick = majors.find((e) => e.id === data.firstVisit.major) ?? null;
    }
    if (!pick) {
        const pool = majors.filter((e) => notDeclined(e) && (state.lastSeenSeason[e.id] === undefined || ctx.season - state.lastSeenSeason[e.id] >= lim.majorCooldownSeasons));
        if (pool.length === 0) return null;
        const fresh = pool.filter((e) => state.lastSeenSeason[e.id] === undefined);
        const from = fresh.length > 0 ? fresh : pool;
        pick = from[Math.min(from.length - 1, Math.floor(rng() * from.length))];
    }
    state.majorUsed += 1;
    state.lastSeenSeason[pick.id] = ctx.season;
    return pick;
}

/** 婉拒：不扣任何東西，只是 declineCooldownSeasons 季內不重提 */
export function declineEncounter(data: StreetEncounterData, state: StreetEncounterState, id: string, season: number): void {
    state.declinedUntil[id] = season + data.limits.declineCooldownSeasons;
    dismissMinor(state, id);
}

/** 依個性挑武將版台詞；沒有帶武將用主角版。沒對應時回傳空陣列（呼叫端退回通用台詞） */
export function pickVariantLines(def: StreetEncounterDef, personality: string | null): readonly string[] {
    const v = (def as unknown as { variants?: { protagonist?: { ask?: string[] }; withGeneral?: Record<string, string[]> } }).variants;
    if (!v) return [];
    if (personality === null) return v.protagonist?.ask ?? [];
    return v.withGeneral?.[personality] ?? [];
}

function numRecord(v: unknown): Record<string, number> {
    const out: Record<string, number> = {};
    if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (typeof x === 'number' && Number.isFinite(x)) out[k] = Math.max(0, Math.floor(x));
    }
    return out;
}

/** 讀檔：缺欄位、壞值一律補預設（舊存檔沒有此欄位＝空狀態）；不拋錯 */
export function normalizeStreetEncounterState(value: unknown): StreetEncounterState {
    const v = (value && typeof value === 'object' ? value : {}) as Partial<StreetEncounterState>;
    const n = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.floor(x)) : 0);
    return {
        season: n(v.season),
        minorUsed: n(v.minorUsed),
        majorUsed: n(v.majorUsed),
        minorActive: Array.isArray(v.minorActive) ? v.minorActive.filter((x): x is string => typeof x === 'string') : [],
        lastSeenSeason: numRecord(v.lastSeenSeason),
        declinedUntil: numRecord(v.declinedUntil),
        firstVisitDone: v.firstVisitDone === true,
    };
}

/** 全新狀態不寫進存檔（舊版開新檔也不會多出欄位） */
export function isEmptyStreetEncounterState(s: StreetEncounterState): boolean {
    return s.minorUsed === 0 && s.majorUsed === 0 && s.minorActive.length === 0 && !s.firstVisitDone
        && Object.keys(s.lastSeenSeason).length === 0 && Object.keys(s.declinedUntil).length === 0;
}

/** 這個場景裡人物何時顯示：near＝先抽好、主角走近才冒出來並播小動畫；enter＝一進場景就出現 */
export function appearModeOf(data: StreetEncounterData, sceneId: string): 'near' | 'enter' {
    return data.walkableScenes?.includes(sceneId) ? 'near' : 'enter';
}

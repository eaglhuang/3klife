// @spec-source → 存檔格式定稿（docs/reports/world-save-fields-spec.md §二）
/**
 * WorldTruthSave — 天下唯一資料的讀檔整理（純函式）。
 * 整欄型別不對就當沒有這欄；單筆壞掉丟那一筆；數字超界夾回；型別正確的空值原樣保留。任何輸入都不丟例外。
 * Unity 對照：反序列化後的資料清洗。
 */
import { LORD_ORDER_KINDS, LORD_POLICIES, type LordPolicy } from '../../shared/lords/LordOrders';
import type { LordPastOrder } from '../../shared/lords/LordSituation';
import {
    WORLD_LIMITS, type WorldCity, type WorldLordPlan, type WorldOfficer, type WorldPact,
    type WorldRuler, type WorldTruth, type WorldWar, type WorldWarOutcome,
} from '../../shared/lords/WorldTruth';

/** 存檔上的選填欄位；pendingAcademyYearSeasons 是學府跨季結算用的剩餘季數 */
export type WorldSaveFields = Partial<WorldTruth> & { readonly pendingAcademyYearSeasons?: number };

const ID_MAX = 40;
const BAD_KEYS: readonly string[] = ['__proto__', 'constructor', 'prototype'];
const OUTCOMES: readonly WorldWarOutcome[] = ['captured', 'repelled', 'withdrawn', 'peace', 'lordFell'];
const OFFICER_STATUS: readonly WorldOfficer['status'][] = ['envoy', 'marching', 'captive', 'wounded', 'dead'];
const RESULTS: readonly LordPastOrder['outcome'][] = ['done', 'failed', 'rejected'];

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= ID_MAX && !BAD_KEYS.includes(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** 有限整數才收，夾在 [lo, hi]；不是就回 null */
function int(v: unknown, lo = 0, hi = Number.MAX_SAFE_INTEGER): number | null {
    return typeof v === 'number' && Number.isInteger(v) ? Math.max(lo, Math.min(hi, v)) : null;
}

/** 物件欄：壞鍵壞值丟掉，超過上限照原順序截掉（不重排，免得每次存檔都被當成有改） */
function table<T>(raw: unknown, limit: number, read: (v: Raw) => T | null): Record<string, T> | undefined {
    if (!isObject(raw)) return undefined;
    const out: Record<string, T> = {};
    let n = 0;
    for (const key of Object.keys(raw)) {
        if (n >= limit) break;
        const v = raw[key];
        const item = isId(key) && isObject(v) ? read(v) : null;
        if (item === null) continue;
        out[key] = item;
        n += 1;
    }
    return out;
}

const city = (v: Raw): WorldCity | null => {
    const garrison = int(v.garrison);
    const ownerId = v.ownerId === '' || isId(v.ownerId) ? v.ownerId as string : null;
    return ownerId === null || garrison === null ? null : { ownerId, garrison };
};

function war(raw: unknown): WorldWar | null {
    if (!isObject(raw)) return null;
    const startSeason = int(raw.startSeason);
    const attackerTroops = int(raw.attackerTroops);
    if (!isId(raw.warId) || !isId(raw.attackerId) || !isId(raw.defenderId) || !isId(raw.cityId) || startSeason === null || attackerTroops === null) return null;
    const allies = list(raw.allies).flatMap((a) => {
        if (!isObject(a)) return [];
        const troops = int(a.troops);
        return isId(a.lordId) && (a.side === 'attacker' || a.side === 'defender') && troops !== null ? [{ lordId: a.lordId, side: a.side as 'attacker' | 'defender', troops }] : [];
    }).slice(0, WORLD_LIMITS.warAllies);
    const rounds = list(raw.rounds).flatMap((r) => {
        if (!isObject(r)) return [];
        const season = int(r.season), attackerLoss = int(r.attackerLoss), defenderLoss = int(r.defenderLoss);
        return season === null || attackerLoss === null || defenderLoss === null ? [] : [{ season, attackerLoss, defenderLoss }];
    }).slice(-WORLD_LIMITS.maxRounds);
    const base = {
        warId: raw.warId, attackerId: raw.attackerId, defenderId: raw.defenderId, cityId: raw.cityId, startSeason, attackerTroops,
        officerIds: list(raw.officerIds).filter(isId).slice(0, WORLD_LIMITS.warOfficers), allies, rounds,
    };
    if (raw.outcome === undefined && raw.endSeason === undefined) return base;
    const endSeason = int(raw.endSeason);
    const outcome = OUTCOMES.find((o) => o === raw.outcome);
    return endSeason === null || outcome === undefined ? null : { ...base, endSeason, outcome };
}

/** 超過上限：進行中的全留，再放最晚結束的 */
function wars(raw: unknown): WorldWar[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const seen = new Set<string>();
    const all: WorldWar[] = [];
    for (const item of raw) {
        const w = war(item);
        if (!w || seen.has(w.warId)) continue;
        seen.add(w.warId);
        all.push(w);
    }
    if (all.length <= WORLD_LIMITS.wars) return all;
    const active = all.filter((w) => w.outcome === undefined);
    const ended = all.filter((w) => w.outcome !== undefined).sort((a, b) => b.endSeason! - a.endSeason!);
    const out = [...active, ...ended].slice(0, WORLD_LIMITS.wars);
    return out;
}

function pacts(raw: unknown): WorldPact[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const byPair = new Map<string, WorldPact>();
    for (const v of raw) {
        if (!isObject(v) || !isId(v.a) || !isId(v.b) || v.a >= v.b) continue;
        const relation = int(v.relation, -100, 100), alliedUntil = int(v.alliedUntil), truceUntil = int(v.truceUntil);
        const grudgeA = int(v.grudgeA, 0, 100), grudgeB = int(v.grudgeB, 0, 100);
        if (relation === null || alliedUntil === null || truceUntil === null || grudgeA === null || grudgeB === null) continue;
        const envoySeason = int(v.envoySeason, -1), envoyCount = int(v.envoyCount, 0, 99);
        byPair.set(`${v.a}|${v.b}`, {
            a: v.a, b: v.b, relation, alliedUntil, truceUntil, grudgeA, grudgeB,
            ...(envoySeason !== null && envoySeason >= 0 ? { envoySeason } : {}),
            ...(envoyCount !== null && envoyCount > 0 ? { envoyCount } : {}),
        });
    }
    return Array.from(byPair.values()).slice(0, WORLD_LIMITS.pacts);
}

const plan = (v: Raw): WorldLordPlan | null => {
    const policy = (LORD_POLICIES as readonly string[]).includes(v.policy as string) ? v.policy as LordPolicy : null;
    const restUntil = int(v.restUntil), lastWarSeason = int(v.lastWarSeason, -1), fatigue = int(v.fatigue, 0, 100);
    if (policy === null || restUntil === null || lastWarSeason === null || fatigue === null) return null;
    const lastOrders = list(v.lastOrders).flatMap((o): LordPastOrder[] => {
        if (!isObject(o) || !(LORD_ORDER_KINDS as readonly string[]).includes(o.kind as string)) return [];
        const outcome = RESULTS.find((r) => r === o.outcome);
        return outcome === undefined ? [] : [{
            kind: o.kind as LordPastOrder['kind'], outcome,
            ...(isId(o.targetLordId) ? { targetLordId: o.targetLordId } : {}),
            ...(isId(o.targetCityId) ? { targetCityId: o.targetCityId } : {}),
        }];
    }).slice(0, 3);
    return { policy, lastOrders, restUntil, lastWarSeason, fatigue };
};

const officer = (v: Raw): WorldOfficer | null => {
    const status = OFFICER_STATUS.find((s) => s === v.status);
    if (status === undefined) return null;
    const untilSeason = int(v.untilSeason);
    return { status, ...(isId(v.withLordId) ? { withLordId: v.withLordId } : {}), ...(untilSeason !== null ? { untilSeason } : {}) };
};

const ruler = (v: Raw): WorldRuler | null => {
    const successions = int(v.successions);
    return isId(v.rulerId) && successions !== null ? { rulerId: v.rulerId, successions } : null;
};

/** 大地圖開關打開後七欄一律寫出：缺欄代表舊版不認得，伺服器會保留舊值，所以清空要明寫 */
export function emptyWorldSave(): Required<WorldSaveFields> {
    return { worldCities: {}, worldWars: [], worldPacts: [], worldLordPlans: {}, worldOfficers: {}, worldRulers: {}, pendingAcademyYearSeasons: 0 };
}

/** 清空天下：原本有寫的欄位留著寫成空值；學府剩餘季數不屬於天下 */
export function clearedWorldSave(saved: WorldSaveFields): WorldSaveFields {
    const empty = emptyWorldSave() as unknown as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(saved)) out[key] = key === 'pendingAcademyYearSeasons' ? value : empty[key];
    return out as WorldSaveFields;
}

/** 從一份快照挑出並整理七欄；沒有或整欄壞掉的就不出現在結果裡 */
export function normalizeWorldSaveFields(raw: object): WorldSaveFields {
    const s = raw as Raw;
    const worldCities = table(s.worldCities, WORLD_LIMITS.cities, city);
    const worldWars = wars(s.worldWars);
    const worldPacts = pacts(s.worldPacts);
    const worldLordPlans = table(s.worldLordPlans, WORLD_LIMITS.lordPlans, plan);
    const worldOfficers = table(s.worldOfficers, WORLD_LIMITS.officers, officer);
    const worldRulers = table(s.worldRulers, WORLD_LIMITS.rulers, ruler);
    const rawYears = int(s.pendingAcademyYearSeasons, -1, 4);
    const years = rawYears !== null && rawYears >= 0 ? rawYears : null;
    return {
        ...(worldCities ? { worldCities } : {}),
        ...(worldWars ? { worldWars } : {}),
        ...(worldPacts ? { worldPacts } : {}),
        ...(worldLordPlans ? { worldLordPlans } : {}),
        ...(worldOfficers ? { worldOfficers } : {}),
        ...(worldRulers ? { worldRulers } : {}),
        ...(years !== null ? { pendingAcademyYearSeasons: years } : {}),
    };
}

export const WORLD_SAVE_KEYS = ['worldCities', 'worldWars', 'worldPacts', 'worldLordPlans', 'worldOfficers', 'worldRulers', 'pendingAcademyYearSeasons'] as const;

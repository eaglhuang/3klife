/**
 * SeasonEventGenerator — 季末事件產生器（PROG-2-12272，純邏輯，不依賴 cc）。
 *
 * 補 WorldStageDirector／RivalWorldEvents 沒有的缺口：依勢力強弱與城池相鄰關係產生
 * 攻城（city_captured）、結盟（alliance）、叛變（defection）。輸出沿用 SeasonShow 的事件格式
 * （GradedEvent／ShowEventInput，kind、actorIds＝[新持有者, 舊持有者]、分級 S/A/B/C/D），
 * 可直接餵 SeasonShowPlanner；易主事件同時更新傳回的 state.cityNation。
 *
 * 規則（機率與係數全在 season-event-gen.provisional.json，暫定）：
 * - 強度＝持有城的等級權重（首都加成）總和；也可由呼叫端傳兵力強度覆蓋。
 * - 攻城：強者（強度比 ≥ minRatio）攻相鄰（有道路相連）的他國城；守方首都／名城／關隘較難下；
 *   同盟不互攻；秋季多、冬季少。同季同城最多易主一次，剛失守的城有冷卻。
 * - 結盟：被強鄰威脅（比值 ≥ threatRatio）或近期失城的弱者，傾向找一個與其或強鄰接壤、且不是強鄰同盟的第三方結盟。
 * - 叛變：守方本季失城越多、本身越弱，其與他國相鄰的城越可能倒向鄰國（優先倒向攻方）。
 * - 亂數只用「季＋種子」自備的 SeededRandom，同輸入必得同結果。
 */
import { SeededRandom } from '../systems/SeededRandom';
import type { GradedEvent, ShowGrade } from './SeasonShowTypes';

export const SEASON_EVENT_KINDS = { captured: 'city_captured', alliance: 'alliance', defection: 'defection' } as const;

export interface GenCity {
    readonly id: string;
    readonly province: string;
    readonly tier?: string;
    readonly capital?: boolean;
}

export interface GenRoad {
    readonly from: string;
    readonly to: string;
}

export interface SeasonEventGenParams {
    strength: { tierWeight: Record<string, number>; capitalBonus: number };
    seasonMult: { attack: number[]; alliance: number[]; defection: number[] };
    attack: { minRatio: number; ratioCap: number; pBase: number; defenseMult: Record<string, number>; maxPerNationPerSeason: number; maxPerSeason: number; recentLossCooldownSeasons: number; hegemonyStartShare: number; hegemonyMinMult: number; hegemonyFullShare: number; lastStandCities: number; lastStandMult: number };
    alliance: { pBase: number; pThreatened: number; threatRatio: number; recentLossWindowSeasons: number; durationSeasons: number; maxPerSeason: number };
    defection: { pBase: number; pPerOwnerLossThisSeason: number; pWeakOwner: number; weakOwnerStrength: number; maxPerSeason: number };
    /** 新手保護：前 years 年內，持城數 ≤ minCities 的勢力不再被攻下或叛走城（years=0 關閉） */
    protection: { years: number; minCities: number };
    grade: { captureCapital: ShowGrade; captureFamous: ShowGrade; capture: ShowGrade; alliance: ShowGrade; defection: ShowGrade };
}

export interface AllianceRecord {
    readonly a: string;
    readonly b: string;
    readonly untilSeason: number;
}

/** 跨季延續的狀態（呼叫端存起來，下一季原樣傳回） */
export interface SeasonEventGenState {
    /** 城 id → 勢力 id */
    readonly cityNation: Readonly<Record<string, string>>;
    readonly alliances: readonly AllianceRecord[];
    /** 城 id → 最近一次易主的季 */
    readonly cityChangedSeason: Readonly<Record<string, number>>;
    /** 勢力 id → 最近一次失城的季 */
    readonly nationLossSeason: Readonly<Record<string, number>>;
}

export interface SeasonEventGenInput {
    /** 絕對季序（0 起算），season%4：0 春 1 夏 2 秋 3 冬 */
    readonly season: number;
    readonly seed: number;
    readonly cities: readonly GenCity[];
    readonly roads: readonly GenRoad[];
    readonly state: SeasonEventGenState;
    readonly params: SeasonEventGenParams;
    /** 勢力強度覆蓋（兵力等）；沒給的勢力用持有城推導 */
    readonly strengthOverride?: Readonly<Record<string, number>>;
    /** 不會被攻下也不會倒戈的城（玩家根據地州）；模擬裡沒有玩家，不擋的話會演出玩家的城被別人拿走 */
    readonly shieldedCityIds?: readonly string[];
}

export interface SeasonEventGenResult {
    readonly events: GradedEvent[];
    readonly state: SeasonEventGenState;
    /** 本季失去最後一座城的勢力：流亡（保留人、失城），不滅國（PROG-2-12294） */
    readonly exiled: string[];
    readonly strength: Record<string, number>;
}

const num = (v: unknown, d: number): number => (typeof v === 'number' && isFinite(v) ? v : d);
const GRADES: readonly string[] = ['S', 'A', 'B', 'C', 'D'];

/** 解析參數 JSON；缺欄位用預設，型別錯回預設（不丟例外） */
export function normalizeGenParams(raw: unknown): SeasonEventGenParams {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Record<string, unknown> | undefined>;
    const rec = (v: unknown, d: Record<string, number>): Record<string, number> => {
        const out: Record<string, number> = { ...d };
        if (v && typeof v === 'object') Object.keys(v as object).forEach((k) => { out[k] = num((v as Record<string, unknown>)[k], d[k] ?? 1); });
        return out;
    };
    const arr4 = (v: unknown): number[] => (Array.isArray(v) && v.length === 4 ? v.map((x) => num(x, 1)) : [1, 1, 1, 1]);
    const g = (v: unknown, d: ShowGrade): ShowGrade => (typeof v === 'string' && GRADES.indexOf(v) >= 0 ? v as ShowGrade : d);
    const pr = r.protection ?? {}, st = r.strength ?? {}, sm = r.seasonMult ?? {}, at = r.attack ?? {}, al = r.alliance ?? {}, de = r.defection ?? {}, gr = r.grade ?? {};
    return {
        strength: { tierWeight: rec(st.tierWeight, { famous: 3, mid: 2, small: 1, pass: 1.5, port: 1.5 }), capitalBonus: num(st.capitalBonus, 2) },
        seasonMult: { attack: arr4(sm.attack), alliance: arr4(sm.alliance), defection: arr4(sm.defection) },
        attack: {
            minRatio: num(at.minRatio, 0.9), ratioCap: num(at.ratioCap, 3), pBase: num(at.pBase, 0.14),
            defenseMult: rec(at.defenseMult, { capital: 0.45, famous: 0.7, pass: 0.6, mid: 1, small: 1.15, port: 0.9 }),
            maxPerNationPerSeason: num(at.maxPerNationPerSeason, 1), maxPerSeason: num(at.maxPerSeason, 3),
            recentLossCooldownSeasons: num(at.recentLossCooldownSeasons, 1),
            hegemonyStartShare: num(at.hegemonyStartShare, 0.25), hegemonyMinMult: num(at.hegemonyMinMult, 0.1), hegemonyFullShare: num(at.hegemonyFullShare, 0.4),
            lastStandCities: num(at.lastStandCities, 2), lastStandMult: num(at.lastStandMult, 0.5),
        },
        alliance: {
            pBase: num(al.pBase, 0.06), pThreatened: num(al.pThreatened, 0.35), threatRatio: num(al.threatRatio, 1.6),
            recentLossWindowSeasons: num(al.recentLossWindowSeasons, 2), durationSeasons: num(al.durationSeasons, 8), maxPerSeason: num(al.maxPerSeason, 2),
        },
        defection: {
            pBase: num(de.pBase, 0.01), pPerOwnerLossThisSeason: num(de.pPerOwnerLossThisSeason, 0.12), pWeakOwner: num(de.pWeakOwner, 0.04),
            weakOwnerStrength: num(de.weakOwnerStrength, 5), maxPerSeason: num(de.maxPerSeason, 2),
        },
        protection: { years: num(pr.years, 0), minCities: num(pr.minCities, 1) },
        grade: {
            captureCapital: g(gr.captureCapital, 'S'), captureFamous: g(gr.captureFamous, 'A'), capture: g(gr.capture, 'B'),
            alliance: g(gr.alliance, 'B'), defection: g(gr.defection, 'B'),
        },
    };
}

export function initialGenState(cityNation: Readonly<Record<string, string>>): SeasonEventGenState {
    return { cityNation: { ...cityNation }, alliances: [], cityChangedSeason: {}, nationLossSeason: {} };
}

const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** 勢力強度（城等級權重＋首都加成）；strengthOverride 有給的勢力用覆蓋值 */
export function computeStrength(
    cities: readonly GenCity[], cityNation: Readonly<Record<string, string>>, params: SeasonEventGenParams,
    override?: Readonly<Record<string, number>>,
): Record<string, number> {
    const out: Record<string, number> = {};
    cities.forEach((c) => {
        const n = cityNation[c.id];
        if (!n) return;
        out[n] = (out[n] ?? 0) + (params.strength.tierWeight[c.tier ?? 'small'] ?? 1) + (c.capital ? params.strength.capitalBonus : 0);
    });
    if (override) Object.keys(out).forEach((n) => { if (typeof override[n] === 'number') out[n] = override[n]; });
    return out;
}

function shuffle<T>(items: T[], rng: SeededRandom): T[] {
    const a = items.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng.next() * (i + 1));
        const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
}

/** 產生本季事件並推進狀態（不改輸入） */
export function generateSeasonEvents(input: SeasonEventGenInput): SeasonEventGenResult {
    const { season, params } = input;
    const q = ((season % 4) + 4) % 4;
    const rng = new SeededRandom(((season + 1) * 2654435761 + input.seed * 40503) >>> 0);
    const cityById: Record<string, GenCity> = {};
    input.cities.forEach((c) => { cityById[c.id] = c; });
    const shielded = new Set(input.shieldedCityIds ?? []);
    const adj: Record<string, string[]> = {};
    input.roads.forEach((r) => {
        if (!cityById[r.from] || !cityById[r.to]) return;
        (adj[r.from] = adj[r.from] ?? []).push(r.to);
        (adj[r.to] = adj[r.to] ?? []).push(r.from);
    });
    Object.keys(adj).forEach((k) => adj[k].sort());

    const owner: Record<string, string> = { ...input.state.cityNation };
    const changedSeason: Record<string, number> = { ...input.state.cityChangedSeason };
    const lossSeason: Record<string, number> = { ...input.state.nationLossSeason };
    const changedNow: Record<string, boolean> = {};
    const events: GradedEvent[] = [];
    let serial = 0;
    const nextId = (kind: string): string => `gen:${season}:${kind}:${serial++}`;

    // 過期同盟先移除（也移除已滅亡勢力的同盟）
    const aliveNow = (): Record<string, boolean> => {
        const a: Record<string, boolean> = {};
        Object.keys(owner).forEach((c) => { a[owner[c]] = true; });
        return a;
    };
    let alive = aliveNow();
    let alliances: AllianceRecord[] = input.state.alliances.filter((a) => a.untilSeason > season && alive[a.a] && alive[a.b]);
    const allied = (a: string, b: string): boolean => alliances.some((x) => pairKey(x.a, x.b) === pairKey(a, b));

    const strengthOf = (): Record<string, number> => computeStrength(input.cities, owner, params, input.strengthOverride);
    let strength = strengthOf();
    const nationCities = (n: string): string[] => input.cities.filter((c) => owner[c.id] === n).map((c) => c.id).sort();
    /** 勢力 n 與哪些他國城相鄰：回傳 [自城, 他城] 對 */
    const borderPairs = (n: string): Array<[string, string]> => {
        const out: Array<[string, string]> = [];
        nationCities(n).forEach((cid) => (adj[cid] ?? []).forEach((o) => { if (owner[o] && owner[o] !== n) out.push([cid, o]); }));
        return out;
    };
    const neighborNations = (n: string): string[] => {
        const s: Record<string, boolean> = {};
        borderPairs(n).forEach((p) => { s[owner[p[1]]] = true; });
        return Object.keys(s).sort();
    };
    const protectedNow = season < params.protection.years * 4;
    const capturesByDefender: Record<string, number> = {};
    const lastCaptureBy: Record<string, string> = {};

    const gradeFor = (kind: string, city: GenCity | undefined): ShowGrade => {
        if (kind === SEASON_EVENT_KINDS.alliance) return params.grade.alliance;
        if (kind === SEASON_EVENT_KINDS.defection) return params.grade.defection;
        if (city?.capital) return params.grade.captureCapital;
        if (city?.tier === 'famous') return params.grade.captureFamous;
        return params.grade.capture;
    };
    const push = (kind: string, cityId: string, actors: string[], magnitude: number): void => {
        const city = cityById[cityId];
        events.push({
            event: { id: nextId(kind), kind, cityId, provinceId: city?.province, actorIds: actors, magnitude },
            grade: gradeFor(kind, city), ruleId: 'season-event-gen',
        });
    };
    const transfer = (cityId: string, to: string): void => {
        owner[cityId] = to;
        changedSeason[cityId] = season;
        changedNow[cityId] = true;
    };

    // 1) 結盟：弱者被強鄰威脅或近期失城
    const allianceMult = params.seasonMult.alliance[q] ?? 1;
    let allianceCount = 0;
    const byWeakness = Object.keys(alive).sort((a, b) => (strength[a] - strength[b]) || (a < b ? -1 : 1));
    byWeakness.forEach((w) => {
        if (allianceCount >= params.alliance.maxPerSeason) return;
        const nbs = neighborNations(w);
        let aggressor: string | null = null;
        for (let i = 0; i < nbs.length; i++) {
            const n = nbs[i];
            if (allied(w, n)) continue;
            const ratio = strength[n] / Math.max(strength[w], 0.5);
            if (ratio >= params.alliance.threatRatio && (aggressor === null || strength[n] > strength[aggressor])) aggressor = n;
        }
        const recentLoss = lossSeason[w] !== undefined && season - lossSeason[w] <= params.alliance.recentLossWindowSeasons;
        const p = (params.alliance.pBase + (aggressor || recentLoss ? params.alliance.pThreatened : 0)) * allianceMult;
        if (rng.next() >= p) return;
        const foe = aggressor ?? (nbs.length ? nbs.slice().sort((a, b) => (strength[b] - strength[a]) || (a < b ? -1 : 1))[0] : null);
        if (!foe) return;
        const cand: Record<string, boolean> = {};
        neighborNations(w).concat(neighborNations(foe)).forEach((n) => { cand[n] = true; });
        const partners = Object.keys(cand).filter((n) => n !== w && n !== foe && !allied(w, n) && !allied(foe, n))
            .sort((a, b) => (strength[b] - strength[a]) || (a < b ? -1 : 1));
        if (partners.length === 0) return;
        const partner = partners[0];
        alliances = alliances.concat([{ a: w, b: partner, untilSeason: season + params.alliance.durationSeasons }]);
        const cityId = (borderPairs(w).find((p2) => owner[p2[1]] === partner)?.[0]) ?? nationCities(w)[0];
        push(SEASON_EVENT_KINDS.alliance, cityId, [w, partner], 2 + Math.min(4, Math.round(strength[partner] / 8)));
        allianceCount++;
    });

    // 2) 攻城
    const attackMult = params.seasonMult.attack[q] ?? 1;
    let captureCount = 0;
    const attackers = shuffle(Object.keys(alive).sort(), rng);
    attackers.forEach((att) => {
        if (captureCount >= params.attack.maxPerSeason) return;
        if (!alive[att]) return;
        let mine = 0;
        // 霸權煞車：持有城占比超過門檻後出兵意願遞減（避免全圖被一國吞併）
        const share = nationCities(att).length / Math.max(1, input.cities.length);
        const brake = share <= params.attack.hegemonyStartShare ? 1
            : Math.max(params.attack.hegemonyMinMult, 1 - (1 - params.attack.hegemonyMinMult) * (share - params.attack.hegemonyStartShare)
                / Math.max(0.01, params.attack.hegemonyFullShare - params.attack.hegemonyStartShare));
        const seenTarget: Record<string, boolean> = {};
        const cands: Array<{ from: string; to: string; p: number }> = [];
        borderPairs(att).forEach(([from, to]) => {
            const def = owner[to];
            if (shielded.has(to) || seenTarget[to] || changedNow[to] || allied(att, def)) return;
            if (changedSeason[to] !== undefined && season - changedSeason[to] <= params.attack.recentLossCooldownSeasons) return;
            const ratio = strength[att] / Math.max(strength[def], 0.5);
            if (ratio < params.attack.minRatio) return;
            seenTarget[to] = true;
            const c = cityById[to];
            const dm = c.capital ? params.attack.defenseMult.capital : (params.attack.defenseMult[c.tier ?? 'small'] ?? 1);
            if (protectedNow && nationCities(def).length <= params.protection.minCities) return;
            const lastStand = nationCities(def).length <= params.attack.lastStandCities ? params.attack.lastStandMult : 1;
            cands.push({ from, to, p: params.attack.pBase * Math.min(ratio, params.attack.ratioCap) * dm * attackMult * brake * lastStand });
        });
        cands.sort((a, b) => (b.p - a.p) || (a.to < b.to ? -1 : 1));
        cands.forEach((c) => {
            if (mine >= params.attack.maxPerNationPerSeason || captureCount >= params.attack.maxPerSeason) return;
            const def = owner[c.to];
            if (!def || def === att || changedNow[c.to]) return;
            if (protectedNow && nationCities(def).length <= params.protection.minCities) return;
            if (rng.next() >= c.p) return;
            transfer(c.to, att);
            lossSeason[def] = season;
            capturesByDefender[def] = (capturesByDefender[def] ?? 0) + 1;
            lastCaptureBy[def] = att;
            const w = (params.strength.tierWeight[cityById[c.to].tier ?? 'small'] ?? 1) + (cityById[c.to].capital ? params.strength.capitalBonus : 0);
            push(SEASON_EVENT_KINDS.captured, c.to, [att, def], Math.max(1, Math.round(w + 3)));
            mine++;
            captureCount++;
        });
        alive = aliveNow();
        strength = strengthOf();
    });

    // 3) 叛變：失城連鎖＋弱國
    const defectMult = params.seasonMult.defection[q] ?? 1;
    let defectCount = 0;
    Object.keys(alive).sort().forEach((n) => {
        nationCities(n).forEach((cid) => {
            if (defectCount >= params.defection.maxPerSeason || shielded.has(cid) || changedNow[cid] || owner[cid] !== n) return;
            const foreign = (adj[cid] ?? []).filter((o) => owner[o] && owner[o] !== n);
            if (foreign.length === 0) return;
            const weak = strength[n] <= params.defection.weakOwnerStrength ? params.defection.pWeakOwner : 0;
            const p = (params.defection.pBase + weak + params.defection.pPerOwnerLossThisSeason * (capturesByDefender[n] ?? 0)) * defectMult;
            if (p <= 0 || rng.next() >= p) return;
            const nbNations = foreign.map((o) => owner[o]);
            const prefer = lastCaptureBy[n];
            const to = prefer && nbNations.indexOf(prefer) >= 0 ? prefer
                : nbNations.slice().sort((a, b) => (strength[b] - strength[a]) || (a < b ? -1 : 1))[0];
            if (!to || to === n || allied(to, n)) return;
            if (nationCities(to).length / Math.max(1, input.cities.length) >= params.attack.hegemonyFullShare) return;
            if (nationCities(n).length <= 1) return;
            if (protectedNow && nationCities(n).length <= params.protection.minCities) return;
            transfer(cid, to);
            lossSeason[n] = season;
            push(SEASON_EVENT_KINDS.defection, cid, [to, n], 2);
            defectCount++;
        });
        strength = strengthOf();
    });

    alive = aliveNow();
    const before: Record<string, boolean> = {};
    Object.keys(input.state.cityNation).forEach((c) => { before[input.state.cityNation[c]] = true; });
    // 失去最後一座城 ＝ 流亡：君主與勢力名保留，只是沒有城（不再參與攻城與叛變）
    const exiled = Object.keys(before).filter((n) => !alive[n]).sort();
    const keptAlliances = alliances.filter((a) => alive[a.a] && alive[a.b]);
    return {
        events,
        state: { cityNation: owner, alliances: keptAlliances, cityChangedSeason: changedSeason, nationLossSeason: lossSeason },
        exiled,
        strength: computeStrength(input.cities, owner, params, input.strengthOverride),
    };
}

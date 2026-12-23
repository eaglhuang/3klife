/**
 * LordDeedsStore — 主公與武將互動的四個統一介面（純函式，操作傳入的存檔狀態，不碰 cc）。
 *   record  唯一寫入；只改該武將的字串（遇到壞串會把原字串搬到保留鍵，見下）
 *   recent  最近幾筆
 *   summary 終身總結＋推算（公式集中在本檔，不另存）
 *   exportText 只含代號與數字
 *
 * 存檔欄位：lordDeeds[武將id] 明細字串、lordSum[武將id] 總結字串（皆由 LordDeedsCodec 與本檔產生）。
 * 流水號：每位武將一條連續序號，首筆序號存在字串裡，其餘依順序加次數推回；擠掉最舊時首筆序號跟著加。
 *
 * 壞串處理：明細或總結讀不懂時，原字串一字不差搬到保留鍵 `<武將id>~keptN`（N 從 1 起，不覆蓋既有保留鍵），
 *   該武將另起新串，之後照常記。新串的流水號起點必須不撞舊號：
 *   明細可讀 → 承接其最大流水號；總結可讀 → 用總結的事件總次數；兩者都壞 → 以 atSec 為基準的大數起點（見 FALLBACK_SEQ_BASE）。
 *   保留鍵只供人工或日後救援，recent／summary／exportText 一律略過。
 *
 * 總結字串（版本 1）：版本|停留秒|最近相處日|目前連續天數|最長連續天數|動作清單
 *   動作清單每項：動作代號（見 LORD_ACTION_CODES）次數 首次季 首次分 最近季 最近分（base36，逗號分隔）
 *   日 = floor(atSec / 86400)；分 = floor(atSec / 60)。
 *
 * 喜愛度／停留度推算（favor、stayMinutes）只供讀取：目前沒有任何玩法或付費推薦讀它，
 *   除本檔與 GameSession 的查詢包裝外，程式碼不得直接引用（tests/LordDeedsGuard.test.ts 守門）。
 *   公式為暫定，待總 PM 裁定後才可接任何系統。
 *   喜愛度推算 favor = min(100, Σ 次數 × 動作權重)
 *   停留推算 stayMinutes = floor(停留秒 / 60)
 */
import {
    LORD_ACTION_CODES,
    LORD_DEEDS_PER_GENERAL,
    LORD_DEED_CODEC_VERSION,
    LORD_RESULT_CODES,
    STAY_SEC_CAP,
    decodeLordDeeds,
    encodeLordDeeds,
    type LordDeedRecord,
} from './LordDeedsCodec';

export interface LordDeedState {
    lordDeeds?: Record<string, string>;
    lordSum?: Record<string, string>;
}

export interface LordDeedInput {
    kind: string;
    target?: string;
    result?: string;
    season: number;
    atSec: number;
    staySec?: number;
}

export interface LordDeedActionSummary {
    kind: string;
    count: number;
    firstSeason: number;
    firstMinute: number;
    lastSeason: number;
    lastMinute: number;
}

export interface LordDeedSummary {
    actions: LordDeedActionSummary[];
    stayTotalSec: number;
    lastDay: number;
    curStreak: number;
    maxStreak: number;
    favor: number;
    stayMinutes: number;
}

export type LordDeedRecordResult = { ok: true } | { ok: false; reason: 'unknownKind' | 'badInput' };

export const LORD_SUM_VERSION = 1;

/** 兩份字串都壞、無法承接流水號時的起點基準（大數，遠大於一般事件總數） */
export const FALLBACK_SEQ_BASE = 2 ** 40;

const KEPT_MARK = '~kept';

/** 保留鍵（壞串搬移後的位置）：recent／summary／exportText 一律略過 */
export function isKeptKey(id: string): boolean {
    return id.includes(KEPT_MARK);
}

/** 動作權重（喜愛度推算用，暫定，只供讀取） */
const FAVOR_WEIGHT: Readonly<Record<string, number>> = Object.freeze({
    gift: 3,
    comfort: 3,
    praised: 2,
    task: 2,
    work: 1,
    practice: 1,
    outing: 1,
    academy: 1,
    carry: 1,
    order: 1,
    battle: 1,
    duel: 1,
    promoted: 2,
    scolded: -2,
    passedOver: -1,
});

const DAY_SEC = 86400;
const FAVOR_CAP = 100;
const KNOWN_KIND = new Set(Object.keys(LORD_ACTION_CODES));
const KNOWN_RESULT = new Set(Object.keys(LORD_RESULT_CODES));
const ACTION_NAMES: Readonly<Record<string, string>> = Object.freeze(Object.fromEntries(Object.entries(LORD_ACTION_CODES).map(([k, v]) => [v, k])));

const toB36 = (n: number): string => (n < 0 ? `-${(-n).toString(36)}` : n.toString(36));
const fromB36 = (raw: string): number | null => (/^-?[0-9a-z]+$/.test(raw) ? parseInt(raw, 36) : null);

/** 只留字串值；空值丟掉；沒有任何武將則回傳空物件（存檔不寫） */
export function normalizeLordDeedState(raw: unknown): LordDeedState {
    const pick = (v: unknown): Record<string, string> | undefined => {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
        const out: Record<string, string> = {};
        for (const [id, s] of Object.entries(v as Record<string, unknown>)) {
            if (typeof s === 'string' && s !== '') out[id] = s;
        }
        return Object.keys(out).length > 0 ? out : undefined;
    };
    const src = (raw ?? {}) as LordDeedState;
    const lordDeeds = pick(src.lordDeeds);
    const lordSum = pick(src.lordSum);
    return { ...(lordDeeds ? { lordDeeds } : {}), ...(lordSum ? { lordSum } : {}) };
}

interface ParsedSummary {
    stay: number;
    lastDay: number;
    cur: number;
    max: number;
    actions: Map<string, LordDeedActionSummary>;
    readable: boolean;
}

function parseSummary(raw: string | undefined): ParsedSummary {
    const empty: ParsedSummary = { stay: 0, lastDay: -1, cur: 0, max: 0, actions: new Map(), readable: true };
    if (raw === undefined || raw === '') return empty;
    const parts = raw.split('|');
    const bad: ParsedSummary = { ...empty, readable: false };
    if (parts.length !== 6 || Number(parts[0]) !== LORD_SUM_VERSION) return bad;
    const nums = [fromB36(parts[1]), fromB36(parts[2]), fromB36(parts[3]), fromB36(parts[4])];
    if (nums.some((n) => n === null)) return bad;
    const actions = new Map<string, LordDeedActionSummary>();
    if (parts[5] !== '') {
        for (const item of parts[5].split(',')) {
            const f = item.split(' ');
            if (f.length !== 6) return bad;
            const v = f.slice(1).map(fromB36);
            if (v.some((n) => n === null)) return bad;
            const kind = ACTION_NAMES[f[0]] ?? f[0];
            actions.set(kind, { kind, count: v[0]!, firstSeason: v[1]!, firstMinute: v[2]!, lastSeason: v[3]!, lastMinute: v[4]! });
        }
    }
    return { stay: nums[0]!, lastDay: nums[1]!, cur: nums[2]!, max: nums[3]!, actions, readable: true };
}

function encodeSummary(s: Omit<ParsedSummary, 'readable'>): string {
    const items = [...s.actions.values()].map((a) => `${LORD_ACTION_CODES[a.kind] ?? a.kind} ${toB36(a.count)} ${toB36(a.firstSeason)} ${toB36(a.firstMinute)} ${toB36(a.lastSeason)} ${toB36(a.lastMinute)}`);
    return [String(LORD_SUM_VERSION), toB36(s.stay), toB36(s.lastDay), toB36(s.cur), toB36(s.max), items.join(',')].join('|');
}

/**
 * 把傳進來的武將代號轉成正式武將 id（唯一入口用）：
 *   已是正式 id（在名冊內）→ 原樣；是傭兵的實例 uid → 該傭兵的正式武將 id；都不是 → null（不記）。
 */
export function resolveLordBondId(raw: string, rosterIds: ReadonlySet<string>, mercenaryGenerals: ReadonlyMap<string, string>): string | null {
    if (rosterIds.has(raw)) return raw;
    const formal = mercenaryGenerals.get(raw);
    return formal && rosterIds.has(formal) ? formal : null;
}

/** 找一個不存在的保留鍵：<id>~kept1、~kept2… */
function keptKeyFor(map: Record<string, string>, id: string): string {
    let n = 1;
    while (`${id}${KEPT_MARK}${n}` in map) n++;
    return `${id}${KEPT_MARK}${n}`;
}

/** 寫入一筆（唯一寫入點）。只改 generalId 那一格（壞串時另加一個保留鍵）。 */
export function record(state: LordDeedState, generalId: string, input: LordDeedInput): LordDeedRecordResult {
    if (isKeptKey(generalId)) return { ok: false, reason: 'badInput' };
    if (!KNOWN_KIND.has(input.kind)) return { ok: false, reason: 'unknownKind' };
    const result = input.result ?? '';
    if (result !== '' && !KNOWN_RESULT.has(result)) return { ok: false, reason: 'unknownKind' };
    if (!Number.isInteger(input.season) || input.season < 0 || !Number.isFinite(input.atSec) || input.atSec < 0) return { ok: false, reason: 'badInput' };
    const target = input.target ?? '';
    const stay = Math.min(STAY_SEC_CAP, Math.max(0, Math.floor(input.staySec ?? 0)));
    const minute = Math.floor(input.atSec / 60);
    const day = Math.floor(input.atSec / DAY_SEC);

    const deedsRaw = state.lordDeeds?.[generalId];
    const sumRaw = state.lordSum?.[generalId];
    let deeds = decodeLordDeeds(deedsRaw);
    let sum = parseSummary(sumRaw);

    // 流水號起點：不能撞舊號。能讀到的歷史取最大值；讀不到任何歷史（兩份都壞）才用大數基準。
    const deedsHasRaw = deedsRaw !== undefined && deedsRaw !== '';
    const sumHasRaw = sumRaw !== undefined && sumRaw !== '';
    const deedMax = deeds.readable && deeds.records.length > 0 ? deeds.firstSeq + deeds.records.reduce((a, r) => a + r.count, 0) - 1 : (deeds.readable ? deeds.firstSeq - 1 : 0);
    const sumTotal = [...sum.actions.values()].reduce((a, x) => a + x.count, 0);
    const knownFloor = Math.max(deedsHasRaw && deeds.readable ? deedMax : 0, sumHasRaw && sum.readable ? sumTotal : 0);
    const anyHistory = (deedsHasRaw && deeds.readable) || (sumHasRaw && sum.readable);
    const unknownHistory = !anyHistory && (deedsHasRaw || sumHasRaw);

    // 壞串：原字串一字不差搬到保留鍵，該武將另起新串
    if (!sum.readable) {
        state.lordSum = { ...(state.lordSum ?? {}), [keptKeyFor(state.lordSum ?? {}, generalId)]: sumRaw! };
        sum = parseSummary(undefined);
    }
    if (!deeds.readable) {
        state.lordDeeds = { ...(state.lordDeeds ?? {}), [keptKeyFor(state.lordDeeds ?? {}, generalId)]: deedsRaw! };
        deeds = decodeLordDeeds(undefined);
    }
    const startSeq = unknownHistory ? FALLBACK_SEQ_BASE + Math.floor(input.atSec) : knownFloor + 1;

    const records = deeds.records;
    let firstSeq = records.length === 0 ? startSeq : deeds.firstSeq;
    const last = records[records.length - 1];
    if (last && last.kind === input.kind && last.target === target && last.result === result && last.season === input.season) {
        last.count += 1;
        last.minute = minute;
        last.stay += stay;
    } else {
        records.push({ kind: input.kind, target, result, season: input.season, minute, count: 1, stay, seq: firstSeq });
    }
    while (records.length > LORD_DEEDS_PER_GENERAL) {
        firstSeq += records[0].count;
        records.shift();
    }
    state.lordDeeds = { ...(state.lordDeeds ?? {}), [generalId]: encodeLordDeeds(firstSeq, records) };

    const prev = sum.actions.get(input.kind);
    sum.actions.set(input.kind, prev
        ? { ...prev, count: prev.count + 1, lastSeason: input.season, lastMinute: minute }
        : { kind: input.kind, count: 1, firstSeason: input.season, firstMinute: minute, lastSeason: input.season, lastMinute: minute });
    sum.stay += stay;
    if (day > sum.lastDay) {
        sum.cur = sum.lastDay >= 0 && day === sum.lastDay + 1 ? sum.cur + 1 : 1;
        sum.max = Math.max(sum.max, sum.cur);
        sum.lastDay = day;
    }
    state.lordSum = { ...(state.lordSum ?? {}), [generalId]: encodeSummary(sum) };
    return { ok: true };
}

/** 最近幾筆，最新在前；filter 可指定動作名稱或判斷函式；保留鍵回空 */
export function recent(state: LordDeedState, generalId: string, n: number, filter?: string | ((r: LordDeedRecord) => boolean)): LordDeedRecord[] {
    if (isKeptKey(generalId)) return [];
    const d = decodeLordDeeds(state.lordDeeds?.[generalId]);
    if (!d.readable || n <= 0) return [];
    const pass = typeof filter === 'string' ? (r: LordDeedRecord) => r.kind === filter : (filter ?? (() => true));
    const out: LordDeedRecord[] = [];
    for (let i = d.records.length - 1; i >= 0 && out.length < n; i--) {
        if (pass(d.records[i])) out.push(d.records[i]);
    }
    return out;
}

/** 終身總結與推算值；讀不懂或保留鍵時回傳空總結 */
export function summary(state: LordDeedState, generalId: string): LordDeedSummary {
    const s = isKeptKey(generalId) ? parseSummary(undefined) : parseSummary(state.lordSum?.[generalId]);
    const actions = [...s.actions.values()].sort((a, b) => a.kind.localeCompare(b.kind));
    const weighted = actions.reduce((acc, a) => acc + a.count * (FAVOR_WEIGHT[a.kind] ?? 0), 0);
    return {
        actions,
        stayTotalSec: s.stay,
        lastDay: s.lastDay,
        curStreak: s.cur,
        maxStreak: s.max,
        favor: Math.max(0, Math.min(FAVOR_CAP, weighted)),
        stayMinutes: Math.floor(s.stay / 60),
    };
}

/** 給分析用的純代號與數字文字，每位武將一行：id \t 明細 \t 總結；保留鍵略過 */
export function exportText(state: LordDeedState, generalIds?: readonly string[]): string {
    const ids = (generalIds ?? [...new Set([...Object.keys(state.lordDeeds ?? {}), ...Object.keys(state.lordSum ?? {})])].sort())
        .filter((id) => !isKeptKey(id));
    return ids.map((id) => `${id}\t${state.lordDeeds?.[id] ?? ''}\t${state.lordSum?.[id] ?? ''}`).join('\n');
}

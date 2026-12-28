/**
 * FuMergeMigration — 傅肜（fu-shou）併入傅彤（fu-tong），讀檔時轉換（純邏輯，不依賴 cc）。
 *
 * 不升版號、不加欄位、重跑結果不變。整份存檔（含索引編碼欄位）與快照外的儲存都改；
 * 只有待上傳命令原文（commandOutbox、sync.action-log）原樣保留。
 */

import { decodeLordDeeds, decodeLordDict, encodeLordDeeds, encodeLordDict, LORD_DEEDS_PER_GENERAL } from '../../shared/LordDeedsCodec';
import { mergeLordSummaries } from '../../shared/LordDeedsStore';
import { lifeDictStamp } from '../../shared/LifeProfileStore';
import { decodeLifeProfile, encodeLifeProfile, type LifeProfile, type LifeRelation } from '../../shared/LifeProfileCodec';

export let FU_MERGE_ENABLED = true;

/** 只給測試用 */
export function setFuMergeForTest(on: boolean): void { FU_MERGE_ENABLED = on; }

const FROM = 'fu-shou';
const TO = 'fu-tong';
const VALUE_MAP: Readonly<Record<string, string>> = {
    [FROM]: TO,
    GEN_SHU_FU_SHOU: 'GEN_SHU_FU_TONG',
    BL_SHU_FU_SHOU: 'BL_SHU_FU_TONG',
};
/** 待上傳命令原文：原樣保留 */
const RAW_ROOTS = new Set(['commandOutbox']);
/** 快照外、跟著存檔走的儲存 */
export const FU_MERGE_STORE_KEYS: readonly string[] = [
    'generals_active', 'generals_active_ids', 'mentor_cards', 'spirit_cards', 'generals_archive_l5', 'compact_ancestors', 'pending_delete_queue',
    'branch_summaries', 'compaction_log', 'rollup_history', 'breeding_quota_records', 'battle_logs_recent', 'battle_logs_quarterly',
];
const LORD_ROOTS = ['lordDict', 'lordDeeds', 'lordSum', 'lifeProfile'];
/** 兩人都在字典裡時，傅肜原本那格改放這個記號：其他編號不用動 */
const TOMB = '~fu-merged';
/** 兩邊都有時相加；其餘數字取較高（本季好感淨額 friendshipSeason 也取較高，不相加） */
const SUM_ROOTS = new Set(['soulFragments', 'generalProductStock', 'economy', 'salaryLedger']);

const SHOU_BASE: Readonly<Record<string, number>> = { str: 72, int: 48, lea: 62, pol: 40, cha: 63, luk: 45, hp: 1352, ep: 59 };
const TONG_BASE: Readonly<Record<string, number>> = { str: 74, int: 50, lea: 65, pol: 42, cha: 60, luk: 48, hp: 1368, ep: 61 };
/** 天生戰法照傅彤（兵器跟著武將 id，不用另外改） */
const INBORN: Readonly<Record<string, string>> = {
    'tactic-tpl-tally-hundred-steps': 'tactic-insp-lance-thrust',
    'tactic-tpl-you-qi-counter': 'tactic-insp-haste',
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

/** 改名後會撞到另一個既有物件代號的複合字串（例如兩張 tally-death-…-4），加尾碼分開 */
let collisions: ReadonlyMap<string, string> = new Map();

function plainRename(text: string): string {
    return text.split(FROM).join(TO).split('FU_SHOU').join('FU_TONG').split('傅肜').join('傅彤');
}

const hasOld = (text: string): boolean => text.includes(FROM) || text.includes('FU_SHOU') || text.includes('傅肜');

function renameText(text: string): string {
    if (Object.prototype.hasOwnProperty.call(VALUE_MAP, text)) return VALUE_MAP[text];
    if (!hasOld(text)) return text;
    return collisions.get(text) ?? plainRename(text);
}

function findCollisions(value: unknown): Map<string, string> {
    const all = new Set<string>();
    const walk = (v: unknown): void => {
        if (typeof v === 'string') all.add(v);
        else if (Array.isArray(v)) v.forEach(walk);
        else if (isObj(v)) for (const [k, x] of Object.entries(v)) { all.add(k); walk(x); }
    };
    walk(value);
    const out = new Map<string, string>();
    for (const text of all) {
        if (!hasOld(text) || Object.prototype.hasOwnProperty.call(VALUE_MAP, text)) continue;
        // 只避開代號撞號；顯示文字（傅肜→傅彤）撞到同字串是正常的，不可加尾碼
        if (!text.includes(FROM) && !text.includes('FU_SHOU')) continue;
        // 整段就是舊 id 的（指向這位武將）本來就該併；只有物件自己的編號要避開
        if (text.split(/(\||#|__|:)/).includes(FROM)) continue;
        const next = plainRename(text);
        if (next !== text && all.has(next)) out.set(text, `${next}~m`);
    }
    return out;
}

/** 兩份同一把鍵的資料合起來：傅彤優先，數字取高（或相加），陣列聯集，缺的補上 */
function merge(tong: unknown, shou: unknown, sum: boolean): unknown {
    if (tong === undefined || tong === null) return shou;
    if (typeof tong === 'number' && typeof shou === 'number') return sum ? tong + shou : Math.max(tong, shou);
    if (typeof tong === 'boolean' && typeof shou === 'boolean') return tong || shou;
    if (Array.isArray(tong) && Array.isArray(shou)) return union(tong, shou);
    if (isObj(tong) && isObj(shou)) {
        const out: Obj = { ...tong };
        for (const [key, value] of Object.entries(shou)) out[key] = merge(out[key], value, sum);
        return out;
    }
    return tong;
}

function union(a: unknown[], b: unknown[]): unknown[] {
    const seen = new Set(a.map((v) => JSON.stringify(v)));
    return a.concat(b.filter((v) => !seen.has(JSON.stringify(v))));
}

const LINEAGE_LIST_KEYS: ReadonlySet<string> = new Set(['mentorIds', 'parentIds', 'motherParentIds']);

function rewrite(value: unknown, sum: boolean): unknown {
    if (typeof value === 'string') return renameText(value);
    if (Array.isArray(value)) {
        const out = value.map((v) => rewrite(v, sum));
        // 只有「id 清單」改名後需要去重；物件列（紀錄、道具）一筆都不能併掉
        const ids = value.includes(FROM) && value.includes(TO);
        return ids ? out.filter((v, i) => v !== TO || out.indexOf(TO) === i) : out;
    }
    if (!isObj(value)) return value;
    const out: Obj = {};
    // 傅彤的鍵先放，傅肜的併進去
    const keys = Object.keys(value).sort((a, b) => Number(renameText(a) !== a) - Number(renameText(b) !== b));
    for (const key of keys) {
        const next = renameText(key);
        const source = value[key];
        // 父母／師長變成同一人：原資料兩筆都留（只改名），顯示端用集合去重
        const item = LINEAGE_LIST_KEYS.has(next) && Array.isArray(source) ? source.map((v) => rewrite(v, sum)) : rewrite(source, sum);
        out[next] = Object.prototype.hasOwnProperty.call(out, next) ? merge(out[next], item, sum) : item;
    }
    return out;
}

type Counter = { season: number; count: number; last: number };

/** 好感行為次數：同一季取次數與最後季較高者；不同季整筆用較新的，不拼出不存在的「本季已做幾次」 */
function mergeActionLog(log: Obj): Obj {
    const out: Obj = {};
    const keys = Object.keys(log).sort((a, b) => Number(renameText(a) !== a) - Number(renameText(b) !== b));
    for (const key of keys) {
        const next = renameText(key);
        const item = log[key] as Counter;
        const prior = out[next] as Counter | undefined;
        if (!isObj(prior)) out[next] = item;
        else if (!isObj(item)) continue;
        else if (item.season !== prior.season) out[next] = item.season > prior.season ? item : prior;
        else out[next] = { season: prior.season, count: Math.max(prior.count, item.count), last: Math.max(prior.last, item.last) };
    }
    return out;
}

const isFu = (v: unknown): boolean => v === FROM || v === TO;
/** 兩端都是這兩人：合併後會變成自己配自己 */
const selfPair = (a: unknown, b: unknown): boolean => isFu(a) && isFu(b);
const selfKey = (key: string, sep: string): boolean => {
    const ids = key.split(sep);
    return ids.length === 2 && selfPair(ids[0], ids[1]);
};
const keepIf = (v: unknown, keep: (row: Obj) => boolean): unknown => (Array.isArray(v) ? v.filter((r) => !isObj(r) || keep(r)) : v);
const dropKeys = (v: unknown, drop: (key: string) => boolean): unknown =>
    (isObj(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => !drop(k))) : v);

/** 這兩人名冊上指向彼此（合併後指向自己）的師承、親代欄位拿掉 */
function dropSelfLinks(g: unknown): unknown {
    if (!isObj(g) || !isFu(g.id)) return g;
    const out: Obj = { ...g };
    for (const key of ['mentorIds', 'parentIds', 'motherParentIds']) {
        const list = out[key];
        if (Array.isArray(list)) out[key] = list.filter((id) => !isFu(id));
    }
    for (const key of ['fatherId', 'motherId']) if (isFu(out[key])) delete out[key];
    return out;
}

/** 成對資料：兩端是這兩人的那一筆在改名前就拿掉 */
function dropSelfPairs(raw: Obj): Obj {
    const out: Obj = { ...raw };
    const fix = (root: string, each: (v: unknown) => unknown): void => { if (raw[root] !== undefined) out[root] = each(raw[root]); };
    const patch = (v: unknown, key: string, each: (x: unknown) => unknown): unknown => (isObj(v) && v[key] !== undefined ? { ...v, [key]: each(v[key]) } : v);
    fix('dynamicRelations', (v) => keepIf(v, (r) => !selfPair(r.uidA, r.uidB)));
    fix('relationEventKeys', (v) => (Array.isArray(v) ? v.filter((k) => typeof k !== 'string' || !selfKey(k.slice(k.lastIndexOf('#') + 1), '|')) : v));
    fix('friendshipPairs', (v) => dropKeys(v, (k) => selfKey(k, '|')));
    fix('friendshipActionLog', (v) => dropKeys(v, (k) => selfKey(k.split('#')[0], '|')));
    fix('familySynergy', (v) => patch(v, 'pairs', (p) => dropKeys(p, (k) => selfKey(k, '__'))));
    fix('pedigreeProbes', (v) => (Array.isArray(v) ? v.filter((k) => typeof k !== 'string' || !selfKey(k, '__')) : v));
    fix('lifeBonds', (v) => keepIf(v, (r) => !selfPair(r.a, r.b)));
    fix('lifeStory', (v) => {
        const story = patch(v, 'pairs', (p) => dropKeys(p, (k) => selfKey(k, '|')));
        return patch(story, 'big', (big) => {
            if (!Array.isArray(big)) return big;
            const gone = big.map((e) => isObj(e) && selfPair(e.actorId, e.targetId));
            // causeIndex 指清單位置：跟著前移，指到拿掉的改 null
            const moved = (i: unknown): unknown => (typeof i !== 'number' ? i : gone[i] ? null : i - gone.slice(0, i).filter(Boolean).length);
            return big.filter((_, i) => !gone[i]).map((e) => (isObj(e) && e.causeIndex !== undefined ? { ...e, causeIndex: moved(e.causeIndex) } : e));
        });
    });
    fix('swornPacts', (v) => {
        const state = patch(v, 'severedPairs', (p) => (Array.isArray(p) ? p.filter((k) => typeof k !== 'string' || !selfKey(k, '|')) : p));
        return patch(state, 'pacts', (pacts) => (Array.isArray(pacts) ? pacts.flatMap((p) => {
            const ids = isObj(p) && Array.isArray(p.swornBrotherIds) ? p.swornBrotherIds : [];
            if (!isObj(p)) return [p];
            // 合併後只剩一個人的盟約不成立
            if (ids.includes(FROM) && ids.includes(TO) && ids.every(isFu)) return [];
            if (!isObj(p.severedBy) || !selfPair(p.severedBy.offenderId, p.severedBy.victimId)) return [p];
            const { severedBy: _self, ...rest } = p;
            return [rest];
        }) : pacts));
    });
    fix('idleProposals', (v) => patch(v, 'ledger', (l) => patch(l, 'entries', (e) => keepIf(e, (r) => !selfPair(r.generalId, r.partnerId)))));
    fix('generalMind', (v) => {
        const perFu = (map: unknown, each: (x: unknown) => unknown): unknown =>
            (isObj(map) ? Object.fromEntries(Object.entries(map).map(([id, x]) => [id, isFu(id) ? each(x) : x])) : map);
        const events = patch(v, 'events', (m) => perFu(m, (list) => (Array.isArray(list) ? list.map((e) => {
            if (!isObj(e) || !isFu(e.partnerId)) return e;
            const { partnerId: _self, ...rest } = e;
            return rest;
        }) : list)));
        return patch(events, 'ledger', (m) => perFu(m, (l) => {
            const partners = patch(l, 'partners', (p) => dropKeys(p, isFu));
            return patch(partners, 'grudges', (g) => (Array.isArray(g) ? g.filter((id) => !isFu(id)) : g));
        }));
    });
    return out;
}

const asTo = (v: unknown): unknown => (v === FROM ? TO : v);
const unordered = (ids: readonly unknown[]): string => ids.map(asTo).map(String).sort().join('|');

/**
 * 原本指傅肜的一筆，併進原本就指傅彤的同一對象那筆（key 為改名後的鍵）。
 * 只併合併造成的重複：本來就有的多筆不互併，對不到的原樣留著。
 */
function mergeRows<T>(rows: readonly T[], key: (r: T) => string, shou: (r: T) => boolean, join: (base: T, extra: T) => T): T[] {
    const out = rows.slice();
    const gone = new Set<number>();
    rows.forEach((row, i) => {
        if (!shou(row)) return;
        const at = rows.findIndex((r) => !shou(r) && key(r) === key(row));
        if (at < 0) return;
        out[at] = join(out[at], row);
        gone.add(i);
    });
    return out.filter((_, i) => !gone.has(i));
}

const num = (v: unknown): number => Number(v) || 0;

/** 結義盟約：成員相同的兩筆併一筆；割袍是旗標聯集（有就失效），時間取早 */
function joinPact(a: Obj, b: Obj): Obj {
    const cuts = [a.severedBy, b.severedBy].filter(isObj).sort((x, y) => num(x.season) - num(y.season));
    return {
        ...a,
        createdSeason: Math.min(num(a.createdSeason), num(b.createdSeason)),
        isPactActive: !cuts.length && (a.isPactActive !== false || b.isPactActive !== false),
        ...(cuts.length ? { severedBy: cuts[0] } : {}),
    };
}

const BOND_RANK: Readonly<Record<string, number>> = { confidant: 0, married: 1, widowed: 2 };
/** 一人一季一個提案：留進度較後面的那筆 */
const PROPOSAL_RANK: Readonly<Record<string, number>> = { pending: 0, declined: 1, failed: 2, accepted: 3, settled: 4 };

/** 兩邊流水照季序接起來，一筆不併 */
const bySeason = (a: unknown[], b: unknown[]): unknown[] => a.concat(b).sort((x, y) => num(isObj(x) && x.season) - num(isObj(y) && y.season));

function concatKeys(map: unknown, rename: (key: string) => string): unknown {
    if (!isObj(map)) return map;
    const out: Obj = { ...map };
    for (const key of Object.keys(map)) {
        const next = rename(key);
        if (next === key || !Array.isArray(out[next]) || !Array.isArray(out[key])) continue;
        out[next] = bySeason(out[next] as unknown[], out[key] as unknown[]);
        delete out[key];
    }
    return out;
}

/** 合併後同一對象的重複筆（在改名前處理，才分得出哪一筆原本指傅肜） */
function mergeDoubles(raw: Obj): Obj {
    const out: Obj = { ...raw };
    const fix = (root: string, each: (v: unknown) => unknown): void => { if (out[root] !== undefined) out[root] = each(out[root]); };
    const patch = (v: unknown, key: string, each: (x: unknown) => unknown): unknown => (isObj(v) && v[key] !== undefined ? { ...v, [key]: each(v[key]) } : v);
    const rows = (v: unknown, key: (r: Obj) => string, shou: (r: Obj) => boolean, join: (a: Obj, b: Obj) => Obj): unknown =>
        (Array.isArray(v) && v.every(isObj) ? mergeRows(v as Obj[], key, shou, join) : v);
    const texts = (v: unknown, key: (t: string) => string): unknown =>
        (Array.isArray(v) && v.every((t) => typeof t === 'string') ? mergeRows(v as string[], key, (t) => t.includes(FROM), (a) => a) : v);
    const pairText = (text: string): string => unordered(text.split('|'));

    fix('dynamicRelations', (v) => rows(v,
        (r) => `${String(r.type)}#${r.type === 'PARENT_CHILD' ? `${String(asTo(r.uidA))}>${String(asTo(r.uidB))}` : unordered([r.uidA, r.uidB])}`,
        (r) => r.uidA === FROM || r.uidB === FROM,
        (a, b) => ({
            ...a,
            intimacy: Math.max(num(a.intimacy), num(b.intimacy)),
            decayRate: Math.max(num(a.decayRate), num(b.decayRate)),
            createdSeason: Math.min(num(a.createdSeason), num(b.createdSeason)),
        })));
    fix('lifeBonds', (v) => rows(v, (r) => unordered([r.a, r.b]), (r) => r.a === FROM || r.b === FROM, (a, b) => {
        const diff = BOND_RANK[String(b.kind)] - BOND_RANK[String(a.kind)];
        if (diff > 0) return { ...a, kind: b.kind, seasonIndex: b.seasonIndex };
        if (diff < 0) return a;
        // 喪偶季算再婚冷卻取晚；結親、知己是起始時間取早
        const pick = a.kind === 'widowed' ? Math.max : Math.min;
        return { ...a, seasonIndex: pick(num(a.seasonIndex), num(b.seasonIndex)) };
    }));
    fix('swornPacts', (v) => {
        const members = (p: Obj): unknown[] => (Array.isArray(p.swornBrotherIds) ? p.swornBrotherIds : []);
        const state = patch(v, 'pacts', (p) => rows(p, (r) => unordered(members(r)), (r) => members(r).includes(FROM), joinPact));
        return patch(state, 'severedPairs', (p) => texts(p, pairText));
    });
    // 事件鍵「場次#事件#甲|乙」：同一場同一事件同一對只留一個已播記號
    fix('relationEventKeys', (v) => texts(v, (t) => {
        const at = t.lastIndexOf('#') + 1;
        return t.slice(0, at).split(FROM).join(TO) + pairText(t.slice(at));
    }));
    fix('pedigreeProbes', (v) => texts(v, (t) => t.split('__').map(asTo).join('__')));
    fix('idleProposals', (v) => patch(v, 'ledger', (l) => patch(l, 'entries', (e) => rows(e,
        (r) => String(asTo(r.generalId)), (r) => r.generalId === FROM,
        (a, b) => (PROPOSAL_RANK[String(b.status)] > PROPOSAL_RANK[String(a.status)] ? b : a)))));
    fix('lifeStory', (v) => patch(v, 'pairs', (p) => concatKeys(p, (k) => (k.includes(FROM) ? pairText(k) : k))));
    fix('generalMind', (v) => patch(v, 'events', (m) => concatKeys(m, (k) => String(asTo(k)))));
    return out;
}

/** 同一對象同一種類的生活圈關係併一筆：強度取絕對值大者（仇恨是負數），季拿來算衰減所以取晚，老仇旗標保留 */
function joinRelations(a: LifeRelation[], b: LifeRelation[]): LifeRelation[] {
    const out = a.slice();
    for (const r of b) {
        const at = out.findIndex((x) => x.kind === r.kind && asTo(x.target) === asTo(r.target));
        if (at < 0) { out.push(r); continue; }
        const x = out[at];
        const strong = Math.abs(r.strength) > Math.abs(x.strength) ? r : x;
        out[at] = {
            target: x.target,
            kind: x.kind,
            strength: strong.strength,
            cause: x.cause === 'H' || r.cause === 'H' ? 'H' : strong.cause,
            season: Math.max(x.season, r.season),
            ...(x.brief && r.brief ? { brief: true } : {}),
        };
    }
    return out;
}

/** 傅肜那筆改成傅彤：數值保留成長量、天生戰法換成傅彤的、原本的戰法收進已學 */
function asTong(entry: Obj): Obj {
    const named = rewrite(entry, false) as Obj;
    const shift = (target: Obj): void => {
        for (const key of Object.keys(SHOU_BASE)) {
            if (typeof target[key] === 'number') target[key] = (target[key] as number) + TONG_BASE[key] - SHOU_BASE[key];
        }
    };
    shift(named);
    if (typeof named.currentHp === 'number') named.currentHp = (named.currentHp as number) + TONG_BASE.hp - SHOU_BASE.hp;
    if (isObj(named.stats)) { const stats = { ...named.stats }; shift(stats); named.stats = stats; }
    if (named.epRating === 'B') named.epRating = 'B+';
    if (Array.isArray(named.tacticSlots)) {
        const kept: string[] = [];
        named.tacticSlots = named.tacticSlots.map((slot) => {
            const id = isObj(slot) ? slot.tacticId : undefined;
            if (!isObj(slot) || typeof id !== 'string' || !INBORN[id]) return slot;
            kept.push(id);
            return { ...slot, tacticId: INBORN[id] };
        });
        if (kept.length) named.learnedTactics = union(Array.isArray(named.learnedTactics) ? named.learnedTactics : [], kept);
    }
    return named;
}

function mergeRoster(list: unknown[]): unknown[] {
    const roster = list.map(dropSelfLinks);
    const shou = roster.filter((g): g is Obj => isObj(g) && g.id === FROM).map(asTong);
    const rest = roster.filter((g) => !(isObj(g) && g.id === FROM)).map((g) => rewrite(g, false));
    if (!shou.length) return rest;
    const at = rest.findIndex((g) => isObj(g) && g.id === TO);
    if (at < 0) return rest.concat(shou);
    const tong = rest[at] as Obj;
    // 一位已逝、一位在世：以在世的那筆為底，免得合併後人沒了
    const aliveShou = tong.status === 'dead' ? shou.findIndex((g) => g.status !== 'dead') : -1;
    let merged = aliveShou >= 0 ? shou[aliveShou] : tong;
    for (const other of aliveShou >= 0 ? [tong, ...shou.filter((_, i) => i !== aliveShou)] : shou) {
        const slots = merged.tacticSlots;
        const next = merge(merged, other, false) as Obj;
        // 出戰戰法格照傅彤；傅肜格子裡多出來的收進已學
        if (Array.isArray(slots)) {
            next.tacticSlots = slots;
            const have = new Set(slots.map((s) => (isObj(s) ? s.tacticId : undefined)));
            const extra = (Array.isArray(other.tacticSlots) ? other.tacticSlots : [])
                .map((s) => (isObj(s) ? s.tacticId : undefined))
                .filter((id): id is string => typeof id === 'string' && !have.has(id));
            if (extra.length) next.learnedTactics = union(Array.isArray(next.learnedTactics) ? next.learnedTactics : [], extra);
        }
        merged = next;
    }
    return rest.map((g, i) => (i === at ? merged : g));
}

/** 兩人同一裝備欄都有東西：傅彤的不動，傅肜那件卸回倉庫（不刪） */
function unequipClashes(records: unknown[]): unknown[] {
    const slotOf = (r: Obj): string => `${String(r.Item_Type)}|${String(r.slotId ?? r.Slot_Type)}`;
    const taken = new Set(records.filter((r): r is Obj => isObj(r) && r.equippedBy === TO).map(slotOf));
    return records.map((r) => (isObj(r) && r.equippedBy === FROM && taken.has(slotOf(r)) ? { ...r, equippedBy: null } : r));
}

/** 主公事蹟／人物小傳：解碼、改指向傅彤、重新編碼 */
function mergeLordFields(raw: Obj): Obj {
    const state = Object.fromEntries(LORD_ROOTS.filter((k) => raw[k] !== undefined).map((k) => [k, raw[k]])) as Obj;
    const dict = decodeLordDict(state.lordDict);
    const ids = dict.readable ? dict.ids : [];
    const from = ids.indexOf(FROM);
    const to = ids.indexOf(TO);
    const newIds = ids.map((id, i) => (i === from && to >= 0 ? TOMB : renameText(id)));
    const out: Obj = {};
    if (state.lordDict !== undefined) out.lordDict = dict.readable && ids.some(hasOld) ? encodeLordDict(newIds) : state.lordDict;
    const moveKeys = (map: unknown, each: (value: string, id: string) => string, join: (a: string, b: string) => string | null): Obj => {
        const next: Obj = {};
        const entries = Object.entries(isObj(map) ? map : {}).sort((a, b) => Number(hasOld(a[0])) - Number(hasOld(b[0])));
        for (const [id, value] of entries) {
            let key = renameText(id);
            const item = each(value as string, id);
            if (next[key] !== undefined) {
                // 壞值不參與合併：留讀得懂的那一份
                if (typeof item !== 'string' || typeof next[key] !== 'string') { if (typeof item === 'string') next[key] = item; continue; }
                const joined = key.includes('~kept') ? null : join(next[key] as string, item);
                if (joined !== null) { next[key] = joined; continue; }
                const base = key.split('~kept')[0];
                let n = 1;
                while (next[`${base}~kept${n}`] !== undefined) n++;
                key = `${base}~kept${n}`;
            }
            next[key] = item;
        }
        return next;
    };
    if (state.lordDeeds !== undefined) {
        out.lordDeeds = moveKeys(state.lordDeeds, (value, id) => {
            if (id.includes('~kept') || !dict.readable) return value;
            const d = decodeLordDeeds(value, ids);
            const self = (r: { target: string }): boolean => selfPair(id, r.target);
            if (!d.readable || !d.records.some((r) => hasOld(r.target) || self(r))) return value;
            return encodeLordDeeds(d.firstSeq, d.records.filter((r) => !self(r)).map((r) => ({ ...r, target: r.target === FROM ? TO : renameText(r.target) })), newIds);
        }, (a, b) => {
            const x = decodeLordDeeds(a, newIds);
            const y = decodeLordDeeds(b, newIds);
            if (!x.readable || !y.readable) return null;
            const records = x.records.concat(y.records).sort((p, q) => p.season - q.season || p.minute - q.minute).slice(-LORD_DEEDS_PER_GENERAL);
            const end = Math.max(x.firstSeq + x.records.length, y.firstSeq + y.records.length);
            return encodeLordDeeds(Math.max(0, end - records.length), records, newIds);
        });
    }
    if (state.lordSum !== undefined) out.lordSum = moveKeys(state.lordSum, (value) => value, mergeLordSummaries);
    if (isObj(state.lifeProfile)) out.lifeProfile = mergeLife(state.lifeProfile, ids, newIds, from, to);
    return out;
}

function mergeLife(save: Obj, ids: readonly string[], newIds: readonly string[], from: number, to: number): Obj {
    const out: Obj = { ...save };
    const stamp = typeof save.d === 'string' ? save.d : '';
    const len = parseInt(stamp.split('.')[0], 36);
    const fresh = Number.isInteger(len) && len >= 0 && len <= ids.length && lifeDictStamp(ids.slice(0, len)) === stamp;
    if (fresh) out.d = lifeDictStamp(newIds.slice(0, len));
    const index = (code: string): string => (to >= 0 && from >= 0 && parseInt(code, 36) === from ? to.toString(36) : code);
    const remap = (text: unknown, fields: number): unknown => (typeof text !== 'string' || !fresh ? text
        : text.split(',').map((item) => item.split('.').map((f, i) => (i < fields ? index(f) : f)).join('.')).join(','));
    // 撞上紀錄「自己.仇人」兩格是這兩人的整筆拿掉
    const both = (item: string): boolean => {
        const [a, b] = item.split('.').map((f) => parseInt(f, 36));
        return [a, b].every((n) => n >= 0 && (n === from || n === to));
    };
    if (save.e !== undefined) out.e = remap(fresh && typeof save.e === 'string' ? save.e.split(',').filter((item) => !both(item)).join(',') : save.e, 2);
    if (save.n !== undefined) out.n = remap(save.n, 1);
    if (isObj(save.p)) {
        const next: Obj = {};
        const entries = Object.entries(save.p).sort((a, b) => Number(hasOld(a[0])) - Number(hasOld(b[0])));
        for (const [id, value] of entries) {
            const key = renameText(id);
            const decoded = fresh && !id.includes('~kept') ? decodeLifeProfile(value, ids) : null;
            let item = value as string;
            if (decoded) {
                const target = (t: string): string => (t === '' ? t : t === FROM ? TO : renameText(t));
                decoded.relations = joinRelations(decoded.relations.filter((r) => r.target !== FROM), decoded.relations.filter((r) => r.target === FROM))
                    .map((r) => ({ ...r, target: target(r.target) })).filter((r) => r.target !== key);
                decoded.events = decoded.events.filter((e) => !selfPair(id, e.target)).map((e) => ({ ...e, target: target(e.target ?? '') }));
                const prior = next[key] === undefined ? null : decodeLifeProfile(next[key], newIds);
                item = encodeLifeProfile(prior ? joinProfiles(prior, decoded) : decoded, newIds);
            } else if (next[key] !== undefined) continue;
            next[key] = item;
        }
        out.p = next;
    }
    return out;
}

function joinProfiles(a: LifeProfile, b: LifeProfile): LifeProfile {
    const rank = { fine: 2, mid: 1, coarse: 0 };
    const places = new Map(a.places.map((p) => [p.id, p.count]));
    for (const p of b.places) places.set(p.id, (places.get(p.id) ?? 0) + p.count);
    const traits = { ...a.traits };
    for (const key of Object.keys(traits) as (keyof typeof traits)[]) if (Math.abs(b.traits[key] ?? 0) > Math.abs(traits[key] ?? 0)) traits[key] = b.traits[key];
    const unknown = union(a.unknownEvents ?? [], b.unknownEvents ?? []) as NonNullable<LifeProfile['unknownEvents']>;
    return {
        ...a,
        tier: rank[b.tier] > rank[a.tier] ? b.tier : a.tier,
        job: a.job || b.job,
        traits,
        places: Array.from(places).map(([id, count]) => ({ id, count })),
        skills: union(a.skills, b.skills) as string[],
        relations: joinRelations(a.relations, b.relations),
        events: a.events.concat(b.events),
        ...(unknown.length ? { unknownEvents: unknown } : {}),
    };
}

/** 兩邊都有傅肜傅彤時，敵方勢力名冊不可出現重複或和我方重複的人 */
function dropDoubleOfficers(rivals: unknown, mine: boolean): unknown {
    if (!isObj(rivals) || !Array.isArray(rivals.nations)) return rivals;
    let seen = mine;
    return {
        ...rivals,
        nations: rivals.nations.map((n) => {
            if (!isObj(n) || !isObj(n.officerRoster) || !Array.isArray(n.officerRoster.officers)) return n;
            const officers = n.officerRoster.officers.filter((o) => {
                if (!isObj(o) || o.generalId !== TO) return true;
                const keep = !seen;
                seen = true;
                return keep;
            });
            return { ...n, officerRoster: { ...n.officerRoster, officers } };
        }),
    };
}

/** 兩人各占一格時只留一格：同一人合併後不能出現兩次（退費規則不存在的系統不動，另送裁） */
function releaseDoubles(raw: Obj): Obj {
    const out: Obj = { ...raw };
    const list = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : []);
    // 列可能是 null（壞檔）：原樣留著交給後面的檢查，不可在這裡丟錯讓整份讀不進
    const at = (row: unknown, key: string): unknown => (isObj(row) ? row[key] : undefined);
    // 兩人都有時，拿掉「開始得晚」的那一位的全部格子；同時開始留傅彤
    const keepFirst = (rows: Obj[], who: string, since: string): Obj[] => {
        const start = (id: string): number => Math.min(...rows.filter((r) => at(r, who) === id).map((r) => Number(r[since]) || 0));
        if (!rows.some((r) => at(r, who) === FROM) || !rows.some((r) => at(r, who) === TO)) return rows;
        // 一位在學府當學生、另一位在當教官：留教官；其餘留先開始的
        const has = (id: string, kind: string): boolean => rows.some((r) => at(r, who) === id && r.kind === kind);
        const teacherWins = (teacher: string, student: string): boolean => has(teacher, 'mentorAssign') && has(student, 'academy');
        const drop = teacherWins(FROM, TO) ? TO : teacherWins(TO, FROM) ? FROM : start(FROM) < start(TO) ? TO : FROM;
        return rows.filter((r) => at(r, who) !== drop);
    };
    if (Array.isArray(raw.occupancy)) out.occupancy = keepFirst(list(raw.occupancy), 'personId', 'since');
    if (isObj(raw.generalDispatch) && Array.isArray(raw.generalDispatch.active)) {
        out.generalDispatch = { ...raw.generalDispatch, active: keepFirst(list(raw.generalDispatch.active), 'generalId', 'startedAtMs') };
    }
    if (Array.isArray(raw.governanceAssignments)) {
        const rows = list(raw.governanceAssignments);
        out.governanceAssignments = rows.some((r) => at(r, 'generalUid') === TO) ? rows.filter((r) => at(r, 'generalUid') !== FROM) : rows;
    }
    // 俘虜：我方已有其中一位→俘虜那筆移除（碎片另外相加，不給別的）；兩位都是俘虜→留一筆
    if (isObj(raw.prison)) {
        const mine = list(raw.roster).some((g) => isFu(at(g, 'id')));
        let held = mine;
        const keep = (id: unknown): boolean => {
            if (id !== FROM && id !== TO) return true;
            const first = !held;
            held = true;
            return first;
        };
        const prison: Obj = { ...raw.prison };
        if (Array.isArray(prison.prisoners)) prison.prisoners = list(prison.prisoners).filter((r) => keep(at(r, 'targetUid')));
        if (Array.isArray(prison.pending)) prison.pending = list(prison.pending).filter((r) => keep(at(at(r, 'record'), 'targetUid')));
        out.prison = prison;
    }
    return out;
}

const mentions = (value: unknown): boolean => hasOld(JSON.stringify(value) ?? '');

export function migrateFuMerge(raw: Record<string, unknown>): Record<string, unknown> {
    if (!FU_MERGE_ENABLED) return raw;
    const scan = Object.fromEntries(Object.entries(raw).filter(([k]) => !RAW_ROOTS.has(k)));
    const lord = decodeLordDict(raw.lordDict);
    if (!mentions(scan) && !lord.ids.some(hasOld)) return raw;
    collisions = findCollisions(scan);
    const hadBoth = (Array.isArray(raw.roster) ? raw.roster : []).some((g) => isObj(g) && (g.id === FROM || g.id === TO));
    const fields = mergeLordFields(raw);
    const single = releaseDoubles(mergeDoubles(dropSelfPairs(raw)));
    const out: Record<string, unknown> = {};
    for (const [root, value] of Object.entries(single)) {
        if (RAW_ROOTS.has(root)) out[root] = value;
        else if (LORD_ROOTS.includes(root)) out[root] = fields[root] ?? value;
        else if (root === 'friendshipActionLog' && isObj(value)) out[root] = mergeActionLog(value);
        else if (root === 'roster' && Array.isArray(value)) out[root] = mergeRoster(value);
        else if (root === 'inventoryRecords' && Array.isArray(value)) out[root] = rewrite(unequipClashes(value), false);
        else out[root] = rewrite(value, SUM_ROOTS.has(root));
    }
    if (out.rivals !== undefined && mentions(raw.rivals)) out.rivals = dropDoubleOfficers(out.rivals, hadBoth);
    collisions = new Map();
    return out;
}

/** 快照外的儲存：讀檔時併一次；沒有舊 id 的不寫回 */
export async function migrateFuMergeStores(store: {
    get<T>(key: string): Promise<T | null>;
    set<T>(key: string, value: T): Promise<void>;
}, year = 0): Promise<void> {
    if (!FU_MERGE_ENABLED) return;
    // 冷封存依年、季分鍵
    const cold: string[] = [];
    for (let y = 1; y <= year; y++) for (let q = 1; q <= 4; q++) cold.push(`cold_archive_season_${y}_Q${q}`);
    for (const key of FU_MERGE_STORE_KEYS.concat(cold)) {
        const value = await store.get<unknown>(key);
        if (value === null || value === undefined || !mentions(value)) continue;
        collisions = findCollisions(value);
        const next = key === 'generals_active' && Array.isArray(value) ? mergeRoster(value) : rewrite(value, false);
        collisions = new Map();
        try {
            await store.set(key, next);
        } catch (e) {
            // 空間不足等寫入失敗不可擋住讀檔：主檔已轉好，這一鍵下次讀檔會再併
            console.warn(`[FuMerge] ${key} 改名寫入失敗，下次讀檔再試`, e);
        }
    }
}

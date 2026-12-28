/**
 * MountStable — 坐騎的持有、配／換／卸、取得與舊裝備轉換（全是純函式，不改輸入）。
 *
 * 存檔用既有的 mounts 欄位（id、y、h），由 GameSession 讀寫；這裡只負責兩種格式互換。
 * 不扣錢、不判斷「城是否第一次打下」，那些由呼叫端負責。
 *
 * Unity 對照：一個唯讀狀態 struct 加一組回傳新狀態的 static 方法。
 */
import {
    COMMON_MOUNTS, FAMOUS_MOUNTS, GEAR_TO_MOUNT, MOUNT_RULES, isFamousMount, mountDefOf, mountOn, mountPersonId,
    type MountDef, type MountSource,
} from './MountData';
import type { InventoryRecord } from '../InventoryProjection';
import { SAVE_EXTRA_LIMITS, type MountRecord } from '../../storage/SaveExtraFields';

export const STABLE_HOLDER = 'stable';

export interface MountRow {
    /** 唯一鍵兼來源鍵，例如 h:city:<cityId> */
    id: string;
    /** 馬種 */
    k: string;
    /** 持有人：武將 id；stable＝馬廄；house:<id>＝在該主君府中沒人騎 */
    h: string;
    /** 取得季序（開局為 0） */
    s: number;
}

export interface MountState {
    list: readonly MountRow[];
}

/* 存檔 id＝「馬種~季內第幾季＋來源鍵（去掉 h:）」；年放在 y，所以取得季序 s＝y×4＋季。 */
const KEY_MAX = SAVE_EXTRA_LIMITS.idMaxLen - 2
    - Math.max(...[...FAMOUS_MOUNTS, ...COMMON_MOUNTS].map((d) => d.k.length));

/** 來源鍵在存檔裡的寫法；太長（超過欄位上限）改用固定雜湊，讀回後仍認得出是同一次機會 */
function saveKeyOf(rowId: string): string {
    const key = rowId.replace(/^h:/, '');
    if (key.length <= KEY_MAX) return key;
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    // 保留來源字首，「本季免費名額」才數得到
    const source = /^(city|merit|caravan|encounter):/.exec(key)?.[0] ?? '';
    return `${source}#${(h >>> 0).toString(36)}`;
}

/** 記憶體 → 存檔：同一匹（名馬同馬種）只寫一筆、同一人只掛一匹（多的回馬廄）；在馬廄的不寫 h */
export function mountRecordsOf(state: MountState): MountRecord[] {
    const out: MountRecord[] = [];
    const seen = new Set<string>();
    const riders = new Set<string>();
    for (const row of state.list) {
        const key = saveKeyOf(row.id);
        const same = isFamousMount(row.k) ? row.k : key;
        if (out.length >= SAVE_EXTRA_LIMITS.mountMax || seen.has(same)) continue;
        seen.add(same);
        const rec: MountRecord = { id: `${row.k}~${row.s % 4}${key}`, y: Math.floor(row.s / 4) };
        const who = mountPersonId(row.h);
        if (who !== STABLE_HOLDER && !riders.has(who)) {
            rec.h = row.h;
            riders.add(who);
        }
        out.push(rec);
    }
    return out;
}

/** 存檔 → 記憶體。認不得的紀錄（例如之後版本的馬種）原樣放在 rest，存檔時帶回去 */
export function mountStateOfRecords(records: readonly MountRecord[]): { state: MountState; rest: MountRecord[] } {
    const list: MountRow[] = [];
    const rest: MountRecord[] = [];
    for (const rec of records) {
        const m = /^([^~]+)~([0-3])(.+)$/.exec(rec.id);
        if (!m || !mountDefOf(m[1])) rest.push({ ...rec });
        else if (!(isFamousMount(m[1]) && list.some((r) => r.k === m[1]))) {
            list.push({ id: `h:${m[3]}`, k: m[1], h: rec.h ?? STABLE_HOLDER, s: rec.y * 4 + Number(m[2]) });
        }
    }
    return { state: { list }, rest };
}

/** 這些人（mountPersonId 寫法）手上的馬回馬廄 */
export function stableMountsOf(state: MountState, gone: ReadonlySet<string>): MountState {
    if (!state.list.some((r) => gone.has(mountPersonId(r.h)))) return state;
    return { list: state.list.map((r) => (gone.has(mountPersonId(r.h)) ? { ...r, h: STABLE_HOLDER } : r)) };
}

/** 開局：名馬在歷史主人手上；無主的還沒問世 */
export function openingMountState(): MountState {
    return {
        list: FAMOUS_MOUNTS.filter((d) => d.openingHolder)
            .map((d) => ({ id: `h:open:${d.k}`, k: d.k, h: d.openingHolder!, s: 0 })),
    };
}

/** 這個人現在騎哪匹 */
export function riddenMountOf(state: MountState, generalId: string): MountDef | undefined {
    const who = mountPersonId(generalId);
    const row = state.list.find((r) => mountPersonId(r.h) === who);
    return row ? mountDefOf(row.k) : undefined;
}

export type MountAssignResult =
    | { ok: true; state: MountState }
    | { ok: false; reason: 'unknown_mount' | 'not_owned' | 'not_in_roster' }
    /** 這匹正被別人騎著，先問過玩家再帶 confirmed 重呼叫 */
    | { ok: false; reason: 'needs_confirm'; currentRider: string };

/** 配馬／換馬：舊馬回馬廄。roster 是自家名冊，只能動馬廄或自家人身上的馬。 */
export function assignMount(state: MountState, rowId: string, generalId: string, roster: readonly string[], confirmed = false): MountAssignResult {
    const mine = new Set(roster.map(mountPersonId));
    const who = mountPersonId(generalId);
    const row = state.list.find((r) => r.id === rowId);
    if (!row) return { ok: false, reason: 'unknown_mount' };
    if (!mine.has(who)) return { ok: false, reason: 'not_in_roster' };
    const holder = mountPersonId(row.h);
    if (holder !== STABLE_HOLDER && !mine.has(holder)) return { ok: false, reason: 'not_owned' };
    if (holder !== STABLE_HOLDER && holder !== who && !confirmed) return { ok: false, reason: 'needs_confirm', currentRider: row.h };
    return {
        ok: true,
        state: {
            list: state.list.map((r) => {
                if (r.id === rowId) return { ...r, h: generalId };
                return mountPersonId(r.h) === who ? { ...r, h: STABLE_HOLDER } : r;
            }),
        },
    };
}

/** 換下：回馬廄；本來就沒馬則原樣回傳 */
export function unassignMount(state: MountState, generalId: string): MountState {
    const who = mountPersonId(generalId);
    return { list: state.list.map((r) => (mountPersonId(r.h) === who ? { ...r, h: STABLE_HOLDER } : r)) };
}

/** 固定亂數：同樣的存檔種子與來源鍵，結果一樣（讀檔重試不會變） */
function roll(seed: number, key: string): number {
    let h = 2166136261 ^ (seed | 0);
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface MountChance {
    source: MountSource;
    /** 這次機會的唯一鍵（城 id、武將加將階、季序…） */
    key: string;
    seed: number;
    season: number;
    /** 哪些馬進池；預設只收有道具圖的 */
    eligible?: (def: MountDef) => boolean;
}

export interface MountOffer {
    row: MountRow;
    /** 只有商隊有：要付的黃金（暫定；扣款由呼叫端處理） */
    price?: number;
}

/**
 * 這次機會有沒有馬。只回「提供哪一匹」，收不收由呼叫端決定（acceptMount）。
 * 同一鍵收過、或本季免費名額用完回 null；商隊是買的，不占名額。
 */
export function rollMountOffer(state: MountState, c: Readonly<MountChance>): MountOffer | null {
    const rowId = `h:${c.source}:${c.key}`;
    const key = saveKeyOf(rowId);
    if (state.list.some((r) => saveKeyOf(r.id) === key)) return null;
    const free = c.source !== 'caravan';
    if (free) {
        const got = state.list.filter((r) => r.s === c.season && /^h:(city|merit|encounter):/.test(r.id)).length;
        if (got >= MOUNT_RULES.freeMountsPerSeason) return null;
    }
    const rule = MOUNT_RULES.sources[c.source];
    const eligible = c.eligible ?? ((d: MountDef): boolean => !!d.artKey);
    const commons = COMMON_MOUNTS.map((def, i) => ({ def, weight: MOUNT_RULES.commonWeights[i] ?? 0 })).filter((x) => eligible(x.def));
    const left = FAMOUS_MOUNTS.filter((d) => eligible(d) && !state.list.some((r) => r.k === d.k));
    const lastFamous = state.list.reduce((last, r) => (isFamousMount(r.k) ? Math.max(last, r.s) : last), 0);
    const pity = c.source === 'city' && MOUNT_RULES.famousPitySeasons > 0 && left.length > 0
        && c.season - lastFamous >= MOUNT_RULES.famousPitySeasons;
    if (!pity && roll(c.seed, `${rowId}:chance`) >= rule.chance) return null;
    const famous = pity || roll(c.seed, `${rowId}:famous`) < rule.famousShare;
    let def: MountDef;
    if (famous && left.length > 0) {
        def = left[Math.floor(roll(c.seed, `${rowId}:pick`) * left.length)];
    } else {
        if (commons.length === 0) return null;
        if (famous) {
            // 名馬抽完（或都沒圖）：給池裡最高級的凡馬
            def = commons[commons.length - 1].def;
        } else {
            let at = roll(c.seed, `${rowId}:pick`) * commons.reduce((sum, x) => sum + x.weight, 0);
            def = (commons.find((x) => (at -= x.weight) < 0) ?? commons[0]).def;
        }
    }
    const offer: MountOffer = { row: { id: rowId, k: def.k, h: STABLE_HOLDER, s: c.season } };
    if (c.source === 'caravan') offer.price = def.caravanPrice ?? MOUNT_RULES.sources.caravan.famousPrice;
    return offer;
}

/** 收下：進馬廄。重複的鍵或已問世的名馬原樣回傳 */
export function acceptMount(state: MountState, offer: Readonly<MountOffer>): MountState {
    const { row } = offer;
    if (state.list.some((r) => r.id === row.id || (r.k === row.k && isFamousMount(r.k)))) return state;
    return { list: [...state.list, { ...row }] };
}

export interface GearMountConversion {
    state: MountState;
    /** 拿掉舊坐騎裝備後的物件庫 */
    records: InventoryRecord[];
    /** 轉換不能復原：落地前先把這份原資料存起來 */
    backup: { records: InventoryRecord[]; mounts: MountRow[] };
}

/**
 * 舊 MOUNT 裝備轉成馬。裝在誰身上就歸誰騎（那人已有馬則進馬廄）；名馬已問世的改給三級凡馬。
 * 本輪沒有呼叫端落地，只供之後存檔欄位接上時使用。
 */
export function convertGearMounts(records: readonly InventoryRecord[], state: MountState, season: number): GearMountConversion {
    const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
    const isMountGear = (r: InventoryRecord): boolean => !!r.Gear_ID && r.Gear_ID.indexOf('GEAR_MOUNT_') === 0;
    const old = records.filter(isMountGear);
    const list = state.list.map((r) => ({ ...r }));
    for (const rec of old) {
        const count = Math.max(1, Math.floor(rec.Quantity) || 1);
        for (let n = 0; n < count; n++) {
            const id = `h:gear:${rec.Inventory_ID}:${n}`;
            if (list.some((r) => r.id === id)) continue;
            let k = GEAR_TO_MOUNT[rec.Gear_ID!] ?? GEAR_TO_MOUNT.unknown;
            if (isFamousMount(k) && list.some((r) => r.k === k)) k = GEAR_TO_MOUNT.duplicateFamous;
            const rider = n === 0 ? rec.equippedBy : null;
            const free = !!rider && !list.some((r) => mountPersonId(r.h) === mountPersonId(rider));
            list.push({ id, k, h: free ? rider! : STABLE_HOLDER, s: season });
        }
    }
    return {
        state: { list },
        records: records.filter((r) => !isMountGear(r)).slice(),
        backup: { records: copy(old), mounts: copy(state.list.slice()) },
    };
}

let memory: MountState | null = null;

/** 本局記憶體裡的馬廄（重開就回開局）；開關關著回 null */
export function currentMountState(on: boolean = mountOn()): MountState | null {
    if (!on) return null;
    return memory ?? (memory = openingMountState());
}

/** 換掉記憶體裡的馬廄；傳 null 回到開局 */
export function setMountState(state: MountState | null): void {
    memory = state;
}

/** 戰場查詢：這位武將（templateId 優先）騎哪匹；開關關著一律 undefined */
export function shownMountOf(general: { id: string; templateId?: string | null }, on: boolean = mountOn()): MountDef | undefined {
    const state = currentMountState(on);
    if (!state) return undefined;
    return riddenMountOf(state, general.templateId || general.id);
}

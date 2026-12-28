/**
 * SaveExtraFields — v66 底座：選填存檔欄位（不升 SAVE_VERSION，不接玩法）。
 *
 * 規則：
 * - 沒有資料的鍵一律不寫；舊檔缺欄位讀回空，不清任何既有進度。
 * - 讀入時壞掉的那一項（一格、一碼、一個字串中的一段）只丟該項，其餘保留；寫出前再正規化一次。
 * - 只存「真的有派武將」的任命；空缺與當地官吏不存（讀回時由規則補）。同一武將只能任一職（全世界唯一）。
 * - 坐騎 h：騎乘或持有的武將 id（沒配給人就不寫）；同一匹只一筆、同一武將只騎一匹（重複保留第一筆）。
 * - 放走俘虜名聲已領：武將 id 清單（去重、上限 200）。
 * - 城市資料合成一筆：{ 城id: { o, g, p, s } }，城 id 只寫一次。整座城都沒資料就不寫該城。
 * - 重開天下：本檔只清 cityExtra，放走俘虜名聲已領跟名聲同進退；坐騎、活教官由 GameSession.startNewGame 清掉，不帶進新局。
 *
 * 磁碟格式（cityExtra 的每城記錄，鍵全部可省）：
 * - o：官職短碼 → 武將 id。短碼 = 官職在 OFFICER_POST_ORDER 的位置，轉 36 進位一碼（0～f）。
 * - g：十項成長，固定順序 CITY_GROWTH_ITEMS，每項兩碼 36 進位，單位十分之一點（0～300）。全 0 不寫。
 * - p：[金, 糧]（換季比較用，只給玩家自己的城）。
 * - s：同季打探次數（1～99）。
 *
 * 純邏輯，不依賴 cc，不讀寫磁碟。
 */

/** 城市十項成長的順序（與 CityContract.CityItemId 的 10 項一一對應） */
export const CITY_GROWTH_ITEMS = ['security', 'commerce', 'construction', 'education', 'population', 'soil', 'tool', 'fishing', 'catering', 'herding'] as const;

/** 官職的固定順序（與 city-officials.provisional.json 的 posts 同序；測試會比對）；位置即短碼 */
export const OFFICER_POST_ORDER = ['taishou', 'junchen', 'gongcao', 'hucao', 'cangcao', 'jincao', 'tieguan', 'shuiguan', 'tiancao', 'shiyuan', 'wenxueyuan', 'dushu', 'bingcao', 'zeicao', 'duyou', 'weicao'] as const;

export const SAVE_EXTRA_LIMITS = {
    /** 城 id：與 CityDevelopment 的 CITY_ID_RE 相同 */
    cityIdPattern: /^[a-z][a-z0-9_]{0,31}$/,
    /** 武將、坐騎 id 的長度上限（字元） */
    idMaxLen: 40,
    /** 城數上限（現有最多 61 城，留到 64） */
    cityMax: 64,
    /** 官職筆數上限（全世界合計，超過截斷） */
    appointmentMax: 200,
    /** 成長的上限（點）：CITY_ITEM_GROWTH_CAP，成長以起始值為基準只升不降 */
    growthCapPoints: 30,
    /** 成長一項的存值上限（十分之一點）：30 點 × 10 */
    growthMax: 300,
    /** 打探次數每城上限（同季） */
    scoutMax: 99,
    /** 放走俘虜名聲已領：武將 id 筆數上限 */
    fameClaimedMax: 200,
    /** 金、糧的上限 */
    stockMax: 1_000_000_000_000,
    /** 活教官名單上限 */
    instructorMax: 64,
    /** 坐騎上限 */
    mountMax: 40,
    /** 坐騎取得年的上限 */
    yearMax: 9999,
} as const;

/** 天下類欄位：重開天下時清掉 */
export const CITY_SAVE_EXTRA_KEYS = ['cityExtra'] as const;

/** 全部頂層鍵名（送伺服器前一律不送；伺服器白名單不含） */
export const SAVE_EXTRA_KEYS = ['cityExtra', 'livingInstructors', 'mounts', 'prisonerFameClaimed'] as const;

/** 記憶體中的一城（官職用 id；成長為十分之一點陣列；玩法側讀寫用） */
export interface CityRecord {
    /** 官職 id → 武將 id（只含真的任命） */
    appointments?: Record<string, string>;
    /** 十項成長（十分之一點，順序 CITY_GROWTH_ITEMS） */
    growth?: number[];
    /** 玩家自己的城：[金, 糧]（換季比較） */
    stock?: [number, number];
    /** 打探過（有這個鍵就算打探過，跨季記住）；數值是本季次數，換季歸 0 但保留 */
    scouts?: number;
}
export type CityExtra = Record<string, CityRecord>;

/** 磁碟上的一城（對應存檔 JSON） */
export interface CityRecordDisk {
    o?: Record<string, string>;
    g?: string;
    p?: [number, number];
    s?: number;
}
export type CityExtraDisk = Record<string, CityRecordDisk>;

/** 坐騎：id＋取得年；h 為騎乘或持有的武將 id（選填） */
export interface MountRecord { id: string; y: number; h?: string }

/** 記憶體中的全部選填欄位 */
export interface SaveExtraFields {
    cityExtra?: CityExtra;
    livingInstructors?: string[];
    mounts?: MountRecord[];
    prisonerFameClaimed?: string[];
}

/** 磁碟上的全部選填欄位（寫檔用） */
export interface SaveExtraDisk {
    cityExtra?: CityExtraDisk;
    livingInstructors?: string[];
    mounts?: MountRecord[];
    prisonerFameClaimed?: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const isId = (v: unknown): v is string => typeof v === 'string' && v.length >= 1 && v.length <= SAVE_EXTRA_LIMITS.idMaxLen;
const isCityId = (v: string): boolean => SAVE_EXTRA_LIMITS.cityIdPattern.test(v);
const CODE_RE = /^[0-9a-z]$/;
const PAIR_RE = /^[0-9a-z]{2}$/;

/** 官職短碼（位置轉 36 進位一碼） */
export function postCodeOf(postId: string): string {
    return OFFICER_POST_ORDER.indexOf(postId as (typeof OFFICER_POST_ORDER)[number]).toString(36);
}

/** 短碼 → 官職 id；不合法回 undefined */
export function postIdOfCode(code: string): string | undefined {
    if (!CODE_RE.test(code)) return undefined;
    return OFFICER_POST_ORDER[parseInt(code, 36)];
}

/** 成長：十分之一點夾到 0～300 並取整 */
function clampTenths(n: number): number {
    return Math.min(SAVE_EXTRA_LIMITS.growthMax, Math.max(0, Math.round(n)));
}

/**
 * 成長字串解碼：20 字、每項兩碼 36 進位。壞的那一項（不是兩碼、超過 300）只丟該項為 0，其餘保留。
 * 全部為 0 回 undefined（不存）。不是字串回 undefined。
 */
export function decodeGrowth(raw: unknown): number[] | undefined {
    if (typeof raw !== 'string') return undefined;
    const out: number[] = [];
    for (let i = 0; i < CITY_GROWTH_ITEMS.length; i++) {
        const pair = raw.slice(i * 2, i * 2 + 2);
        let t = 0;
        if (PAIR_RE.test(pair)) {
            const n = parseInt(pair, 36);
            if (n <= SAVE_EXTRA_LIMITS.growthMax) t = n;
        }
        out.push(t);
    }
    return out.some((n) => n > 0) ? out : undefined;
}

/** 成長字串編碼：固定 10 項、每項兩碼；全 0 回 undefined（不寫） */
export function encodeGrowth(tenths: readonly number[]): string | undefined {
    const cells = CITY_GROWTH_ITEMS.map((_, i) => clampTenths(tenths[i] ?? 0));
    if (cells.every((n) => n === 0)) return undefined;
    return cells.map((n) => n.toString(36).padStart(2, '0')).join('');
}

/**
 * 成長：目前數值＋小數 carry 換成存值（十分之一點，相對起始值 base），夾在 0～300。
 */
export function growthTenthsOf(value: number, carry: number, base: number): number {
    return clampTenths((value + carry - base) * 10);
}

/** 成長：存值還原成「目前數值（整數）＋小數 carry（0.1 的倍數）」。base 是該項起始值 */
export function growthValueOf(tenths: number, base: number): { value: number; carry: number } {
    const t = clampTenths(tenths);
    return { value: base + Math.floor(t / 10), carry: (t % 10) / 10 };
}

/**
 * 讀城記錄（磁碟格式 → 記憶體）。城 id 不合、值型別不對、超過上限的那一項丟掉；沒有任何資料的城不回傳。
 */
export function cityExtraOf(raw: unknown): CityExtra | undefined {
    if (!isObj(raw)) return undefined;
    const out: CityExtra = {};
    const seen = new Set<string>();
    let entries = 0;
    // 上限只數「有資料」的城：空城先濾掉再截斷，免得空城佔掉名額把有資料的城擠出去
    const cities = Object.keys(raw).filter(isCityId).sort();
    for (const city of cities) {
        if (Object.keys(out).length >= SAVE_EXTRA_LIMITS.cityMax) break;
        const row = raw[city];
        if (!isObj(row)) continue;
        const rec: CityRecord = {};
        if (isObj(row.o)) {
            const apps: Record<string, string> = {};
            for (const code of Object.keys(row.o).sort()) {
                const post = postIdOfCode(code);
                const who = (row.o as Record<string, unknown>)[code];
                if (post === undefined || !isId(who) || seen.has(who) || entries >= SAVE_EXTRA_LIMITS.appointmentMax) continue;
                apps[post] = who;
                seen.add(who);
                entries++;
            }
            if (Object.keys(apps).length > 0) rec.appointments = apps;
        }
        const growth = decodeGrowth(row.g);
        if (growth) rec.growth = growth;
        if (Array.isArray(row.p) && row.p.length === 2 && isInt(row.p[0], 0, SAVE_EXTRA_LIMITS.stockMax) && isInt(row.p[1], 0, SAVE_EXTRA_LIMITS.stockMax)) {
            rec.stock = [row.p[0], row.p[1]];
        }
        if (isInt(row.s, 0, SAVE_EXTRA_LIMITS.scoutMax)) rec.scouts = row.s;
        if (Object.keys(rec).length > 0) out[city] = rec;
    }
    return Object.keys(out).length > 0 ? out : undefined;
}

/** 寫城記錄（記憶體 → 磁碟格式）。只寫有資料的鍵；城 id 只出現一次；上限與讀取相同 */
export function cityExtraWrite(extra: CityExtra): CityExtraDisk | undefined {
    const out: CityExtraDisk = {};
    const seen = new Set<string>();
    let entries = 0;
    // 上限只數「有寫出」的城（預設城不寫，不佔名額）
    const cities = Object.keys(extra).filter(isCityId).sort();
    for (const city of cities) {
        if (Object.keys(out).length >= SAVE_EXTRA_LIMITS.cityMax) break;
        const rec = extra[city];
        const d: CityRecordDisk = {};
        if (rec.appointments) {
            const o: Record<string, string> = {};
            for (const post of OFFICER_POST_ORDER) {
                const who = rec.appointments[post];
                if (!isId(who) || seen.has(who) || entries >= SAVE_EXTRA_LIMITS.appointmentMax) continue;
                o[postCodeOf(post)] = who;
                seen.add(who);
                entries++;
            }
            if (Object.keys(o).length > 0) d.o = o;
        }
        if (rec.growth) {
            const g = encodeGrowth(rec.growth);
            if (g !== undefined) d.g = g;
        }
        if (rec.stock && isInt(rec.stock[0], 0, SAVE_EXTRA_LIMITS.stockMax) && isInt(rec.stock[1], 0, SAVE_EXTRA_LIMITS.stockMax)) {
            d.p = [rec.stock[0], rec.stock[1]];
        }
        if (isInt(rec.scouts, 0, SAVE_EXTRA_LIMITS.scoutMax)) d.s = rec.scouts;
        if (Object.keys(d).length > 0) out[city] = d;
    }
    return Object.keys(out).length > 0 ? out : undefined;
}

export function normalizeLivingInstructors(raw: unknown): string[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const out: string[] = [];
    for (const id of raw) {
        if (out.length >= SAVE_EXTRA_LIMITS.instructorMax) break;
        if (isId(id) && !out.includes(id)) out.push(id);
    }
    return out.length > 0 ? out : undefined;
}

/** 坐騎：同一匹 id 只留第一筆；同一武將 h 只留第一次出現（後面的只丟 h，坐騎保留）；上限 40 */
export function normalizeMounts(raw: unknown): MountRecord[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const out: MountRecord[] = [];
    const mountIds = new Set<string>();
    const riders = new Set<string>();
    for (const m of raw) {
        if (out.length >= SAVE_EXTRA_LIMITS.mountMax) break;
        if (!isObj(m) || !isId(m.id) || mountIds.has(m.id) || !isInt(m.y, 0, SAVE_EXTRA_LIMITS.yearMax)) continue;
        mountIds.add(m.id);
        const rec: MountRecord = { id: m.id, y: m.y };
        if (isId(m.h) && !riders.has(m.h)) {
            rec.h = m.h;
            riders.add(m.h);
        }
        out.push(rec);
    }
    return out.length > 0 ? out : undefined;
}

/**
 * 武將是否已死亡的查詢函式（由接線方提供）。回 true 只代表「已死亡」；離開本局但活著的必須回 false。
 */
export type IsGeneralDeadFn = (generalId: string) => boolean;

/**
 * 放走俘虜名聲已領：武將 id 清單，去重、上限 200；舊值 true 不相容（回 undefined）。
 * isDead 可選：提供時先濾掉已死亡的武將 id（只清已死亡，活人一律留），再去重、截斷到 200，
 * 所以活人會補滿到上限。未提供時保守：全部保留（與舊行為相同）。全部被濾掉時回 undefined。
 * GameSession 寫存檔時傳入 isSaveExtraPersonDead。
 */
export function normalizeFameClaimed(raw: unknown, isDead?: IsGeneralDeadFn): string[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const out: string[] = [];
    for (const id of raw) {
        if (out.length >= SAVE_EXTRA_LIMITS.fameClaimedMax) break;
        if (!isId(id) || out.includes(id)) continue;
        if (isDead && isDead(id)) continue;
        out.push(id);
    }
    return out.length > 0 ? out : undefined;
}

/** 讀檔：磁碟格式 → 記憶體。缺欄或型別不對的欄位不出現在結果裡（＝預設值） */
export function saveExtraFieldsOf(raw: object): SaveExtraFields {
    const r = raw as Record<string, unknown>;
    const out: SaveExtraFields = {};
    const ce = cityExtraOf(r.cityExtra);
    const li = normalizeLivingInstructors(r.livingInstructors);
    const mo = normalizeMounts(r.mounts);
    if (ce) out.cityExtra = ce;
    if (li) out.livingInstructors = li;
    if (mo) out.mounts = mo;
    const fc = normalizeFameClaimed(r.prisonerFameClaimed);
    if (fc) out.prisonerFameClaimed = fc;
    return out;
}

/** 寫檔：記憶體 → 磁碟格式。只回傳有資料的鍵（可直接 spread 進存檔物件；全空時回傳 {}） */
export function saveExtraWriteFields(fields: SaveExtraFields): SaveExtraDisk {
    const out: SaveExtraDisk = {};
    const ce = fields.cityExtra ? cityExtraWrite(fields.cityExtra) : undefined;
    const li = normalizeLivingInstructors(fields.livingInstructors);
    const mo = normalizeMounts(fields.mounts);
    if (ce) out.cityExtra = ce;
    if (li) out.livingInstructors = li;
    if (mo) out.mounts = mo;
    const fc = normalizeFameClaimed(fields.prisonerFameClaimed);
    if (fc) out.prisonerFameClaimed = fc;
    return out;
}

/**
 * 重開天下：清城記錄；坐騎、活教官本函式不動，由 startNewGame 清掉。
 * 名聲已領跟玩家名聲同進退：fameAfterReset 是重開後的名聲，歸零就清掉旗標，保留就保留。
 */
export function resetSaveExtraForNewWorld(fields: SaveExtraFields, fameAfterReset: number): SaveExtraFields {
    const out: SaveExtraFields = { ...fields };
    for (const k of CITY_SAVE_EXTRA_KEYS) delete out[k];
    if (!(fameAfterReset > 0)) delete out.prisonerFameClaimed;
    return out;
}

/** 量測用：寫出後 JSON 的字元數（ASCII 為主，等同位元組數）；沒有資料為 0 */
export function saveExtraSize(fields: SaveExtraFields): number {
    const w = saveExtraWriteFields(fields);
    return Object.keys(w).length === 0 ? 0 : JSON.stringify(w).length;
}

/**
 * FrontierRaidEvents — 邊疆部族季末事件產生器（PROG-2-12335，純邏輯，不依賴 cc）。
 *
 * 規格：docs/frontier-raid-events-spec.md。每季 0～1 起部族劫掠（kind='raid'），**只用於演出與季末小報**：
 * 不改城池歸屬、兵力、資源，也不寫進存檔或下一季狀態。
 * - 機率＝pBase × seasonMult[季%4]（秋冬高）；全年期望約 2～3 起。
 * - 部族由鄰近州清單決定；候選城＝鄰近州內有人持有、且不是部族自家城的城；守軍越弱越常被挑中。
 * - 持有者強度 ≥ repelStrength 時部族被擊退（outcome='lose'），否則劫掠得手（'win'）；只影響畫面。
 * - 第一年保底：第 0～3 季若尚未出過部族事件，秋季必出一起。
 * - 不蓋過大事：分級 B、量級很小；本季其他事件已很多時讓位（保底季除外）。
 * - 亂數只用「季＋種子＋專用鹽值」，與攻城／結盟互不干擾；同輸入同結果。
 */
import { SeededRandom } from '../systems/SeededRandom';
import type { GradedEvent, ShowGrade } from './SeasonShowTypes';

export const FRONTIER_RAID_KIND = 'raid';

export interface FrontierTribeDef {
    /** 部族鄰近的州（world-geo 的 province id） */
    readonly provinces: readonly string[];
    /** 部族自家城（不會被劫） */
    readonly homeCities: readonly string[];
}

export interface FrontierRaidParams {
    readonly pBase: number;
    /** 春夏秋冬倍率 */
    readonly seasonMult: readonly number[];
    /** 持有者強度達此值時部族被擊退 */
    readonly repelStrength: number;
    readonly grade: ShowGrade;
    readonly magnitude: number;
    /** 本季其他事件已達此數時讓位（0＝不讓位） */
    readonly yieldWhenEventsAtLeast: number;
    /** 第一年保底（第 0～3 季尚無部族事件時，秋季必出） */
    readonly guaranteeFirstYear: boolean;
    readonly tribes: Readonly<Record<string, FrontierTribeDef>>;
}

export interface FrontierRaidCity {
    readonly id: string;
    readonly province: string;
}

export interface FrontierRaidInput {
    /** 絕對季序（0 起算） */
    readonly season: number;
    readonly seed: number;
    readonly cities: readonly FrontierRaidCity[];
    /** 城 id → 持有勢力 id（本季結算後） */
    readonly cityOwner: Readonly<Record<string, string>>;
    /** 勢力 id → 強度（SeasonEventGenerator 的 strength） */
    readonly strength: Readonly<Record<string, number>>;
    /** 本季已有的其他事件數 */
    readonly otherEventCount: number;
    /** 保底用：之前各季是否已出過部族事件（呼叫端累計；沒給視為沒出過） */
    readonly raidSeenSoFar?: boolean;
    readonly params: FrontierRaidParams;
}

export const DEFAULT_RAID_PARAMS: FrontierRaidParams = {
    pBase: 0.625, seasonMult: [0.5, 0.4, 1.4, 1.7], repelStrength: 14, grade: 'B', magnitude: 0.15,
    yieldWhenEventsAtLeast: 7, guaranteeFirstYear: true, tribes: {},
};

const num = (v: unknown, d: number, lo: number, hi: number): number =>
    (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const GRADES: readonly string[] = ['S', 'A', 'B', 'C', 'D'];

/** 解析參數 JSON；缺欄位或壞值用預設（不丟例外）。 */
export function normalizeRaidParams(raw: unknown): FrontierRaidParams {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const d = DEFAULT_RAID_PARAMS;
    const sm = Array.isArray(r.seasonMult) && r.seasonMult.length === 4
        ? r.seasonMult.map((x, i) => num(x, d.seasonMult[i], 0, 5)) : d.seasonMult.slice();
    const tribes: Record<string, FrontierTribeDef> = {};
    const rt = (r.tribes && typeof r.tribes === 'object' ? r.tribes : {}) as Record<string, unknown>;
    for (const id of Object.keys(rt).sort()) {
        const t = (rt[id] && typeof rt[id] === 'object' ? rt[id] : {}) as Record<string, unknown>;
        const provinces = strList(t.provinces);
        if (provinces.length > 0) tribes[id] = { provinces, homeCities: strList(t.homeCities) };
    }
    return {
        pBase: num(r.pBase, d.pBase, 0, 1),
        seasonMult: sm,
        repelStrength: num(r.repelStrength, d.repelStrength, 0, 1000),
        grade: (typeof r.grade === 'string' && GRADES.indexOf(r.grade) >= 0 ? r.grade : d.grade) as ShowGrade,
        magnitude: num(r.magnitude, d.magnitude, 0, 1),
        yieldWhenEventsAtLeast: Math.floor(num(r.yieldWhenEventsAtLeast, d.yieldWhenEventsAtLeast, 0, 100)),
        guaranteeFirstYear: typeof r.guaranteeFirstYear === 'boolean' ? r.guaranteeFirstYear : d.guaranteeFirstYear,
        tribes,
    };
}

/** 第一年保底季：秋季（q=2） */
const GUARANTEE_QUARTER = 2;

/** 本季的部族事件（0 或 1 起，純函式）。 */
export function generateFrontierRaids(input: FrontierRaidInput): GradedEvent[] {
    const { season, params } = input;
    const q = ((season % 4) + 4) % 4;
    const tribeIds = Object.keys(params.tribes).sort();
    if (tribeIds.length === 0) return [];
    const guarantee = params.guaranteeFirstYear && season >= 0 && season < 4 && q === GUARANTEE_QUARTER && !input.raidSeenSoFar;
    if (!guarantee && params.yieldWhenEventsAtLeast > 0 && input.otherEventCount >= params.yieldWhenEventsAtLeast) return [];
    // 專用鹽值：與 SeasonEventGenerator 的亂數互不干擾
    const rng = new SeededRandom(((season + 1) * 2246822519 + input.seed * 3266489917 + 0x51ed27) >>> 0);
    const p = Math.min(1, params.pBase * (params.seasonMult[q] ?? 1));
    const roll = rng.next();
    if (!guarantee && roll >= p) return [];

    // 候選（部族＋城），權重＝1／持有者強度（守軍弱優先）
    const cands: { tribe: string; cityId: string; owner: string; w: number }[] = [];
    for (const tribe of tribeIds) {
        const def = params.tribes[tribe];
        for (const c of input.cities) {
            if (def.provinces.indexOf(c.province) < 0 || def.homeCities.indexOf(c.id) >= 0) continue;
            const owner = input.cityOwner[c.id];
            if (!owner) continue;
            const s = Math.max(1, input.strength[owner] ?? 1);
            cands.push({ tribe, cityId: c.id, owner, w: 1 / s });
        }
    }
    if (cands.length === 0) return [];
    cands.sort((a, b) => (a.tribe + a.cityId < b.tribe + b.cityId ? -1 : 1));
    const total = cands.reduce((s, x) => s + x.w, 0);
    let pick = rng.next() * total;
    let chosen = cands[cands.length - 1];
    for (const c of cands) {
        pick -= c.w;
        if (pick <= 0) { chosen = c; break; }
    }
    const ownerStrength = input.strength[chosen.owner] ?? 1;
    const repelled = ownerStrength >= params.repelStrength;
    const city = input.cities.find((c) => c.id === chosen.cityId);
    return [{
        event: {
            id: `frontier:${season}:raid`, kind: FRONTIER_RAID_KIND, cityId: chosen.cityId, provinceId: city?.province,
            actorIds: [chosen.tribe, chosen.owner], subjectIds: [chosen.tribe], magnitude: params.magnitude, isPublic: true,
            outcome: repelled ? 'lose' : 'win',
        },
        grade: params.grade, ruleId: 'frontier-raid',
    }];
}

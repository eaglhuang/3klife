/**
 * SeasonShowCredibility — 季末天下演出：情報可信度（PROG-2-12208，docs/season-turn-world-show.md §6.1～6.4）
 *
 * 純邏輯，不依賴 cc。C(e) = 1 − Π(1 − s_i · δ^hops_i)，再套地板；S 級固定 1.0。
 * 距離以介面注入（HopsFinder），可由 hopsFromWorldGeo(geo) 包 WorldGeo.findPath。
 * 耳目取得先用方案 B 推導版（deriveEarsPlanB）：家臣＝玩家所在城、結義＝其勢力根據城、商舖＝商舖城。
 */
import type { WorldGeo } from './WorldGeo';
import type { CredibilityBand, CredibilityResult, Ear, EarKind, EarReach, ShowEventInput, ShowGrade } from './SeasonShowTypes';

export interface CredibilityParams {
    decay: number;
    earStrength: Record<EarKind, number>;
    courierUpgradeBonus: number;
    intelTiers: number[];
    floorPublic: number;
    floorOther: number;
    publicKinds: string[];
    bands: { detailed: number; reliable: number; rumor: number };
}

/** 兩城之間道路最短路的城數距離；同城 0，不通回傳 null */
export type HopsFinder = (fromCityId: string, toCityId: string) => number | null;

const EAR_KINDS: readonly EarKind[] = ['ownCity', 'retainer', 'kin', 'sworn', 'heir', 'student', 'shop', 'ally', 'courier', 'intel'];

/** 從資料檔（整份或 credibility 區塊）解析並驗證參數 */
export function parseCredibilityParams(json: unknown): CredibilityParams {
    const root = json as { credibility?: unknown } | null;
    const c = (root && typeof root === 'object' && 'credibility' in root ? root.credibility : json) as Record<string, unknown> | null;
    if (!c || typeof c !== 'object') throw new Error('season-show-grading: credibility 區塊缺失');
    const decay = c.decay as number;
    if (typeof decay !== 'number' || !(decay > 0 && decay <= 1)) throw new Error('season-show-grading: credibility.decay 需在 (0,1]');
    const es = c.earStrength as Record<string, unknown> | undefined;
    if (!es || typeof es !== 'object') throw new Error('season-show-grading: credibility.earStrength 缺失');
    for (const k of EAR_KINDS) {
        const v = es[k];
        if (typeof v !== 'number' || v < 0 || v > 1) throw new Error(`season-show-grading: credibility.earStrength.${k} 需在 0..1`);
    }
    const bands = c.bands as CredibilityParams['bands'] | undefined;
    if (!bands || !(bands.detailed > bands.reliable && bands.reliable > bands.rumor && bands.rumor > 0)) {
        throw new Error('season-show-grading: credibility.bands 需 detailed > reliable > rumor > 0');
    }
    for (const k of ['courierUpgradeBonus', 'floorPublic', 'floorOther'] as const) {
        if (typeof c[k] !== 'number') throw new Error(`season-show-grading: credibility.${k} 缺失`);
    }
    if (!Array.isArray(c.intelTiers) || !Array.isArray(c.publicKinds)) {
        throw new Error('season-show-grading: credibility.intelTiers／publicKinds 必須是陣列');
    }
    return c as unknown as CredibilityParams;
}

/** 以 WorldGeo.findPath 實作 HopsFinder（路徑城數 − 1） */
export function hopsFromWorldGeo(geo: Pick<WorldGeo, 'findPath'>): HopsFinder {
    return (from, to) => {
        if (from === to) return 0;
        const p = geo.findPath(from, to);
        return p ? p.cityIds.length - 1 : null;
    };
}

export function bandOf(c: number, params: CredibilityParams): CredibilityBand {
    if (c >= params.bands.detailed) return 'detailed';
    if (c >= params.bands.reliable) return 'reliable';
    if (c >= params.bands.rumor) return 'rumor';
    return 'whisper';
}

function clamp01(x: number): number {
    return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** 事件可信度；grade 傳入分級結果（S 級固定 1.0） */
export function computeCredibility(
    event: ShowEventInput,
    grade: ShowGrade,
    ears: readonly Ear[],
    params: CredibilityParams,
    hops: HopsFinder,
): CredibilityResult {
    if (grade === 'S') {
        return { credibility: 1, band: bandOf(1, params), earIds: [], reaches: [] };
    }
    const reaches: EarReach[] = [];
    if (event.cityId) {
        for (const ear of ears) {
            const h = hops(ear.cityId, event.cityId);
            if (h === null || h < 0) continue;
            const s = clamp01(ear.strength ?? params.earStrength[ear.kind]);
            const reach = s * Math.pow(params.decay, h);
            if (reach > 0) reaches.push({ earId: ear.id, hops: h, reach });
        }
    }
    let miss = 1;
    for (const r of reaches) miss *= 1 - r.reach;
    const isPublic = !!event.isPublic || params.publicKinds.includes(event.kind);
    const floor = isPublic ? params.floorPublic : params.floorOther;
    const credibility = clamp01(Math.max(1 - miss, floor));
    reaches.sort((a, b) => b.reach - a.reach || (a.earId < b.earId ? -1 : 1));
    return {
        credibility,
        band: bandOf(credibility, params),
        earIds: reaches.map((r) => r.earId),
        reaches,
    };
}

export interface EarDeriveInput {
    /** 玩家目前所在城（家臣耳目掛這裡） */
    playerCityId?: string;
    ownedCityIds: string[];
    hasRetainers?: boolean;
    /** 結義兄弟所屬勢力 id（耳目掛在該勢力根據城） */
    swornNationIds?: string[];
    studentCityIds?: string[];
    shopCityIds?: string[];
    allyNationIds?: string[];
    /** 驛站（馬市）所在城；upgraded 為玩家修過驛站 */
    courierCities?: { cityId: string; upgraded?: boolean }[];
    /** 買來的情報：針對指定勢力，tier 0～2 對應 intelTiers */
    intelPurchases?: { nationId: string; tier: number }[];
    /** 勢力根據城（WorldGeo.seatCityOf） */
    seatCityOf: (nationId: string) => string | null;
}

/** 方案 B 推導版耳目（§6.4）；城市查不到的耳目略過，id 重複者只留第一個 */
export function deriveEarsPlanB(input: EarDeriveInput, params: CredibilityParams): Ear[] {
    const out: Ear[] = [];
    const seen = new Set<string>();
    const add = (ear: Ear) => {
        if (seen.has(ear.id)) return;
        seen.add(ear.id);
        out.push(ear);
    };
    for (const c of input.ownedCityIds) add({ id: `own:${c}`, kind: 'ownCity', cityId: c });
    if (input.hasRetainers && input.playerCityId) add({ id: 'retainer:player', kind: 'retainer', cityId: input.playerCityId });
    for (const n of input.swornNationIds ?? []) {
        const c = input.seatCityOf(n);
        if (c) add({ id: `sworn:${n}`, kind: 'sworn', cityId: c });
    }
    for (const c of input.studentCityIds ?? []) add({ id: `student:${c}`, kind: 'student', cityId: c });
    for (const c of input.shopCityIds ?? []) add({ id: `shop:${c}`, kind: 'shop', cityId: c });
    for (const n of input.allyNationIds ?? []) {
        const c = input.seatCityOf(n);
        if (c) add({ id: `ally:${n}`, kind: 'ally', cityId: c });
    }
    for (const cc of input.courierCities ?? []) {
        const s = clamp01(params.earStrength.courier + (cc.upgraded ? params.courierUpgradeBonus : 0));
        add({ id: `courier:${cc.cityId}`, kind: 'courier', cityId: cc.cityId, strength: s });
    }
    for (const ip of input.intelPurchases ?? []) {
        const c = input.seatCityOf(ip.nationId);
        const tier = Math.max(0, Math.min(params.intelTiers.length - 1, Math.floor(ip.tier)));
        if (c) add({ id: `intel:${ip.nationId}`, kind: 'intel', cityId: c, strength: params.intelTiers[tier] });
    }
    return out;
}

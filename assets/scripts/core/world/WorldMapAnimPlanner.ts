// @spec-source → 天下大地圖規劃書 §4.2（A1 軍隊推進、A2 交戰、A3 攻克插旗）；共用契約 phase1-contract.md
/**
 * WorldMapAnimPlanner — 世界事件 → 地圖動畫工作清單（純邏輯，不依賴 cc）。
 *
 * - 只產出「要播什麼、從哪到哪、幾人、播多久」，實際的 tween 與物件池交給 ui/world 的圖層去播。
 * - 事件 fx → 允許的動畫種類、人數分級、秒數全部來自 world-map-anim.json（parseWorldMapAnimTuning 驗證）。
 * - 地理查詢只依賴 WorldMapGeoLookup 結構型別（WorldGeo 合併後自然相容），不 import WorldGeo.ts。
 * - 缺城市 id 時退回州首府（capitalOf → seatCityOf）；都查不到就略過該動畫，不丟錯。
 * - 同一事件最多產出 maxJobsPerEvent 個 job（預設 3）。
 *
 * Unity 對照：像把戰報事件交給 Timeline 編排器，編排器只決定要播哪幾段，不碰畫面物件。
 */
import type { HallMapEvent } from '../systems/HallMapFocusPlanner';

export type AnimKind = 'army' | 'duel' | 'flag';

export interface MapPt {
    x: number;
    y: number;
}

/** 動畫工作的輸入事件；由 HallMapEvent 擴充的選填欄位構成。 */
export type WorldMapEventInput = HallMapEvent;

/** 規劃器需要的地理查詢（WorldGeo 的子集，結構相容）。 */
export interface WorldMapGeoLookup {
    cityPoint(cityId: string): MapPt | null;
    findPath(fromCityId: string, toCityId: string): { cityIds: string[]; points: MapPt[] } | null;
    capitalOf(provinceId: string): string | null;
    seatCityOf(nationId: string): string | null;
}

export interface AnimJob {
    id: string;
    kind: AnimKind;
    durationSec: number;
    path: MapPt[];
    colorHex: string;
    count?: number;
    rulerA?: string;
    rulerB?: string;
    cityId?: string;
    fromColorHex?: string;
}

export interface WorldMapAnimTuning {
    durationSec: Record<AnimKind, number>;
    /** 事件 fx → 允許的動畫種類（只認 army／duel；flag 由 capturedCityId 決定）。 */
    fxAnims: Record<string, AnimKind[]>;
    /** 兵力分級：attackPower 達到 minPower 即取該 count；由低到高排序。 */
    armyTiers: { minPower: number; count: number }[];
    maxArmyCount: number;
    maxJobsPerEvent: number;
    defaultColorHex: string;
    budget: { eventConcurrent: number; duelConcurrent: number; armyConcurrent: number };
}

const KINDS: AnimKind[] = ['army', 'duel', 'flag'];
const HARD_MAX_ARMY = 8;
const HARD_MAX_JOBS = 3;

function isObj(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function posInt(v: unknown, name: string, max: number): number {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > max) {
        throw new Error(`world-map-anim: ${name} 必須是 1..${max} 的整數`);
    }
    return v;
}

/** 驗證並整理 world-map-anim.json；資料壞掉就丟明確錯誤（與 WorldGeo 同規則）。 */
export function parseWorldMapAnimTuning(json: unknown): WorldMapAnimTuning {
    if (!isObj(json)) throw new Error('world-map-anim: 根節點必須是物件');
    const dur = json.durationSec;
    if (!isObj(dur)) throw new Error('world-map-anim: durationSec 缺失');
    const durationSec = {} as Record<AnimKind, number>;
    for (const k of KINDS) {
        const v = dur[k];
        if (typeof v !== 'number' || !(v > 0)) throw new Error(`world-map-anim: durationSec.${k} 必須為正數`);
        durationSec[k] = v;
    }
    const fxRaw = isObj(json.fxAnims) ? json.fxAnims : {};
    const fxAnims: Record<string, AnimKind[]> = {};
    for (const [fx, list] of Object.entries(fxRaw)) {
        if (!Array.isArray(list)) throw new Error(`world-map-anim: fxAnims.${fx} 必須是陣列`);
        fxAnims[fx] = list.filter((k): k is AnimKind => k === 'army' || k === 'duel');
    }
    if (!Array.isArray(json.armyTiers) || json.armyTiers.length === 0) {
        throw new Error('world-map-anim: armyTiers 必須是非空陣列');
    }
    const armyTiers = json.armyTiers.map((t, i) => {
        if (!isObj(t) || typeof t.minPower !== 'number' || t.minPower < 0) {
            throw new Error(`world-map-anim: armyTiers[${i}].minPower 無效`);
        }
        return { minPower: t.minPower, count: posInt(t.count, `armyTiers[${i}].count`, HARD_MAX_ARMY) };
    }).sort((a, b) => a.minPower - b.minPower);
    const budgetRaw = isObj(json.budget) ? json.budget : {};
    const budget = {
        eventConcurrent: posInt(budgetRaw.eventConcurrent, 'budget.eventConcurrent', 10),
        duelConcurrent: posInt(budgetRaw.duelConcurrent, 'budget.duelConcurrent', 10),
        armyConcurrent: posInt(budgetRaw.armyConcurrent, 'budget.armyConcurrent', 10),
    };
    return {
        durationSec,
        fxAnims,
        armyTiers,
        maxArmyCount: posInt(json.maxArmyCount, 'maxArmyCount', HARD_MAX_ARMY),
        maxJobsPerEvent: posInt(json.maxJobsPerEvent, 'maxJobsPerEvent', HARD_MAX_JOBS),
        defaultColorHex: typeof json.defaultColorHex === 'string' ? json.defaultColorHex : '#B0463A',
        budget,
    };
}

function armyCountFor(power: number | undefined, tuning: WorldMapAnimTuning): number {
    const tiers = tuning.armyTiers;
    let count = tiers[0].count;
    if (power !== undefined) {
        for (const t of tiers) {
            if (power >= t.minPower) count = t.count;
        }
    }
    return Math.min(count, tuning.maxArmyCount, HARD_MAX_ARMY);
}

/** 缺城市時退回州首府：capitalOf 優先，其次 seatCityOf。 */
function resolveCity(explicit: string | undefined, provinceId: string | undefined, geo: WorldMapGeoLookup): string | null {
    if (explicit) return explicit;
    if (!provinceId) return null;
    return geo.capitalOf(provinceId) ?? geo.seatCityOf(provinceId) ?? null;
}

/**
 * 把一則世界事件展開成動畫工作。
 * 規則：
 * - fx 在 fxAnims 內允許 army；from／to 城（或其州首府）都查得到且 findPath 有路才出 army。
 * - army 出現且 rulers 有值、抵達城座標查得到 → 再出 duel（抵達後播，順序在 army 之後）。
 * - capturedCityId 有值且城座標查得到 → flag（攻克插旗，換色）。
 * - 同一事件最多 maxJobsPerEvent 個。沒有任何可播內容就回空陣列。
 */
export function planAnimJobs(ev: WorldMapEventInput, geo: WorldMapGeoLookup, tuning: WorldMapAnimTuning): AnimJob[] {
    const jobs: AnimJob[] = [];
    const baseId = `${ev.provinceId}|${ev.fx ?? 'none'}`;
    const attackColor = ev.fxColor ?? tuning.defaultColorHex;
    const allowed = ev.fx ? (tuning.fxAnims[ev.fx] ?? []) : [];

    let armyArrived: MapPt | null = null;
    if (allowed.includes('army')) {
        const fromCity = resolveCity(ev.fromCityId, ev.fromProvinceId, geo);
        const toCity = resolveCity(ev.toCityId, ev.toProvinceId, geo);
        const route = fromCity && toCity ? geo.findPath(fromCity, toCity) : null;
        if (route && route.points.length > 0) {
            jobs.push({
                id: `${baseId}|army`,
                kind: 'army',
                durationSec: tuning.durationSec.army,
                path: route.points,
                colorHex: attackColor,
                count: armyCountFor(ev.attackPower, tuning),
            });
            armyArrived = route.points[route.points.length - 1];
        }
    }

    if (armyArrived && allowed.includes('duel') && ev.rulers) {
        jobs.push({
            id: `${baseId}|duel`,
            kind: 'duel',
            durationSec: tuning.durationSec.duel,
            path: [armyArrived],
            colorHex: attackColor,
            rulerA: ev.rulers[0],
            rulerB: ev.rulers[1],
        });
    }

    if (ev.capturedCityId) {
        const at = geo.cityPoint(ev.capturedCityId);
        if (at) {
            jobs.push({
                id: `${baseId}|flag`,
                kind: 'flag',
                durationSec: tuning.durationSec.flag,
                path: [at],
                colorHex: ev.newOwnerColor ?? attackColor,
                cityId: ev.capturedCityId,
                ...(ev.oldOwnerColor ? { fromColorHex: ev.oldOwnerColor } : {}),
            });
        }
    }

    return jobs.slice(0, Math.min(tuning.maxJobsPerEvent, HARD_MAX_JOBS));
}

/**
 * StreetPasserbyBackfill — 市井大街路人補位人數（純函式，不依賴 cc）
 *
 *  - 目標街道人數依城市與白天／夜晚取自 street-passerby-backfill.provisional.json；
 *  - 計入的武將數 = 街上走動中的武將，上限 generalCountCap（預設 3）；
 *  - 補位 = clamp(目標 − 計入武將數 − 目前可見路人數, 0, maxFill)：武將多、人已夠或超過目標時補 0；
 *  - 只回傳「要補幾位」，不建節點；節點由 CivilianStreetLayer.addWalkers 負責；
 *  - 補位路人是純外觀，不計入經濟、不佔名冊，也不進 NpcBackfill（掛單補位）。
 */
import { computeNpcBackfillCount } from '../../core/economy/NpcBackfill';
import type { NpcBackfillConfig } from '../../core/economy/NpcBackfill';

export const STREET_PASSERBY_BACKFILL_SCHEMA = 'street-passerby-backfill.v1' as const;

/** 單城的目標街道人數（白天／夜晚） */
export interface StreetCrowdTarget {
    readonly day: number;
    readonly night: number;
}

/** 街道路人補位設定（對應 street-passerby-backfill.provisional.json） */
export interface StreetPasserbyBackfillConfig {
    readonly schema: typeof STREET_PASSERBY_BACKFILL_SCHEMA;
    readonly provisional: boolean;
    readonly defaultCityId: string;
    readonly targetByCity: Readonly<Record<string, StreetCrowdTarget>>;
    readonly daySlots: readonly number[];
    readonly nightSlots: readonly number[];
    /** 選填：各城 7 個時段（1～7）各自的目標街道人數；有填就優先於 day／night */
    readonly slotTargets?: Readonly<Record<string, readonly number[]>>;
    /** 計入補位判斷的武將數上限 */
    readonly generalCountCap: number;
    /** 單次補位路人上限 */
    readonly maxFill: number;
}

/** 驗證設定；缺欄位或型別錯誤直接丟錯，不靜默補值。 */
export function parseStreetPasserbyBackfillConfig(raw: unknown): StreetPasserbyBackfillConfig {
    const r = raw as Record<string, unknown> | null;
    if (!r || typeof r !== 'object') throw new Error('street-passerby-backfill: 設定必須為物件');
    if (r.schema !== STREET_PASSERBY_BACKFILL_SCHEMA) throw new Error('street-passerby-backfill: schema 不符');
    const int = (v: unknown, path: string): number => {
        if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
            throw new Error(`street-passerby-backfill: ${path} 必須為非負整數`);
        }
        return v;
    };
    const slotList = (v: unknown, path: string): number[] => {
        if (!Array.isArray(v)) throw new Error(`street-passerby-backfill: ${path} 必須為陣列`);
        return v.map((s, i) => {
            const n = int(s, `${path}[${i}]`);
            if (n < 1 || n > 7) throw new Error(`street-passerby-backfill: ${path}[${i}] 必須為 1～7`);
            return n;
        });
    };
    if (typeof r.defaultCityId !== 'string' || r.defaultCityId === '') {
        throw new Error('street-passerby-backfill: defaultCityId 必須為非空字串');
    }
    const rawTargets = r.targetByCity as Record<string, Record<string, unknown>> | null;
    if (!rawTargets || typeof rawTargets !== 'object') throw new Error('street-passerby-backfill: targetByCity 必須為物件');
    const targetByCity: Record<string, StreetCrowdTarget> = {};
    for (const cityId of Object.keys(rawTargets)) {
        const t = rawTargets[cityId] ?? {};
        targetByCity[cityId] = {
            day: int(t.day, `targetByCity.${cityId}.day`),
            night: int(t.night, `targetByCity.${cityId}.night`),
        };
    }
    if (!targetByCity[r.defaultCityId]) throw new Error('street-passerby-backfill: defaultCityId 不在 targetByCity 內');
    const rawSlotTargets = r.slotTargets as Record<string, unknown[]> | undefined;
    let slotTargets: Record<string, number[]> | undefined;
    if (rawSlotTargets !== undefined) {
        if (!rawSlotTargets || typeof rawSlotTargets !== 'object') throw new Error('street-passerby-backfill: slotTargets 必須為物件');
        slotTargets = {};
        for (const cityId of Object.keys(rawSlotTargets)) {
            const arr = rawSlotTargets[cityId];
            if (!Array.isArray(arr) || arr.length !== 7) throw new Error(`street-passerby-backfill: slotTargets.${cityId} 必須為 7 個整數`);
            slotTargets[cityId] = arr.map((v, i) => int(v, `slotTargets.${cityId}[${i}]`));
        }
    }
    return {
        schema: STREET_PASSERBY_BACKFILL_SCHEMA,
        provisional: r.provisional === true,
        defaultCityId: r.defaultCityId,
        targetByCity,
        daySlots: slotList(r.daySlots, 'daySlots'),
        nightSlots: slotList(r.nightSlots, 'nightSlots'),
        generalCountCap: int(r.generalCountCap, 'generalCountCap'),
        maxFill: int(r.maxFill, 'maxFill'),
        ...(slotTargets ? { slotTargets } : {}),
    };
}

/**
 * 某城某時段的目標街道人數。
 * 不在 daySlots／nightSlots 內的時段視為夜晚（保守，人數較少）；未知城市回 defaultCityId 的目標。
 */
export function streetCrowdTarget(config: StreetPasserbyBackfillConfig, cityId: string, slot: number): number {
    const bySlot = config.slotTargets?.[cityId] ?? config.slotTargets?.[config.defaultCityId];
    if (bySlot && Number.isInteger(slot) && slot >= 1 && slot <= 7) return bySlot[slot - 1];
    const target = config.targetByCity[cityId] ?? config.targetByCity[config.defaultCityId];
    return config.daySlots.includes(slot) ? target.day : target.night;
}

export interface StreetBackfillInput {
    readonly cityId: string;
    /** 時段 1～7（同 LifeClock） */
    readonly slot: number;
    /** 街上走動中的武將數（會先套 generalCountCap） */
    readonly walkingGenerals: number;
    /** 目前畫面上可見的路人數 */
    readonly visiblePasserby: number;
}

/** 本次要補的路人位數（整數，0 ~ maxFill）。 */
export function planStreetPasserbyFill(input: StreetBackfillInput, config: StreetPasserbyBackfillConfig): number {
    const target = streetCrowdTarget(config, input.cityId, input.slot);
    const generals = Math.min(sanitizeCount(input.walkingGenerals), config.generalCountCap);
    const passers = sanitizeCount(input.visiblePasserby);
    const shortage = target - generals - passers;
    return Math.max(0, Math.min(config.maxFill, shortage));
}

/**
 * 此時段畫面上應有的路人總數（會隨時段增減：早午晚人潮不同）。
 * = clamp(目標 − 計入武將數, 0, maxVisible)；呼叫端用 setCrowd 增補或隱藏到這個數。
 */
export function planStreetPasserbyVisible(input: Omit<StreetBackfillInput, 'visiblePasserby'>, config: StreetPasserbyBackfillConfig, maxVisible = 40): number {
    const target = streetCrowdTarget(config, input.cityId, input.slot);
    const generals = Math.min(sanitizeCount(input.walkingGenerals), config.generalCountCap);
    return Math.max(0, Math.min(maxVisible, target - generals));
}

/** 非有限或負數視為 0；小數無條件取整數。 */
function sanitizeCount(n: number): number {
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.floor(n);
}

/**
 * 舊介面（PROG-2-10884 第一版）：只用路人數套 NpcBackfill 公式。
 * 保留給尚未改接新介面的呼叫端（LifeProtoScene.backfillPasserby）；該呼叫把路人數當武將數用，會恆為 0。
 * 接線改用 planStreetPasserbyFill 後即可刪除。
 */
export function planPasserbyBackfill(visiblePasserbyCount: number, config: NpcBackfillConfig): number {
    return computeNpcBackfillCount(visiblePasserbyCount, config);
}

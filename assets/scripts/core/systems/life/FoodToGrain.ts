/**
 * FoodToGrain — 生活食物成品換府庫軍糧（純邏輯，無畫面，前綴 FOODGRAIN）
 *
 * 依據：12/03 經濟循環口述（食物成品可換府庫糧草）。
 * 職責：
 *   - 讀 food-to-grain.json：每種食物的換算比例（糧／單位）與每季累計上限（糧）。
 *   - planFoodToGrain：純函式。依背包數量與本季已換量，算出可換數量、入帳糧、需扣背包數量與被上限擋下的餘量。不改任何狀態。
 *   - settleFoodToGrain：先驗背包足量 → 扣背包 → 經注入的 GrainGrantPort 呼叫 grain.grant 入府庫；grant 失敗則退回背包。
 * 不負責：本季已換量的儲存（由呼叫端保存並傳入）、季末結算時機、畫面、存檔寫入。
 *
 * 與既有模組的關係：
 *   - 數量×比例的分錄守恆沿用 economy/EconomyWalletModel.convertFoodToGrain（不重做驗證）。
 *   - 既有 economy/LifeProductStock.settleFoodToGrain 直接寫 EconomySaveSlice；本模組改走共用 API（grain.grant），兩者並存，接線點見回報。
 *   - grain.grant 的正式定義在 #3701，尚未合併；此處只定義 GRAIN_GRANT_CMD 與參數形狀，由呼叫端注入實作。
 *
 * 所有數值 provisional（food-to-grain.json）。季序 1～4 與 GameClock.currentSeason 相同。
 */
import foodToGrainData from '../../../../resources/data/life/food-to-grain.json';
import { convertFoodToGrain } from '../../economy/EconomyWalletModel';
import type { IInventoryPort } from '../../shared-base/SharedBasePorts';

/** 文字鍵前綴（i18n 鍵一律 FOODGRAIN.*，本模組不新增共用主檔內容）。 */
export const FOODGRAIN_I18N_PREFIX = 'FOODGRAIN';

/** 府庫入糧的共用 API 指令名（定義於 #3701，未合併前由注入的 port 實作）。 */
export const GRAIN_GRANT_CMD = 'grain.grant';

export interface FoodToGrainConfig {
    /** 每季食物換糧累計上限（糧）。 */
    readonly perSeasonCapGrain: number;
    /** 每單位成品可換得的糧；鍵為 ITEM_<GOOD_ID 大寫>。 */
    readonly ratios: Readonly<Record<string, number>>;
}

export type FoodToGrainRefuse =
    | 'bad-config'
    | 'bad-season'
    | 'bad-amount'
    | 'unknown-food'
    | 'insufficient-item'
    | 'consume-failed'
    | 'grant-refused';

export interface FoodToGrainLine {
    itemId: string;
    count: number;
}

/** 讀取設定；缺欄、負上限、非正整數比例皆拒絕（回傳 null）。 */
export function parseFoodToGrainConfig(raw: unknown): FoodToGrainConfig | null {
    if (!raw || typeof raw !== 'object') return null;
    const src = raw as { perSeasonCapGrain?: unknown; ratios?: unknown };
    const cap = src.perSeasonCapGrain;
    if (typeof cap !== 'number' || !Number.isInteger(cap) || cap < 0) return null;
    if (!src.ratios || typeof src.ratios !== 'object') return null;
    const ratios: Record<string, number> = {};
    for (const [itemId, rate] of Object.entries(src.ratios as Record<string, unknown>)) {
        if (typeof rate !== 'number' || !Number.isInteger(rate) || rate <= 0) return null;
        ratios[itemId] = rate;
    }
    return { perSeasonCapGrain: cap, ratios };
}

/** 設定讀取失敗時退回「上限 0、無品項」：fail-closed，不會憑空入糧。 */
const FAIL_CLOSED_CONFIG: FoodToGrainConfig = { perSeasonCapGrain: 0, ratios: {} };

export const DEFAULT_FOOD_TO_GRAIN_CONFIG: FoodToGrainConfig =
    parseFoodToGrainConfig(foodToGrainData) ?? FAIL_CLOSED_CONFIG;

/** 拒絕原因對應的文字鍵（FOODGRAIN.refuse.*）。 */
export function foodToGrainRefuseTextKey(reason: FoodToGrainRefuse): string {
    return `${FOODGRAIN_I18N_PREFIX}.refuse.${reason}`;
}

export interface FoodToGrainPlan {
    /** 本次入府庫的糧。 */
    grainGranted: number;
    /** 背包應扣的成品（只含實際換入的數量）。 */
    consume: Array<{ itemId: string; count: number }>;
    /** 被每季上限擋下、留在背包的數量。 */
    leftover: Array<{ itemId: string; count: number }>;
    /** 呼叫端應保存的本季已換量（usedGrainThisSeason + grainGranted）。 */
    usedGrainAfter: number;
}

export interface PlanFoodToGrainInput {
    lines: readonly FoodToGrainLine[];
    /** 本季已換得的糧（由呼叫端保存）。 */
    usedGrainThisSeason: number;
    config?: FoodToGrainConfig;
}

/**
 * 依序計算每一行能換多少：先扣該行可用上限，超出部分列入 leftover（不視為錯誤）。
 * 純函式，不改任何狀態。
 */
export function planFoodToGrain(
    input: PlanFoodToGrainInput,
): { ok: true; plan: FoodToGrainPlan } | { ok: false; reason: FoodToGrainRefuse } {
    const cfg = input.config ?? DEFAULT_FOOD_TO_GRAIN_CONFIG;
    const used = input.usedGrainThisSeason;
    if (!Number.isInteger(used) || used < 0) return { ok: false, reason: 'bad-amount' };

    let remaining = Math.max(0, cfg.perSeasonCapGrain - used);
    let granted = 0;
    const consume: Array<{ itemId: string; count: number }> = [];
    const leftover: Array<{ itemId: string; count: number }> = [];

    for (const line of input.lines) {
        if (!Number.isInteger(line.count) || line.count <= 0) return { ok: false, reason: 'bad-amount' };
        if (!Object.prototype.hasOwnProperty.call(cfg.ratios, line.itemId)) return { ok: false, reason: 'unknown-food' };
        const rate = cfg.ratios[line.itemId];
        const maxUnits = Math.min(line.count, Math.floor(remaining / rate));
        if (maxUnits > 0) {
            const conv = convertFoodToGrain({
                eventId: 'food-to-grain:plan',
                product: { kind: 'food', itemId: line.itemId },
                count: maxUnits,
                rate,
                timestamp: 0,
            });
            if (!('batch' in conv)) return { ok: false, reason: 'bad-amount' };
            granted += conv.grainGained;
            remaining -= conv.grainGained;
            consume.push({ itemId: line.itemId, count: maxUnits });
        }
        if (maxUnits < line.count) leftover.push({ itemId: line.itemId, count: line.count - maxUnits });
    }

    return { ok: true, plan: { grainGranted: granted, consume, leftover, usedGrainAfter: used + granted } };
}

/** 共用 API 的最小能力（services().api 滿足此形狀；測試可傳假物件）。 */
export interface GrainGrantPort {
    cmd(name: string, args: unknown): Promise<{ ok: boolean; errorCode?: string }>;
}

export interface SettleFoodToGrainParams {
    eventId: string;
    /** 季序 1 春、2 夏、3 秋、4 冬。 */
    season: number;
    lines: readonly FoodToGrainLine[];
    usedGrainThisSeason: number;
    inventory: IInventoryPort;
    grant: GrainGrantPort;
    config?: FoodToGrainConfig;
}

export type SettleFoodToGrainResult =
    | { ok: true; plan: FoodToGrainPlan }
    | { ok: false; reason: FoodToGrainRefuse };

/**
 * 結算食物換糧：先驗足量 → 扣背包（本機同步）→ grain.grant 入府庫（遠端）。
 * grant 失敗時把已扣的成品逐筆退回背包，確保不會只扣貨不入糧。
 * 沒有可換數量（全被上限擋下或 lines 為空）時不呼叫 API，直接回傳 grainGranted 0。
 */
export async function settleFoodToGrain(params: SettleFoodToGrainParams): Promise<SettleFoodToGrainResult> {
    if (!Number.isInteger(params.season) || params.season < 1 || params.season > 4) {
        return { ok: false, reason: 'bad-season' };
    }
    const planned = planFoodToGrain({
        lines: params.lines,
        usedGrainThisSeason: params.usedGrainThisSeason,
        config: params.config,
    });
    if (!planned.ok) return { ok: false, reason: planned.reason };
    const { plan } = planned;
    if (plan.grainGranted === 0) return { ok: true, plan };

    for (const c of plan.consume) {
        if (params.inventory.countOf(c.itemId) < c.count) return { ok: false, reason: 'insufficient-item' };
    }

    const consumedSoFar: Array<{ itemId: string; count: number }> = [];
    for (const c of plan.consume) {
        const r = params.inventory.consume(c.itemId, c.count);
        if (r.code !== 'ok') {
            refundAll(params.inventory, consumedSoFar);
            return { ok: false, reason: 'consume-failed' };
        }
        consumedSoFar.push({ ...c });
    }

    const res = await params.grant.cmd(GRAIN_GRANT_CMD, {
        amount: plan.grainGranted,
        source: 'FOOD_CONVERT',
        sourceRef: `food-to-grain:${params.season}:${params.eventId}`,
    });
    if (res.ok !== true) {
        refundAll(params.inventory, consumedSoFar);
        return { ok: false, reason: 'grant-refused' };
    }
    return { ok: true, plan };
}

function refundAll(inventory: IInventoryPort, items: ReadonlyArray<{ itemId: string; count: number }>): void {
    for (const it of items) inventory.grant(it.itemId, it.count);
}

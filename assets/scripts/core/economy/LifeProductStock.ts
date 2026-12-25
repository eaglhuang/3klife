/**
 * LifeProductStock — 練習成品入庫與食物成品換糧草的純邏輯（PROG-2-10851，無畫面）
 *
 * 職責：
 *   - 練習完成 → 成品入庫意圖（每技能一種成品，數量依練習 outcome 查產出表），經 IInventoryPort.grant 入庫。
 *   - 食物成品處置：依偏好（換糧／上架／保留）解析每項政策；換糧部分以該成品 grainValue 為比率，
 *     經 EconomyWalletModel.convertFoodToGrain 產出府庫糧草分錄，並先驗足量再扣背包。
 * 不負責：GameSession 接線（練習結算寫回）、季末發薪步驟（SeasonPayrollRule 只接單一比率，接線點見 PR）、
 *         上架掛單（MarketListingModel）、任何畫面。
 * 資料：成品表 market-goods-provisional.json（每技能一種）；產出表與偏好預設 life-product-stock.provisional.json。
 * 所有數值 provisional。
 */
import productStockData from '../../../resources/data/life-product-stock.provisional.json';
import foodToGrainData from '../../../resources/data/life/food-to-grain.json';
import marketGoodsData from '../../../resources/data/market-goods-provisional.json';
import type { IInventoryPort } from '../shared-base/SharedBasePorts';
import type { EconomySaveSlice } from '../shared-base/SharedBaseTypes';
import { applyWalletDeltas, convertFoodToGrain, resolveFoodGrainRate } from './EconomyWalletModel';
import type { FoodProduct, WalletDelta, WalletRefuseReason } from './EconomyWalletModel';
import { foodGrainRateFromQuote } from './GoldGrainRate';
import type { GoldGrainRateQuote } from './GoldGrainRate';

export type ProductOutcome = 'success' | 'draw' | 'fail';
export type FoodModeId = 'to_grain' | 'list' | 'keep';
export type FoodPolicy = 'toGrain' | 'list' | 'keep';

export interface LifeGood {
    id: string;
    skillId: string;
    category: string;
    basePrice: number;
    grainValue: number;
    /** 食物類成品才有；有此欄位即視為食物成品（FoodProduct.kind = 'food'）。 */
    defaultFoodMode?: FoodModeId;
    /** 各語系顯示名（成品表內建）；測試工具面板用 */
    name?: Readonly<Record<string, string>>;
}

export interface ProductStockConfig {
    itemIdPrefix: string;
    yieldByOutcome: Record<ProductOutcome, number>;
    foodModes: Record<FoodModeId, FoodPolicy>;
    defaultFoodMode: FoodModeId;
    playerFoodModeChoices: FoodModeId[];
}

const OUTCOMES: readonly ProductOutcome[] = ['success', 'draw', 'fail'];
const FOOD_MODES: readonly FoodModeId[] = ['to_grain', 'list', 'keep'];

function fail(msg: string): never {
    throw new Error(`[LifeProductStock] ${msg}`);
}

function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** 驗證產出表參數（fail-fast：缺項或型別錯誤直接丟錯，與其他 provisional 資料檔一致）。 */
export function validateProductStockConfig(raw: unknown): ProductStockConfig {
    if (!isRecord(raw)) fail('設定檔須為物件');
    const prefix = raw.itemIdPrefix;
    if (typeof prefix !== 'string' || prefix.length === 0) fail('itemIdPrefix 必須為非空字串');
    const y = raw.yieldByOutcome;
    if (!isRecord(y)) fail('yieldByOutcome 缺失');
    const yieldByOutcome = {} as Record<ProductOutcome, number>;
    for (const o of OUTCOMES) {
        const n = y[o];
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) fail(`yieldByOutcome.${o} 必須為 ≥0 的整數`);
        yieldByOutcome[o] = n;
    }
    const m = raw.foodModes;
    if (!isRecord(m)) fail('foodModes 缺失');
    const foodModes = {} as Record<FoodModeId, FoodPolicy>;
    const policyOf: Record<FoodModeId, FoodPolicy> = { to_grain: 'toGrain', list: 'list', keep: 'keep' };
    for (const mode of FOOD_MODES) {
        if (m[mode] !== policyOf[mode]) fail(`foodModes.${mode} 必須為 ${policyOf[mode]}`);
        foodModes[mode] = policyOf[mode];
    }
    const def = raw.defaultFoodMode;
    if (!FOOD_MODES.includes(def as FoodModeId)) fail('defaultFoodMode 不合法');
    const choices = raw.playerFoodModeChoices;
    if (!Array.isArray(choices) || choices.length === 0 || !choices.every((c) => FOOD_MODES.includes(c as FoodModeId))) {
        fail('playerFoodModeChoices 不合法');
    }
    return {
        itemIdPrefix: prefix,
        yieldByOutcome,
        foodModes,
        defaultFoodMode: def as FoodModeId,
        playerFoodModeChoices: choices as FoodModeId[],
    };
}

/** 解析成品表（schema market-goods.v1）；每技能一種、id 不可重複。 */
export function buildLifeGoodsIndex(raw: unknown): Map<string, LifeGood> {
    if (!isRecord(raw) || raw.schema !== 'market-goods.v1' || !Array.isArray(raw.goods)) fail('成品表 schema 錯誤');
    const byId = new Map<string, LifeGood>();
    const skillSeen = new Set<string>();
    for (const g of raw.goods as LifeGood[]) {
        if (typeof g.id !== 'string' || typeof g.skillId !== 'string') fail('成品缺 id 或 skillId');
        if (byId.has(g.id)) fail(`成品 id 重複：${g.id}`);
        if (skillSeen.has(g.skillId)) fail(`同一技能不可有兩種成品：${g.skillId}`);
        if (!Number.isInteger(g.grainValue) || g.grainValue < 0) fail(`grainValue 必須為 ≥0 整數：${g.id}`);
        skillSeen.add(g.skillId);
        byId.set(g.id, g);
    }
    return byId;
}

export const DEFAULT_PRODUCT_STOCK_CONFIG: ProductStockConfig = validateProductStockConfig(productStockData);
export const DEFAULT_LIFE_GOODS: ReadonlyMap<string, LifeGood> = buildLifeGoodsIndex(marketGoodsData);

/** 成品在背包的 itemId：前綴＋成品 id 大寫（例 ITEM_GOOD_COOKING_BREW）。 */
export function productItemIdOf(goodId: string, cfg: ProductStockConfig = DEFAULT_PRODUCT_STOCK_CONFIG): string {
    return `${cfg.itemIdPrefix}${goodId.toUpperCase()}`;
}

/** 依技能找成品（每技能一種）。 */
export function goodOfSkill(skillId: string, goods: ReadonlyMap<string, LifeGood> = DEFAULT_LIFE_GOODS): LifeGood | undefined {
    for (const g of goods.values()) if (g.skillId === skillId) return g;
    return undefined;
}

/** 練習成品實際入庫的品項名（成品表 zh-TW 名，即 item.grant 的那一個）；查不到回空字串。 */
export function practiceProductName(skillId: string, goods: ReadonlyMap<string, LifeGood> = DEFAULT_LIFE_GOODS): string {
    return goodOfSkill(skillId, goods)?.name?.['zh-TW'] ?? '';
}

// ───────── 練習成品入庫 ─────────

export type PracticeGrantRefuse = 'unknown-skill' | 'bad-outcome' | 'no-yield' | 'refused';

export type PracticeGrantPlan =
    | { ok: true; skillId: string; goodId: string; itemId: string; count: number }
    | { ok: false; reason: PracticeGrantRefuse };

/** 練習完成 → 入庫意圖。outcome 不合法或產出為 0 不入庫（不回錯，但 reason 說明原因）。 */
export function planPracticeProductGrant(
    skillId: string,
    outcome: string,
    cfg: ProductStockConfig = DEFAULT_PRODUCT_STOCK_CONFIG,
    goods: ReadonlyMap<string, LifeGood> = DEFAULT_LIFE_GOODS,
): PracticeGrantPlan {
    if (!OUTCOMES.includes(outcome as ProductOutcome)) return { ok: false, reason: 'bad-outcome' };
    const good = goodOfSkill(skillId, goods);
    if (!good) return { ok: false, reason: 'unknown-skill' };
    const count = cfg.yieldByOutcome[outcome as ProductOutcome];
    if (count <= 0) return { ok: false, reason: 'no-yield' };
    return { ok: true, skillId, goodId: good.id, itemId: productItemIdOf(good.id, cfg), count };
}

export type PracticeGrantResult =
    | { ok: true; itemId: string; count: number }
    | { ok: false; reason: PracticeGrantRefuse };

/** 把入庫意圖寫進背包（經 IInventoryPort.grant）。計畫不合法時不碰背包。 */
export function applyPracticeProductGrant(inventory: IInventoryPort, plan: PracticeGrantPlan): PracticeGrantResult {
    if (!plan.ok) return { ok: false, reason: plan.reason };
    const r = inventory.grant(plan.itemId, plan.count);
    if (r.code !== 'ok') return { ok: false, reason: 'refused' };
    return { ok: true, itemId: plan.itemId, count: plan.count };
}

// ───────── 食物成品處置與換糧草 ─────────

export interface FoodStockLine {
    goodId: string;
    count: number;
}

export type FoodRefuse = 'not-food' | 'bad-amount' | 'bad-mode' | 'unknown-good';

export interface FoodDisposition {
    goodId: string;
    itemId: string;
    count: number;
    mode: FoodModeId;
    policy: FoodPolicy;
    /** 換糧比率（每件糧草）；僅 policy=toGrain 有實際意義。 */
    grainRate: number;
}

/**
 * 解析食物成品的處置：每項取 玩家偏好 → 成品 defaultFoodMode → cfg.defaultFoodMode。
 * 非食物成品或數量非正整數直接拒絕（整批不回部分結果）。
 */
export function resolveFoodDispositions(
    lines: readonly FoodStockLine[],
    prefs: Readonly<Record<string, FoodModeId>> = {},
    cfg: ProductStockConfig = DEFAULT_PRODUCT_STOCK_CONFIG,
    goods: ReadonlyMap<string, LifeGood> = DEFAULT_LIFE_GOODS,
    /** 有值時逐項匯率改由本季 GoldGrainRate 報價換算（PROG-2-10979）；省略則沿用品目 grainValue。 */
    grainPricing?: { readonly quote: GoldGrainRateQuote; readonly baseGoldPerGrain: number },
    /** 品目沒有正整數 grainValue 時的退回兌換率（economy-wallet 的 foodToGrainRatePerUnit）；省略則沿用 grainValue。 */
    fallbackGrainRate?: number,
    /** 有值且回傳數字時優先採用（季節兌換表 grain-exchange，PROG-2-12131）；回傳 undefined 則走舊公式。 */
    exchangeRateOf?: (goodId: string) => number | undefined,
): { ok: true; entries: FoodDisposition[] } | { ok: false; reason: FoodRefuse } {
    const entries: FoodDisposition[] = [];
    for (const line of lines) {
        const good = goods.get(line.goodId);
        if (!good) return { ok: false, reason: 'unknown-good' };
        if (!good.defaultFoodMode) return { ok: false, reason: 'not-food' };
        if (!Number.isInteger(line.count) || line.count <= 0) return { ok: false, reason: 'bad-amount' };
        const mode = prefs[line.goodId] ?? good.defaultFoodMode ?? cfg.defaultFoodMode;
        if (!cfg.playerFoodModeChoices.includes(mode)) return { ok: false, reason: 'bad-mode' };
        const tableRate = exchangeRateOf?.(good.id);
        entries.push({
            goodId: good.id,
            itemId: productItemIdOf(good.id, cfg),
            count: line.count,
            mode,
            policy: cfg.foodModes[mode],
            grainRate: tableRate !== undefined
                ? tableRate
                : grainPricing && good.grainValue > 0
                ? foodGrainRateFromQuote(good.grainValue, grainPricing.quote, grainPricing.baseGoldPerGrain)
                : fallbackGrainRate !== undefined
                    ? resolveFoodGrainRate(good.grainValue, fallbackGrainRate)
                    : good.grainValue,
        });
    }
    return { ok: true, entries };
}

export interface FoodGrainPlan {
    /** 府庫糧草分錄（每項 toGrain 一筆，守恆由 convertFoodToGrain 保證）。 */
    batch: WalletDelta[];
    /** 背包應扣的成品（只含 toGrain）。 */
    inventoryChanges: Array<{ itemId: string; count: number }>;
    grainGained: number;
}

/** 把 toGrain 的處置換成糧草分錄與背包扣貨清單（純函式，不改任何狀態）。 */
export function planFoodToGrain(
    eventId: string,
    timestamp: number,
    entries: readonly FoodDisposition[],
): { ok: true; plan: FoodGrainPlan } | { ok: false; reason: WalletRefuseReason } {
    const batch: WalletDelta[] = [];
    const inventoryChanges: Array<{ itemId: string; count: number }> = [];
    let grainGained = 0;
    for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (e.policy !== 'toGrain') continue;
        const product: FoodProduct = { kind: 'food', itemId: e.itemId };
        const conv = convertFoodToGrain({ eventId: `${eventId}:food:${i}`, product, count: e.count, rate: e.grainRate, timestamp });
        if (!('batch' in conv)) return { ok: false, reason: conv.reason };
        batch.push(...conv.batch);
        inventoryChanges.push({ ...conv.inventoryChange, count: Math.abs(conv.inventoryChange.count) });
        grainGained += conv.grainGained;
    }
    return { ok: true, plan: { batch, inventoryChanges, grainGained } };
}

export type FoodSettleResult =
    | { ok: true; state: EconomySaveSlice; grainGained: number; consumed: Array<{ itemId: string; count: number }> }
    | { ok: false; reason: WalletRefuseReason | 'insufficient-item' | 'inventory-refused' };

/**
 * 結算食物換糧草：先驗足量（背包與分錄都通過才動手）→ 府庫入糧草 → 背包扣貨。
 * 任何一步失敗都不回傳新狀態，呼叫端保留原狀態。
 */
export function settleFoodToGrain(params: {
    eventId: string;
    timestamp: number;
    state: EconomySaveSlice;
    inventory: IInventoryPort;
    entries: readonly FoodDisposition[];
}): FoodSettleResult {
    const planned = planFoodToGrain(params.eventId, params.timestamp, params.entries);
    if (!planned.ok) return { ok: false, reason: planned.reason };
    const { plan } = planned;
    for (const c of plan.inventoryChanges) {
        if (params.inventory.countOf(c.itemId) < c.count) return { ok: false, reason: 'insufficient-item' };
    }
    const applied = applyWalletDeltas(params.state, plan.batch);
    if (!applied.ok) return { ok: false, reason: applied.reason };
    const consumed: Array<{ itemId: string; count: number }> = [];
    for (const c of plan.inventoryChanges) {
        const r = params.inventory.consume(c.itemId, c.count);
        if (r.code !== 'ok') return { ok: false, reason: 'inventory-refused' };
        consumed.push({ ...c });
    }
    return { ok: true, state: applied.state, grainGained: plan.grainGained, consumed };
}

// ───────── 練習成品經共用 API 入庫 ─────────

/** 呼叫共用 API 的最小能力（services().api 滿足此形狀；測試可傳假物件）。 */
export interface ItemGrantCmdPort {
    cmd(name: string, args: unknown): Promise<{ ok: boolean; errorCode?: string }>;
}

/**
 * 把 applyLifeSkillPractice 回傳的入庫意圖送進共用 API（item.grant，來源 REWARD）。
 * 意圖為 null（不入庫）時不呼叫 API；失敗回傳 false，由呼叫端決定提示。
 */
export async function grantPracticeProductViaApi(
    api: ItemGrantCmdPort,
    grant: { itemId: string; count: number } | null,
    skillId: string,
): Promise<boolean> {
    if (!grant || grant.count <= 0) return true;
    const res = await api.cmd('item.grant', { itemId: grant.itemId, qty: grant.count, source: 'REWARD', sourceRef: `life-practice:${skillId}` });
    return res.ok === true;
}

/**
 * 扣貨途中失敗時，把已扣的食材以 item.grant（來源 REFUND）逐筆退回；回傳退款失敗的品項（未回補、需記錄）。
 * 失敗不丟例外、不中斷其餘退款，呼叫端負責記錄。
 */
export async function refundConsumedItems(
    api: ItemGrantCmdPort,
    consumed: ReadonlyArray<{ itemId: string; count: number }>,
    sourceRef: string,
): Promise<Array<{ itemId: string; count: number }>> {
    const lost: Array<{ itemId: string; count: number }> = [];
    for (const entry of consumed) {
        let ok = false;
        try {
            const res = await api.cmd('item.grant', { itemId: entry.itemId, qty: entry.count, source: 'REFUND', sourceRef });
            ok = res.ok === true;
        } catch {
            ok = false;
        }
        if (!ok) lost.push({ itemId: entry.itemId, count: entry.count });
    }
    return lost;
}

// ---- 食物換糧（每季上限＋grain.grant 共用 API 版本），12/11 裁決與 LifeProductStock 合併；
// 命名加 Capped 以區分既有 planFoodToGrain／settleFoodToGrain。----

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
export function planFoodToGrainCapped(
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
export async function settleFoodToGrainCapped(params: SettleFoodToGrainParams): Promise<SettleFoodToGrainResult> {
    if (!Number.isInteger(params.season) || params.season < 1 || params.season > 4) {
        return { ok: false, reason: 'bad-season' };
    }
    const planned = planFoodToGrainCapped({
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


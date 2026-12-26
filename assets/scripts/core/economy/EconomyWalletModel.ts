/**
 * 錢包與府庫純模型（P23-E01，包 23 M2）
 *
 * 範圍：府庫（treasury）與武將個人錢包（personal）的增減、守恆與事件紀錄。
 * 不做：掛單撮合（E02）、存檔寫入（經 ISaveSlicePort／IEconomyPort 由呼叫端負責）、背包扣貨（IInventoryPort）。
 *
 * 資源對應（不另造幣別）：
 *   - 金（gold）＝國家／幕府府庫黃金，沿用 EconomySaveSlice.treasury.gold 與 personalGold。
 *   - 糧（grain）＝府庫糧草，沿用 EconomySaveSlice.treasury.grain。
 *   - 銀兩＝家族，不在本模型。
 *   - 既有遊戲的黃金目前在轉蛋錢包（GameSession 的 wallet.gold），糧草在大廳任務結算（gains.grain）
 *     與出征軍勢糧草（BattleController 的 food）；本模型尚未接線，對應關係見卡片 notes。
 *
 * 守恆規則：一個交易（批次）內，每幣別所有 delta 的總和須等於該批次中外部注入（externalSource）的總和。
 * 即內部轉帳淨額為 0；外部注入只允許「特產 NPC」與「商業稅」，且 reason 必須標明來源。
 * 所有金額皆為 provisional。
 */
import type { EconomyAccount, EconomyCurrency, EconomySaveSlice } from '../shared-base/SharedBaseTypes';
import { ECONOMY_SAVE_DEFAULT } from '../shared-base/SharedBaseTypes';

/** 外部注入來源（只有這兩種可以憑空增加府庫或錢包）。 */
export type ExternalInjectionSource = 'specialty-npc' | 'commerce-tax';

/** 外部注入來源必須出現在 reason 中的標籤。 */
export const EXTERNAL_INJECTION_LABEL: Readonly<Record<ExternalInjectionSource, string>> = {
    'specialty-npc': '特產 NPC',
    'commerce-tax': '商業稅',
};

/** 單筆帳本 delta（每筆必填 eventId、account、currency、delta、reason、timestamp）。 */
export interface WalletDelta {
    eventId: string;
    account: EconomyAccount;
    currency: EconomyCurrency;
    /** 有號整數；正＝入帳，負＝扣款，不得為 0。 */
    delta: number;
    reason: string;
    /** 毫秒時間戳。 */
    timestamp: number;
    /** 有值即為外部注入；無值即為內部帳戶間轉移。 */
    externalSource?: ExternalInjectionSource;
    /** 有值即為實物換入（食物成品兌換糧草）：來源成品種類與數量；守恆上視為注入，數量由 convertFoodToGrain 保證。 */
    inKind?: { itemId: string; count: number };
    /**
     * 有值即為消耗（目前只有季末發薪的糧草薪水）：僅限府庫、delta 必須為負，
     * 且不得同時帶 externalSource／inKind。消耗不對應任何帳戶入帳，守恆時從淨額扣除。
     */
    consumption?: WalletConsumptionKind;
}

/** 消耗分類（之後要加再擴列）。 */
export type WalletConsumptionKind = 'grain-salary' | 'market-tax' | 'consign-to-silver';

/** 玩家寄售掛單的賣方代號：所得改發家族銀兩，不記任何黃金帳 */
export const PLAYER_SELLER_ID = 'player';

/** 經濟錢包參數（資料檔 assets/resources/data/economy-wallet.provisional.json，全部 provisional）。 */
export interface EconomyWalletParams {
    /** 販賣所得進府庫的比例（0～1）。預設 0.8＝府庫八成、賣家武將兩成（12/03 PM 裁決）；測試同時涵蓋 1.0。 */
    saleTreasuryShare: number;
    /** 食物類成品兌換糧草：每單位 → 糧草數（provisional）。 */
    foodToGrainRatePerUnit: number;
    /** 市場交易稅率（0～1）。12/22 使用者裁定 5%＝0.05；稅金從成交價先扣除並回收（不入任何帳戶）。省略視為 0。 */
    marketTaxRate?: number;
}

export type WalletRefuseReason =
    | 'missing-event-id'
    | 'bad-account'
    | 'personal-gold-only'
    | 'empty-general-id'
    | 'bad-currency'
    | 'bad-delta'
    | 'missing-reason'
    | 'missing-timestamp'
    | 'bad-external-source'
    | 'bad-in-kind'
    | 'bad-consumption'
    | 'external-label-missing'
    | 'conservation-broken'
    | 'insufficient-balance'
    | 'bad-params'
    | 'bad-amount'
    | 'not-food';

export type WalletApplyResult =
    | { ok: true; state: EconomySaveSlice; ledger: WalletDelta[] }
    | { ok: false; reason: WalletRefuseReason; index: number };

const CURRENCIES: readonly EconomyCurrency[] = ['gold', 'grain'];
const EXTERNAL_SOURCES: readonly ExternalInjectionSource[] = ['specialty-npc', 'commerce-tax'];
const CONSUMPTION_KINDS: readonly WalletConsumptionKind[] = ['grain-salary', 'market-tax', 'consign-to-silver'];

/** 驗證單筆 delta；合法回傳 null，否則回傳拒絕原因。 */
export function validateWalletDelta(entry: WalletDelta): WalletRefuseReason | null {
    if (!entry || typeof entry.eventId !== 'string' || entry.eventId.trim() === '') return 'missing-event-id';
    const account = entry.account;
    if (!account || (account.kind !== 'treasury' && account.kind !== 'personal')) return 'bad-account';
    if (account.kind === 'personal') {
        if (typeof account.generalId !== 'string' || account.generalId.trim() === '') return 'empty-general-id';
    }
    if (!CURRENCIES.includes(entry.currency)) return 'bad-currency';
    if (account.kind === 'personal' && entry.currency !== 'gold') return 'personal-gold-only';
    if (!Number.isInteger(entry.delta) || entry.delta === 0) return 'bad-delta';
    if (typeof entry.reason !== 'string' || entry.reason.trim() === '') return 'missing-reason';
    if (typeof entry.timestamp !== 'number' || !Number.isFinite(entry.timestamp)) return 'missing-timestamp';
    if (entry.externalSource !== undefined) {
        if (!EXTERNAL_SOURCES.includes(entry.externalSource)) return 'bad-external-source';
        if (!entry.reason.includes(EXTERNAL_INJECTION_LABEL[entry.externalSource])) return 'external-label-missing';
    }
    if (entry.inKind !== undefined) {
        if (typeof entry.inKind.itemId !== 'string' || entry.inKind.itemId === '') return 'bad-in-kind';
        if (!Number.isInteger(entry.inKind.count) || entry.inKind.count <= 0) return 'bad-in-kind';
        if (entry.delta <= 0) return 'bad-in-kind';
    }
    if (entry.consumption !== undefined) {
        if (!CONSUMPTION_KINDS.includes(entry.consumption)) return 'bad-consumption';
        if (account.kind !== 'treasury') return 'bad-consumption';
        if (entry.delta >= 0) return 'bad-consumption';
        if (entry.externalSource !== undefined || entry.inKind !== undefined) return 'bad-consumption';
    }
    return null;
}

/** 讀取錢包參數；缺欄位或超出範圍即拒絕（回傳 null）。 */
export function parseEconomyWalletParams(raw: unknown): EconomyWalletParams | null {
    if (!raw || typeof raw !== 'object') return null;
    const src = raw as Partial<Record<keyof EconomyWalletParams, unknown>>;
    const share = src.saleTreasuryShare;
    const rate = src.foodToGrainRatePerUnit;
    if (typeof share !== 'number' || !Number.isFinite(share) || share < 0 || share > 1) return null;
    if (typeof rate !== 'number' || !Number.isInteger(rate) || rate <= 0) return null;
    const tax = src.marketTaxRate;
    if (tax !== undefined && (typeof tax !== 'number' || !Number.isFinite(tax) || tax < 0 || tax > 1)) return null;
    return tax === undefined
        ? { saleTreasuryShare: share, foodToGrainRatePerUnit: rate }
        : { saleTreasuryShare: share, foodToGrainRatePerUnit: rate, marketTaxRate: tax };
}

/** 單一帳戶餘額。 */
export function balanceInState(state: EconomySaveSlice, account: EconomyAccount, currency: EconomyCurrency): number {
    if (account.kind === 'treasury') return state.treasury[currency];
    if (currency !== 'gold') return 0;
    return state.personalGold[account.generalId] ?? 0;
}

/**
 * 原子套用一批 delta：先逐筆驗證、再檢查每幣別守恆、最後逐筆套用（任一失敗即整批不變）。
 * 守恆：每幣別 Σdelta − Σ消耗 = Σ外部注入（含 inKind）；內部轉移淨額為 0，消耗為唯一合法流出。
 * 回傳新的存檔分區與帳本；輸入狀態不被修改。
 */
export function applyWalletDeltas(state: EconomySaveSlice, batch: readonly WalletDelta[]): WalletApplyResult {
    for (let i = 0; i < batch.length; i++) {
        const reason = validateWalletDelta(batch[i]);
        if (reason) return { ok: false, reason, index: i };
    }
    for (const currency of CURRENCIES) {
        let net = 0;
        let injected = 0;
        for (const entry of batch) {
            if (entry.currency !== currency) continue;
            net += entry.delta;
            if (entry.consumption !== undefined) net -= entry.delta;
            if (entry.externalSource !== undefined || entry.inKind !== undefined) injected += entry.delta;
        }
        if (net !== injected) return { ok: false, reason: 'conservation-broken', index: -1 };
    }

    const next: EconomySaveSlice = {
        treasury: { ...state.treasury },
        personalGold: { ...state.personalGold },
    };
    for (let i = 0; i < batch.length; i++) {
        const entry = batch[i];
        const current = entry.account.kind === 'treasury'
            ? next.treasury[entry.currency]
            : next.personalGold[entry.account.kind === 'personal' ? entry.account.generalId : ''] ?? 0;
        const after = current + entry.delta;
        if (after < 0) return { ok: false, reason: 'insufficient-balance', index: i };
        if (entry.account.kind === 'treasury') {
            next.treasury[entry.currency] = after;
        } else {
            next.personalGold = { ...next.personalGold, [entry.account.generalId]: after };
        }
    }
    return { ok: true, state: next, ledger: batch.map((entry) => ({ ...entry, account: { ...entry.account } })) };
}

export interface SaleSettlementInput {
    eventId: string;
    buyerId: string;
    sellerId: string;
    /** 成交價（金，整數，正數）。 */
    price: number;
    timestamp: number;
    /** 府庫分成比例，取自 EconomyWalletParams.saleTreasuryShare。 */
    treasuryShare: number;
    itemLabel: string;
    /** 市場交易稅率（0～1），取自 EconomyWalletParams.marketTaxRate；省略視為 0。 */
    taxRate?: number;
}

/**
 * 成交分帳：買方個人錢包扣 price；府庫入帳 price × treasuryShare（取整數，四捨五入）；
 * 賣方個人錢包入帳剩餘部分。內部轉移，淨額為 0。
 */
export function buildSaleDeltas(input: SaleSettlementInput): { ok: true; batch: WalletDelta[]; treasuryPart: number; sellerPart: number; taxPart: number } | { ok: false; reason: WalletRefuseReason } {
    if (!Number.isInteger(input.price) || input.price <= 0) return { ok: false, reason: 'bad-amount' };
    if (!(input.treasuryShare >= 0 && input.treasuryShare <= 1)) return { ok: false, reason: 'bad-params' };
    const taxRate = input.taxRate ?? 0;
    if (!(taxRate >= 0 && taxRate <= 1)) return { ok: false, reason: 'bad-params' };
    // 稅金先從成交價扣除，剩餘部分再依 saleTreasuryShare 分帳。
    const taxPart = Math.round(input.price * taxRate);
    const net = input.price - taxPart;
    const fromPlayer = input.sellerId === PLAYER_SELLER_ID;
    const treasuryPart = fromPlayer ? 0 : Math.round(net * input.treasuryShare);
    const sellerPart = net - treasuryPart;
    const base = { eventId: input.eventId, currency: 'gold' as const, timestamp: input.timestamp };
    const batch: WalletDelta[] = [
        { ...base, account: { kind: 'personal', generalId: input.buyerId }, delta: -input.price, reason: `購入 ${input.itemLabel}` },
    ];
    if (fromPlayer) {
        // 買方付的黃金過府庫即回收（府庫淨 0）；呼叫端依 sellerPart 換算發家族銀兩
        batch.push({ ...base, account: { kind: 'treasury' }, delta: input.price, reason: `寄售貨款過帳：${input.itemLabel}` });
        batch.push({ ...base, account: { kind: 'treasury' }, delta: -input.price, reason: `寄售貨款改發銀兩：${input.itemLabel}`, consumption: 'consign-to-silver' });
        return { ok: true, batch, treasuryPart, sellerPart, taxPart };
    }
    if (treasuryPart + taxPart > 0) {
        batch.push({ ...base, account: { kind: 'treasury' }, delta: treasuryPart + taxPart, reason: `販賣所得入府庫：${input.itemLabel}` });
    }
    if (taxPart > 0) {
        // 稅金入帳後立刻回收（消耗），守恆：買方扣款 = 府庫實收 + 賣方實收 + 稅金。
        batch.push({ ...base, account: { kind: 'treasury' }, delta: -taxPart, reason: `市場交易稅回收：${input.itemLabel}`, consumption: 'market-tax' });
    }
    if (sellerPart > 0) {
        batch.push({ ...base, account: { kind: 'personal', generalId: input.sellerId }, delta: sellerPart, reason: `販賣所得歸賣方：${input.itemLabel}` });
    }
    return { ok: true, batch, treasuryPart, sellerPart, taxPart };
}

/** 食物類成品（kind 必須為 food）；其他種類拒絕。 */
export interface FoodProduct {
    kind: 'food' | 'other';
    itemId: string;
}

export interface FoodToGrainResult {
    /** 背包應扣的成品數量（由呼叫端經 IInventoryPort 扣除）。 */
    inventoryChange: { itemId: string; count: number };
    /** 府庫糧草入帳分錄（帶 inKind，守恆以「數量 × 兌換率 = 糧草增量」保證）。 */
    batch: WalletDelta[];
    grainGained: number;
}

/**
 * 食物逐項兌換率（PROG-2-10923）：品目有正整數 grainValue 時用品目值，否則退回全域 fallback（foodToGrainRatePerUnit）。
 * 只決定 rate，不產生分錄；分錄仍由 convertFoodToGrain 負責。
 */
export function resolveFoodGrainRate(itemGrainValue: number | undefined, fallbackRate: number): number {
    if (typeof itemGrainValue === 'number' && Number.isInteger(itemGrainValue) && itemGrainValue > 0) return itemGrainValue;
    return fallbackRate;
}

/**
 * 食物類成品兌換糧草（選擇不賣時使用）。糧草入府庫 = count × rate；背包扣 count。
 * 分錄帶 inKind 標記，事件紀錄可回溯來源成品；applyWalletDeltas 會把它視為實物換入而非內部轉移。
 */
export function convertFoodToGrain(params: {
    eventId: string;
    product: FoodProduct;
    count: number;
    rate: number;
    timestamp: number;
}): FoodToGrainResult | { ok: false; reason: WalletRefuseReason } {
    if (params.product.kind !== 'food') return { ok: false, reason: 'not-food' };
    if (!Number.isInteger(params.count) || params.count <= 0) return { ok: false, reason: 'bad-amount' };
    if (!Number.isInteger(params.rate) || params.rate <= 0) return { ok: false, reason: 'bad-params' };
    const grainGained = params.count * params.rate;
    return {
        inventoryChange: { itemId: params.product.itemId, count: -params.count },
        batch: [{
            eventId: params.eventId,
            account: { kind: 'treasury' },
            currency: 'grain',
            delta: grainGained,
            reason: `食物成品兌換糧草：${params.product.itemId} × ${params.count}`,
            timestamp: params.timestamp,
            inKind: { itemId: params.product.itemId, count: params.count },
        }],
        grainGained,
    };
}

/** 空存檔分區（與 ECONOMY_SAVE_DEFAULT 相同的獨立副本）。 */
export function createEmptyWalletState(): EconomySaveSlice {
    return { treasury: { ...ECONOMY_SAVE_DEFAULT.treasury }, personalGold: {} };
}

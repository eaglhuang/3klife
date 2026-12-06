// @spec-source → 包17 實作拆卡「第 0 波／共用基底」；包18／19 補充（K-01～K-08）
/**
 * SharedBasePorts — 共用基底的依賴注入點（只定義介面，不含實作）。
 *
 * 各系統只能透過這裡的 Port 存取共用能力，不直接互相 import 對方的內部狀態。
 * 單機版由 SharedBaseLocalAdapters.ts 提供本機實作；日後上 server 只替換實作，介面不變。
 * 亂數一律由呼叫端以 `() => number` 注入（不在 Port 內取亂數），以維持可重現。
 */
import type {
    EconomyAccount,
    EconomyCurrency,
    FactionAttitudeAxis,
    MarketListing,
    OccupancyKind,
    RewardGrant,
    SharedBaseDomain,
    SharedBaseEvent,
    SharedBaseEventType,
    SharedBaseListener,
    SharedBaseResult,
    SharedBaseSaveKey,
} from './SharedBaseTypes';

/** 人員占用：武將同時只能有一種占用。 */
export interface IOccupancyPort {
    currentOf(generalId: string): OccupancyKind | null;
    /** 僅當目前為 idle（或 owner 已持有）時可占用；否則 refused。 */
    occupy(generalId: string, kind: OccupancyKind, owner: SharedBaseDomain): SharedBaseResult;
    /** 只有當初占用的 owner 能釋放。 */
    release(generalId: string, owner: SharedBaseDomain): SharedBaseResult;
}

export interface FriendshipEntry {
    /** 正規化後的配對（a <= b）。 */
    a: string;
    b: string;
    value: number;
}

/** 友誼：稀疏儲存，未接觸過的配對不寫入、查詢回 0。 */
export interface IFriendshipPort {
    valueOf(a: string, b: string): number;
    hasContact(a: string, b: string): boolean;
    addDelta(a: string, b: string, delta: number): SharedBaseResult<number>;
    entries(): readonly FriendshipEntry[];
}

/** 道具庫存（學費、推薦卡、掛單扣貨等扣款接點）。 */
export interface IInventoryPort {
    countOf(itemId: string): number;
    /** 數量不足回 refused。 */
    consume(itemId: string, count: number): SharedBaseResult;
    grant(itemId: string, count: number): SharedBaseResult;
}

/**
 * 經濟（K-04）：府庫（金＝國家、糧）與武將個人錢包。
 * 每筆扣款或入帳都必須發出 economy.walletChanged 事件；餘額不足回 refused，不得變負。
 * 所有金額 provisional。
 */
export interface IEconomyPort {
    balanceOf(account: EconomyAccount, currency: EconomyCurrency): number;
    credit(account: EconomyAccount, currency: EconomyCurrency, amount: number, reason: string): SharedBaseResult;
    debit(account: EconomyAccount, currency: EconomyCurrency, amount: number, reason: string): SharedBaseResult;
}

/**
 * 市場掛單（K-04）：掛單與成交紀錄。撮合與 80／20 分帳屬 E02 規則，不在此介面。
 * markSettled 成功時發出 market.listingSettled。
 */
export interface IMarketPort {
    listings(): readonly MarketListing[];
    post(listing: MarketListing): SharedBaseResult;
    markSettled(listingId: string, buyerId: string, settledAt: number): SharedBaseResult;
}

/** 技能授予：奧義、基礎戰法等。 */
export interface ISkillGrantPort {
    has(generalId: string, skillId: string): boolean;
    grant(generalId: string, skillId: string, source: SharedBaseDomain): SharedBaseResult;
}

/** 存檔分區讀寫：只能經由 SharedBaseSaveKey 存取，不可自行拼根鍵。 */
export interface ISaveSlicePort {
    read<T>(key: SharedBaseSaveKey): T | undefined;
    write<T>(key: SharedBaseSaveKey, value: T): SharedBaseResult;
}

/** 季節時鐘：練習次數換季重置、學府季事件、發薪與季結算。 */
export interface ISeasonClockPort {
    currentSeason(): number;
    currentYear(): number;
}

/** 事件匯流排：跨系統通知一律經此，不直接互呼。 */
export interface ISharedBaseEventBus {
    emit(event: SharedBaseEvent): void;
    /** 回傳取消訂閱函式。 */
    on<T extends SharedBaseEventType>(type: T, listener: SharedBaseListener<T>): () => void;
}

/** 所有 Port 的集合，即注入點的形狀。 */
export interface SharedBasePorts {
    occupancy: IOccupancyPort;
    friendship: IFriendshipPort;
    inventory: IInventoryPort;
    economy: IEconomyPort;
    market: IMarketPort;
    reward: IRewardPort;
    skill: ISkillGrantPort;
    saveSlice: ISaveSlicePort;
    clock: ISeasonClockPort;
    events: ISharedBaseEventBus;
}

/** 獎勵出口：練習、傳承、學府結算共用。 */
export interface IRewardPort {
    grant(reward: RewardGrant): SharedBaseResult;
}

/** 勢力態度的軸名（K-06：M2 只用四軸）。 */
export type { FactionAttitudeAxis };
/** 幣別與帳戶型別 re-export，供呼叫端只 import Ports 檔。 */
export type { EconomyAccount, EconomyCurrency, MarketListing, OccupancyKind };

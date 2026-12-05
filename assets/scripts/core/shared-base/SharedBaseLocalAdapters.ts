// @spec-source → 包17 實作拆卡「第 0 波／共用基底」；包18／19 補充（K-01～K-08）
/**
 * SharedBaseLocalAdapters — 單機版本機 adapter（純 TS，不依賴 cc）。
 *
 * 原則：本檔只提供「能跑、不做玩法規則」的最小實作。
 *   - 占用、友誼、存檔分區、道具庫存、經濟餘額、市場掛單：記憶體內保存。
 *   - 經濟與市場的寫入會同步寫回 saveSlice（economy／marketListings 鍵），並發出事件。
 *   - 獎勵、技能：空實作，回傳 'unavailable'，等對應系統接線時再替換。
 *   - 季節時鐘預設回傳 0；呼叫端可用 FunctionSeasonClockPort 接上真實遊戲時鐘（K-07）。
 *   - 事件匯流排：單純的訂閱表。
 * 注入點：createLocalSharedBasePorts(overrides) 回傳完整 SharedBasePorts，測試與各系統都用它。
 */
import type {
    FriendshipEntry,
    IEconomyPort,
    IFriendshipPort,
    IInventoryPort,
    IMarketPort,
    IOccupancyPort,
    IRewardPort,
    ISaveSlicePort,
    ISeasonClockPort,
    ISharedBaseEventBus,
    ISkillGrantPort,
    SharedBasePorts,
} from './SharedBasePorts';
import {
    SHARED_BASE_SAVE_KEYS,
    normalizeEconomySlice,
    normalizeMarketListings,
} from './SharedBaseTypes';
import type {
    EconomyAccount,
    EconomyCurrency,
    EconomySaveSlice,
    MarketListing,
    OccupancyKind,
    SharedBaseDomain,
    SharedBaseEvent,
    SharedBaseEventType,
    SharedBaseListener,
    SharedBaseResult,
    SharedBaseSaveKey,
} from './SharedBaseTypes';

const ok = <T = void>(value?: T): SharedBaseResult<T> => (value === undefined ? { code: 'ok' } : { code: 'ok', value });
const unavailable = (): SharedBaseResult => ({ code: 'unavailable', reason: 'adapter-not-wired' });
const isPositiveAmount = (n: number): boolean => Number.isFinite(n) && n > 0;

/** 配對鍵：與順序無關，固定 a <= b。 */
export function pairKeyOf(a: string, b: string): [string, string] {
    return a <= b ? [a, b] : [b, a];
}

/** 占用：記憶體表。idle 或同一 owner 可占用；只有原 owner 能釋放。 */
export class InMemoryOccupancyPort implements IOccupancyPort {
    private readonly state = new Map<string, { kind: OccupancyKind; owner: SharedBaseDomain }>();

    currentOf(generalId: string): OccupancyKind | null {
        return this.state.get(generalId)?.kind ?? null;
    }

    occupy(generalId: string, kind: OccupancyKind, owner: SharedBaseDomain): SharedBaseResult {
        if (!generalId) return { code: 'invalidInput', reason: 'empty-general-id' };
        const current = this.state.get(generalId);
        if (current && current.owner !== owner) return { code: 'refused', reason: `occupied-by-${current.kind}` };
        this.state.set(generalId, { kind, owner });
        return ok();
    }

    release(generalId: string, owner: SharedBaseDomain): SharedBaseResult {
        const current = this.state.get(generalId);
        if (!current) return ok();
        if (current.owner !== owner) return { code: 'refused', reason: 'not-owner' };
        this.state.delete(generalId);
        return ok();
    }
}

/** 友誼：稀疏表。只有 addDelta 會建立配對；valueOf 未接觸回 0。 */
export class SparseFriendshipPort implements IFriendshipPort {
    private readonly values = new Map<string, number>();

    private static keyOf(a: string, b: string): string {
        const [x, y] = pairKeyOf(a, b);
        return `${x}|${y}`;
    }

    valueOf(a: string, b: string): number {
        return this.values.get(SparseFriendshipPort.keyOf(a, b)) ?? 0;
    }

    hasContact(a: string, b: string): boolean {
        return this.values.has(SparseFriendshipPort.keyOf(a, b));
    }

    addDelta(a: string, b: string, delta: number): SharedBaseResult<number> {
        if (!a || !b || a === b) return { code: 'invalidInput', reason: 'bad-pair' };
        if (!Number.isFinite(delta)) return { code: 'invalidInput', reason: 'non-finite-delta' };
        const key = SparseFriendshipPort.keyOf(a, b);
        const next = (this.values.get(key) ?? 0) + delta;
        this.values.set(key, next);
        return ok(next);
    }

    entries(): readonly FriendshipEntry[] {
        const out: FriendshipEntry[] = [];
        for (const [key, value] of this.values) {
            const [a, b] = key.split('|');
            out.push({ a, b, value });
        }
        return out;
    }
}

/** 存檔分區：記憶體表，以 SharedBaseSaveKey 為鍵；實際落地由呼叫端負責。 */
export class MemorySaveSlicePort implements ISaveSlicePort {
    private readonly slices = new Map<SharedBaseSaveKey, unknown>();

    read<T>(key: SharedBaseSaveKey): T | undefined {
        return this.slices.get(key) as T | undefined;
    }

    write<T>(key: SharedBaseSaveKey, value: T): SharedBaseResult {
        this.slices.set(key, value);
        return ok();
    }
}

/** 道具庫存：記憶體計數表（待背包框架接線前的本機版本）。數量不足回 refused。 */
export class InMemoryInventoryPort implements IInventoryPort {
    private readonly counts = new Map<string, number>();

    countOf(itemId: string): number {
        return this.counts.get(itemId) ?? 0;
    }

    consume(itemId: string, count: number): SharedBaseResult {
        if (!itemId || !Number.isInteger(count) || count <= 0) return { code: 'invalidInput', reason: 'bad-count' };
        const have = this.countOf(itemId);
        if (have < count) return { code: 'refused', reason: 'insufficient-item' };
        this.counts.set(itemId, have - count);
        return ok();
    }

    grant(itemId: string, count: number): SharedBaseResult {
        if (!itemId || !Number.isInteger(count) || count <= 0) return { code: 'invalidInput', reason: 'bad-count' };
        this.counts.set(itemId, this.countOf(itemId) + count);
        return ok();
    }
}

/**
 * 經濟：府庫與個人錢包的記憶體餘額，每次變動寫回 economy 分區並發出 economy.walletChanged。
 * 個人錢包只承載 gold；餘額不得變負。金額 provisional。
 */
export class LocalEconomyPort implements IEconomyPort {
    private state: EconomySaveSlice;

    constructor(
        private readonly events: ISharedBaseEventBus,
        private readonly saveSlice: ISaveSlicePort,
    ) {
        this.state = normalizeEconomySlice(saveSlice.read(SHARED_BASE_SAVE_KEYS.economy));
    }

    balanceOf(account: EconomyAccount, currency: EconomyCurrency): number {
        if (account.kind === 'treasury') return this.state.treasury[currency];
        if (currency !== 'gold') return 0;
        return this.state.personalGold[account.generalId] ?? 0;
    }

    credit(account: EconomyAccount, currency: EconomyCurrency, amount: number, reason: string): SharedBaseResult {
        return this.apply(account, currency, amount, reason, +1);
    }

    debit(account: EconomyAccount, currency: EconomyCurrency, amount: number, reason: string): SharedBaseResult {
        return this.apply(account, currency, amount, reason, -1);
    }

    private apply(account: EconomyAccount, currency: EconomyCurrency, amount: number, reason: string, sign: 1 | -1): SharedBaseResult {
        if (!isPositiveAmount(amount)) return { code: 'invalidInput', reason: 'bad-amount' };
        if (!reason) return { code: 'invalidInput', reason: 'empty-reason' };
        if (account.kind === 'personal') {
            if (!account.generalId) return { code: 'invalidInput', reason: 'empty-general-id' };
            if (currency !== 'gold') return { code: 'invalidInput', reason: 'personal-gold-only' };
        }
        const current = this.balanceOf(account, currency);
        const next = current + sign * amount;
        if (next < 0) return { code: 'refused', reason: 'insufficient-balance' };

        const draft: EconomySaveSlice = {
            treasury: { ...this.state.treasury },
            personalGold: { ...this.state.personalGold },
        };
        if (account.kind === 'treasury') {
            draft.treasury[currency] = next;
        } else {
            draft.personalGold = { ...draft.personalGold, [account.generalId]: next };
        }
        const written = this.saveSlice.write(SHARED_BASE_SAVE_KEYS.economy, draft);
        if (written.code !== 'ok') return written;
        this.state = draft;
        this.events.emit({ type: 'economy.walletChanged', account, currency, delta: sign * amount, reason });
        return ok();
    }
}

/**
 * 市場掛單：記憶體表，寫入時同步寫回 marketListings 分區。
 * markSettled 只記錄成交（不做分帳，分帳屬 E02）；成交後發出 market.listingSettled。
 */
export class LocalMarketPort implements IMarketPort {
    private items: MarketListing[];

    constructor(
        private readonly events: ISharedBaseEventBus,
        private readonly saveSlice: ISaveSlicePort,
    ) {
        this.items = normalizeMarketListings(saveSlice.read(SHARED_BASE_SAVE_KEYS.marketListings));
    }

    listings(): readonly MarketListing[] {
        return this.items;
    }

    post(listing: MarketListing): SharedBaseResult {
        if (!listing.id || !listing.sellerId || !listing.itemId) return { code: 'invalidInput', reason: 'missing-field' };
        if (!Number.isInteger(listing.count) || listing.count <= 0) return { code: 'invalidInput', reason: 'bad-count' };
        if (!isPositiveAmount(listing.unitPriceGold)) return { code: 'invalidInput', reason: 'bad-price' };
        if (this.items.some((item) => item.id === listing.id)) return { code: 'refused', reason: 'duplicate-id' };
        const next = [...this.items, { ...listing }];
        const written = this.saveSlice.write(SHARED_BASE_SAVE_KEYS.marketListings, next);
        if (written.code !== 'ok') return written;
        this.items = next;
        return ok();
    }

    markSettled(listingId: string, buyerId: string, settledAt: number): SharedBaseResult {
        if (!buyerId) return { code: 'invalidInput', reason: 'empty-buyer' };
        const index = this.items.findIndex((item) => item.id === listingId);
        if (index < 0) return { code: 'notFound', reason: 'listing-not-found' };
        const target = this.items[index];
        if (target.settledAt !== null) return { code: 'refused', reason: 'already-settled' };
        const updated: MarketListing = { ...target, buyerId, settledAt };
        const next = this.items.map((item, i) => (i === index ? updated : item));
        const written = this.saveSlice.write(SHARED_BASE_SAVE_KEYS.marketListings, next);
        if (written.code !== 'ok') return written;
        this.items = next;
        this.events.emit({ type: 'market.listingSettled', listingId, sellerId: target.sellerId, buyerId });
        return ok();
    }
}

/** 技能授予：空實作（has 恆為 false）。 */
export class NoopSkillGrantPort implements ISkillGrantPort {
    has(): boolean {
        return false;
    }
    grant(): SharedBaseResult {
        return unavailable();
    }
}

/** 獎勵出口：空實作。 */
export class NoopRewardPort implements IRewardPort {
    grant(): SharedBaseResult {
        return unavailable();
    }
}

/** 季節時鐘：預設空實作（季與年皆為 0）。 */
export class ZeroSeasonClockPort implements ISeasonClockPort {
    currentSeason(): number {
        return 0;
    }
    currentYear(): number {
        return 0;
    }
}

/** 季節時鐘（K-07）：由呼叫端傳入遊戲時鐘的讀取函式。 */
export class FunctionSeasonClockPort implements ISeasonClockPort {
    constructor(
        private readonly readSeason: () => number,
        private readonly readYear: () => number,
    ) {}
    currentSeason(): number {
        return this.readSeason();
    }
    currentYear(): number {
        return this.readYear();
    }
}

/** 事件匯流排：同步訂閱表。 */
export class LocalSharedBaseEventBus implements ISharedBaseEventBus {
    private readonly listeners = new Map<SharedBaseEventType, Set<SharedBaseListener<never>>>();

    emit(event: SharedBaseEvent): void {
        const set = this.listeners.get(event.type);
        if (!set) return;
        for (const listener of set) {
            (listener as SharedBaseListener<never>)(event as never);
        }
    }

    on<T extends SharedBaseEventType>(type: T, listener: SharedBaseListener<T>): () => void {
        let set = this.listeners.get(type);
        if (!set) {
            set = new Set();
            this.listeners.set(type, set);
        }
        const erased = listener as unknown as SharedBaseListener<never>;
        set.add(erased);
        return () => {
            set?.delete(erased);
        };
    }
}

/**
 * 注入點：回傳一組完整的本機 Ports；overrides 可替換任一 Port（測試或日後 server 化時用）。
 * 經濟與市場依賴 events 與 saveSlice，因此先建立這兩者。
 */
export function createLocalSharedBasePorts(overrides: Partial<SharedBasePorts> = {}): SharedBasePorts {
    const events = overrides.events ?? new LocalSharedBaseEventBus();
    const saveSlice = overrides.saveSlice ?? new MemorySaveSlicePort();
    return {
        occupancy: overrides.occupancy ?? new InMemoryOccupancyPort(),
        friendship: overrides.friendship ?? new SparseFriendshipPort(),
        inventory: overrides.inventory ?? new InMemoryInventoryPort(),
        economy: overrides.economy ?? new LocalEconomyPort(events, saveSlice),
        market: overrides.market ?? new LocalMarketPort(events, saveSlice),
        reward: overrides.reward ?? new NoopRewardPort(),
        skill: overrides.skill ?? new NoopSkillGrantPort(),
        saveSlice,
        clock: overrides.clock ?? new ZeroSeasonClockPort(),
        events,
    };
}

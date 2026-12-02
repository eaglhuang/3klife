// @spec-source → 包17 實作拆卡「第 0 波／共用基底」；介面契約見 docs/shared-base/INTERFACE-CONTRACT.md
/**
 * SharedBaseLocalAdapters — 單機版本機 adapter（純 TS，不依賴 cc）。
 *
 * 原則：本檔只提供「能跑、不做規則」的最小實作。
 *   - 占用、友誼、存檔分區：記憶體內保存，不含玩法規則（規則由各系統自己決定後再呼叫）。
 *   - 道具、獎勵、技能：空實作，回傳 'unavailable'，等對應系統接線時再替換。
 *   - 季節時鐘、事件匯流排：時鐘回傳 0；事件匯流排為單純的訂閱表。
 * 注入點：createLocalSharedBasePorts(overrides) 回傳完整 SharedBasePorts，測試與各系統都用它。
 */
import type {
    FriendshipEntry,
    IFriendshipPort,
    IInventoryPort,
    IOccupancyPort,
    IRewardPort,
    ISaveSlicePort,
    ISeasonClockPort,
    ISharedBaseEventBus,
    ISkillGrantPort,
    SharedBasePorts,
} from './SharedBasePorts';
import type {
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

/** 道具庫存：空實作。 */
export class NoopInventoryPort implements IInventoryPort {
    countOf(): number {
        return 0;
    }
    consume(): SharedBaseResult {
        return unavailable();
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

/** 技能授予：空實作（has 恆為 false）。 */
export class NoopSkillGrantPort implements ISkillGrantPort {
    has(): boolean {
        return false;
    }
    grant(): SharedBaseResult {
        return unavailable();
    }
}

/** 季節時鐘：空實作（季與年皆為 0）。 */
export class ZeroSeasonClockPort implements ISeasonClockPort {
    currentSeason(): number {
        return 0;
    }
    currentYear(): number {
        return 0;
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
 */
export function createLocalSharedBasePorts(overrides: Partial<SharedBasePorts> = {}): SharedBasePorts {
    return {
        occupancy: overrides.occupancy ?? new InMemoryOccupancyPort(),
        friendship: overrides.friendship ?? new SparseFriendshipPort(),
        inventory: overrides.inventory ?? new NoopInventoryPort(),
        reward: overrides.reward ?? new NoopRewardPort(),
        skill: overrides.skill ?? new NoopSkillGrantPort(),
        saveSlice: overrides.saveSlice ?? new MemorySaveSlicePort(),
        clock: overrides.clock ?? new ZeroSeasonClockPort(),
        events: overrides.events ?? new LocalSharedBaseEventBus(),
    };
}

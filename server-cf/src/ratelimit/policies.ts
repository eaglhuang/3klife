/**
 * 請求等級與限流初值（doc_spec_1618 SRV-10 第 3、9 章）。數值集中在這裡，之後改由 `server.rateLimits` 配表覆蓋。
 */
export type RateClass = 'pay' | 'payCallback' | 'llm' | 'llmGen' | 'cmd' | 'bulk' | 'auth';

export interface RateClassPolicy {
    bucketCapacity: number;
    refillPerSecond: number;
    /** 同時進行中上限，0 表示不限 */
    maxInFlight: number;
    baseCooldownMs: number;
    maxCooldownMs: number;
    jitterMin: number;
    jitterMax: number;
    /** 多久沒被擋就把 level 歸零 */
    decayMs: number;
    /** 冪等命中扣的令牌數 */
    replayTokenCost: number;
}

export interface ServerRateLimits {
    classes: Record<RateClass, RateClassPolicy>;
    llmConcurrent: number;
    breaker: { failuresToOpen: number; openMs: number };
    spreadOnReset: { dailyResetMaxMs: number; maintenanceEndMaxMs: number };
}

export interface RateLimitedDetail {
    scope: 'player' | 'route' | 'global';
    class: RateClass;
    retryAfterMs: number;
    notBefore: number;
    level: number;
}

const TEN_MIN = 10 * 60 * 1000;

function policy(p: Partial<RateClassPolicy> & Pick<RateClassPolicy, 'baseCooldownMs' | 'maxCooldownMs'>): RateClassPolicy {
    return {
        bucketCapacity: 0,
        refillPerSecond: 0,
        maxInFlight: 0,
        jitterMin: 0.5,
        jitterMax: 1.5,
        decayMs: TEN_MIN,
        replayTokenCost: 1,
        ...p,
    };
}

export const DEFAULT_RATE_LIMITS: ServerRateLimits = Object.freeze({
    classes: {
        pay: policy({ bucketCapacity: 3, refillPerSecond: 0.1, maxInFlight: 1, baseCooldownMs: 3_000, maxCooldownMs: 300_000, replayTokenCost: 0.2 }),
        payCallback: policy({ baseCooldownMs: 0, maxCooldownMs: 0 }),
        llm: policy({ bucketCapacity: 20, refillPerSecond: 1 / 3, maxInFlight: 0, baseCooldownMs: 5_000, maxCooldownMs: 600_000 }),
        llmGen: policy({ bucketCapacity: 3, refillPerSecond: 1 / 20, maxInFlight: 1, baseCooldownMs: 5_000, maxCooldownMs: 600_000 }),
        cmd: policy({ bucketCapacity: 30, refillPerSecond: 1, maxInFlight: 2, baseCooldownMs: 1_000, maxCooldownMs: 60_000 }),
        bulk: policy({ bucketCapacity: 60, refillPerSecond: 1, maxInFlight: 2, baseCooldownMs: 2_000, maxCooldownMs: 120_000 }),
        auth: policy({ baseCooldownMs: 10_000, maxCooldownMs: 600_000 }),
    },
    llmConcurrent: 4,
    breaker: { failuresToOpen: 5, openMs: 30_000 },
    spreadOnReset: { dailyResetMaxMs: 300_000, maintenanceEndMaxMs: 120_000 },
});

/** 冷卻狀態要寫進 DO 儲存、重啟也不清掉的等級（SRV-10 第 4.2 節第 5 點） */
export const PERSISTED_COOLDOWN_CLASSES: readonly RateClass[] = Object.freeze(['pay', 'llm']);

/** 路徑 → 請求等級（SRV-10 第 3 章表格） */
export function rateClassOfRoute(path: string): RateClass | undefined {
    if (path === '/api/v1/auth/guest' || path === '/api/v1/auth/refresh' || path === '/api/v1/auth/restore') return 'auth';
    if (path === '/api/v1/shop/order' || path.startsWith('/api/v1/iap/')) return 'pay';
    if (path.startsWith('/pay/')) return 'payCallback';
    if (path.startsWith('/api/v1/dialogue/')) return 'llm';
    if (path === '/api/v1/cmd' || path === '/api/v1/rank/begin' || path === '/api/v1/rank/submit' || path === '/api/v1/rng/seeds' || path === '/api/v1/ledger/verify') return 'cmd';
    if (
        path === '/api/v1/commands' ||
        path === '/api/v1/query' ||
        path.startsWith('/api/v1/save/') ||
        path === '/api/v1/events' ||
        path === '/api/v1/content/manifest' ||
        path === '/api/v1/connect/permit' ||
        path === '/api/v1/rank/board' ||
        path.startsWith('/api/v1/account/') ||
        path === '/api/v1/auth/link'
    ) return 'bulk';
    return undefined;
}

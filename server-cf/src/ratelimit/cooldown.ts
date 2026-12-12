/**
 * 伺服器指定冷卻與令牌桶（doc_spec_1618 SRV-10 第 4.2、4.3 節）。純函式：時間與亂數由呼叫端注入。
 *
 * Unity 對照：像技能 CD——冷卻中硬按只會讓 CD 變更長；成功施放後 CD 等級歸零。
 */
import type { RandomSource } from '../clock';
import type { RateClass, RateClassPolicy, RateLimitedDetail } from './policies';

export interface CooldownState {
    /** 伺服器時間（毫秒），早於此刻的請求一律拒絕 */
    notBefore: number;
    /** 目前加重等級，0 表示沒有冷卻 */
    level: number;
    /** 最後一次被擋的時間 */
    lastStrikeAt: number;
}

export interface BucketState {
    tokens: number;
    updatedAt: number;
}

export const EMPTY_COOLDOWN: CooldownState = Object.freeze({ notBefore: 0, level: 0, lastStrikeAt: 0 });

/** delay = max(base, min(cap, base × 2^(level−1)) × r)，r ∈ [jitterMin, jitterMax) */
export function cooldownDelay(level: number, p: RateClassPolicy, random: RandomSource): number {
    const lv = Math.max(1, level);
    const d = Math.min(p.maxCooldownMs, p.baseCooldownMs * 2 ** (lv - 1));
    const r = p.jitterMin + (p.jitterMax - p.jitterMin) * random();
    return Math.round(Math.max(p.baseCooldownMs, d * r));
}

/** 超過 decayMs 沒被擋就歸零 */
export function decayed(state: CooldownState, now: number, p: RateClassPolicy): CooldownState {
    if (state.level > 0 && state.lastStrikeAt > 0 && now - state.lastStrikeAt >= p.decayMs && now >= state.notBefore) {
        return { notBefore: 0, level: 0, lastStrikeAt: 0 };
    }
    return state;
}

/** 被擋一次：level + 1，notBefore 只往後推不往前（第 4.2 節第 1、2 點） */
export function strike(state: CooldownState, now: number, p: RateClassPolicy, random: RandomSource): CooldownState {
    const level = state.level + 1;
    const notBefore = Math.max(state.notBefore, now + cooldownDelay(level, p, random));
    return { notBefore, level, lastStrikeAt: now };
}

export function detailOf(cls: RateClass, state: CooldownState, now: number, scope: RateLimitedDetail['scope'] = 'player'): RateLimitedDetail {
    return { scope, class: cls, retryAfterMs: Math.max(0, state.notBefore - now), notBefore: state.notBefore, level: state.level };
}

/** 令牌桶補充後取一個（cost 可小於 1，例如冪等命中） */
export function takeToken(bucket: BucketState | undefined, now: number, p: RateClassPolicy, cost = 1): { ok: boolean; bucket: BucketState } {
    if (p.bucketCapacity <= 0) return { ok: true, bucket: bucket ?? { tokens: 0, updatedAt: now } };
    const prev = bucket ?? { tokens: p.bucketCapacity, updatedAt: now };
    const elapsed = Math.max(0, now - prev.updatedAt) / 1000;
    const tokens = Math.min(p.bucketCapacity, prev.tokens + elapsed * p.refillPerSecond);
    if (tokens + 1e-9 < cost) return { ok: false, bucket: { tokens, updatedAt: now } };
    return { ok: true, bucket: { tokens: tokens - cost, updatedAt: now } };
}

export type GateDecision =
    | { ok: true; cooldown: CooldownState; bucket: BucketState | undefined }
    | { ok: false; cooldown: CooldownState; bucket: BucketState | undefined; detail: RateLimitedDetail };

/**
 * 第 3 層關卡：冷卻鎖 → 令牌桶 → 同時進行中上限（SRV-10 第 8 章）。
 * 通過不代表成功；處理完成後呼叫 `onSuccess` 才把 level 歸零。
 */
export function gate(
    cls: RateClass,
    p: RateClassPolicy,
    cooldown: CooldownState,
    bucket: BucketState | undefined,
    inFlight: number,
    now: number,
    random: RandomSource,
): GateDecision {
    let cd = decayed(cooldown, now, p);
    if (now < cd.notBefore) {
        cd = strike(cd, now, p, random);
        return { ok: false, cooldown: cd, bucket, detail: detailOf(cls, cd, now) };
    }
    const taken = takeToken(bucket, now, p);
    if (!taken.ok || (p.maxInFlight > 0 && inFlight >= p.maxInFlight)) {
        cd = strike(cd, now, p, random);
        return { ok: false, cooldown: cd, bucket: taken.bucket, detail: detailOf(cls, cd, now) };
    }
    return { ok: true, cooldown: cd, bucket: taken.bucket };
}

/** 成功處理後 level 歸零（第 4.2 節第 3 點） */
export function onSuccess(state: CooldownState): CooldownState {
    return state.level === 0 && state.notBefore === 0 ? state : { notBefore: 0, level: 0, lastStrikeAt: 0 };
}

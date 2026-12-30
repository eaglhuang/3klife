/**
 * CookingShopGame — 食物店「簡化 Overcooked」（單人、三站：切／煮／上菜）
 *
 * 純邏輯，不依賴 cc；時間由 tick 推進，亂數由建立時注入（同種子可重現）。
 * 給食物店接入的三個介面：
 *   1. 入口：createCookingShopGame({rng, durationSec})
 *   2. 操作與畫面：pressStation / tick / view / finished / result
 *   3. 獎勵回傳：CookingShopRewardSink.grant(result, shopId)；本機先用 localCookingShopSink，伺服器接口由食物店組定
 */

export type CookStation = 'cut' | 'cook' | 'serve';
export type DishKind = 'stew' | 'noodle' | 'stirfry';
export type RewardTier = 'bad' | 'ok' | 'good' | 'great';
export type PotState = 'cooking' | 'ready';

export const COOK_DUR_MIN_SEC = 30;
export const COOK_DUR_MAX_SEC = 45;
export const CUT_SEC = 1.0;
export const COOK_SEC = 3.0;
export const BURN_AFTER_SEC = 2.0;
export const ORDER_LIFE_SEC = 22;
export const SPAWN_MIN_SEC = 3.5;
export const SPAWN_MAX_SEC = 6.0;
export const MAX_QUEUE = 3;
export const SERVE_BASE = 100;
export const FRESH_BONUS_MAX = 50;
export const WRONG_SERVE_PENALTY = 30;

const DISHES: readonly DishKind[] = ['stew', 'noodle', 'stirfry'];

export interface CookingOrder {
    readonly id: number;
    readonly dish: DishKind;
    /** 排隊時已等了多久（秒）；超過 ORDER_LIFE_SEC 就算漏單 */
    readonly ageSec: number;
}

export interface CookingShopView {
    readonly timeLeftSec: number;
    readonly queue: readonly CookingOrder[];
    /** 切菜板：有單時顯示菜，progress 0～1 */
    readonly board: { readonly dish: DishKind; readonly progress: number; readonly ready: boolean } | null;
    /** 鍋：煮中或煮好等上菜；ready 後 burnLeftSec 內不上會燒焦 */
    readonly pot: { readonly dish: DishKind; readonly state: PotState; readonly burnLeftSec: number } | null;
    readonly score: number;
    readonly served: number;
    readonly missed: number;
}

export interface CookingShopResult {
    readonly score: number;
    readonly served: number;
    readonly missed: number;
    /** 0～3 星：依上菜率 served / (served + missed) */
    readonly stars: 0 | 1 | 2 | 3;
    readonly rewardTier: RewardTier;
    readonly durationSec: number;
}

export interface CookingShopGame {
    tick(dtSec: number): void;
    pressStation(station: CookStation): void;
    view(): CookingShopView;
    finished(): boolean;
    /** 尚未結束回傳 null */
    result(): CookingShopResult | null;
}

/** 獎勵回傳：食物店實作 grant；伺服器接口預留於此 */
export interface CookingShopRewardSink {
    grant(result: CookingShopResult, shopId: string): Promise<boolean>;
}

/** 本機 adapter：沒有伺服器時直接回報成功，之後換成 API 實作即可 */
export function localCookingShopSink(): CookingShopRewardSink {
    return { grant: () => Promise.resolve(true) };
}

interface Mutable { id: number; dish: DishKind; ageSec: number }
interface Board { order: Mutable; progress: number; freshAtTake: number }
interface Pot { order: Mutable; freshAtTake: number; state: PotState; cookT: number; readyT: number }

function clampDuration(sec: number): number {
    return Math.min(COOK_DUR_MAX_SEC, Math.max(COOK_DUR_MIN_SEC, sec));
}

function starsOf(served: number, missed: number): 0 | 1 | 2 | 3 {
    const total = served + missed;
    if (total === 0) return 0;
    const ratio = served / total;
    if (ratio >= 0.85) return 3;
    if (ratio >= 0.6) return 2;
    if (ratio >= 0.3) return 1;
    return 0;
}

const TIER_OF_STARS: Record<0 | 1 | 2 | 3, RewardTier> = { 0: 'bad', 1: 'ok', 2: 'good', 3: 'great' };

export function createCookingShopGame(opts: { rng: () => number; durationSec: number }): CookingShopGame {
    const rng = opts.rng;
    const durationSec = clampDuration(opts.durationSec);
    let elapsed = 0;
    let nextId = 1;
    let spawnIn = SPAWN_MIN_SEC + rng() * (SPAWN_MAX_SEC - SPAWN_MIN_SEC);
    let queue: Mutable[] = [];
    let board: Board | null = null;
    let pot: Pot | null = null;
    let score = 0;
    let served = 0;
    let missed = 0;
    let done = false;
    let cached: CookingShopResult | null = null;

    const freshOf = (o: Mutable): number => Math.max(0, 1 - o.ageSec / ORDER_LIFE_SEC);

    function finish(): void {
        if (done) return;
        done = true;
        missed += queue.length;
        queue = [];
        // 盤上未上菜的也算漏單
        if (board) missed++;
        if (pot) missed++;
        board = null;
        pot = null;
        const stars = starsOf(served, missed);
        cached = { score, served, missed, stars, rewardTier: TIER_OF_STARS[stars], durationSec };
    }

    return {
        tick(dtSec: number): void {
            if (done || dtSec <= 0) return;
            elapsed += dtSec;

            // 排隊中的單會變老，超時就漏單
            const kept: Mutable[] = [];
            for (const o of queue) {
                o.ageSec += dtSec;
                if (o.ageSec >= ORDER_LIFE_SEC) missed++;
                else kept.push(o);
            }
            queue = kept;

            // 切菜
            if (board && board.progress < 1) board.progress = Math.min(1, board.progress + dtSec / CUT_SEC);

            // 煮
            if (pot) {
                if (pot.state === 'cooking') {
                    pot.cookT += dtSec;
                    if (pot.cookT >= COOK_SEC) pot.state = 'ready';
                } else {
                    pot.readyT += dtSec;
                    if (pot.readyT >= BURN_AFTER_SEC) { missed++; pot = null; }
                }
            }

            // 新單
            spawnIn -= dtSec;
            if (spawnIn <= 0 && queue.length < MAX_QUEUE) {
                queue.push({ id: nextId++, dish: DISHES[Math.floor(rng() * DISHES.length)], ageSec: 0 });
                spawnIn = SPAWN_MIN_SEC + rng() * (SPAWN_MAX_SEC - SPAWN_MIN_SEC);
            }

            if (elapsed >= durationSec) finish();
        },

        pressStation(station: CookStation): void {
            if (done) return;
            if (station === 'cut') {
                if (board === null && queue.length > 0) {
                    const order = queue[0];
                    queue = queue.slice(1);
                    board = { order, progress: 0, freshAtTake: freshOf(order) };
                }
                return;
            }
            if (station === 'cook') {
                if (board && board.progress >= 1 && pot === null) {
                    pot = { order: board.order, freshAtTake: board.freshAtTake, state: 'cooking', cookT: 0, readyT: 0 };
                    board = null;
                }
                return;
            }
            // serve
            if (pot && pot.state === 'ready') {
                const bonus = Math.round(FRESH_BONUS_MAX * pot.freshAtTake);
                score += SERVE_BASE + bonus;
                served++;
                pot = null;
            } else {
                score = Math.max(0, score - WRONG_SERVE_PENALTY);
            }
        },

        view(): CookingShopView {
            return {
                timeLeftSec: Math.max(0, durationSec - elapsed),
                queue: queue.map((o): CookingOrder => ({ id: o.id, dish: o.dish, ageSec: o.ageSec })),
                board: board ? { dish: board.order.dish, progress: board.progress, ready: board.progress >= 1 } : null,
                pot: pot ? { dish: pot.order.dish, state: pot.state, burnLeftSec: pot.state === 'ready' ? Math.max(0, BURN_AFTER_SEC - pot.readyT) : 0 } : null,
                score,
                served,
                missed,
            };
        },

        finished(): boolean {
            return done;
        },

        result(): CookingShopResult | null {
            return cached;
        },
    };
}

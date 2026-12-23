/**
 * LifeStoryDirector — 生活圈「小事／大事」節拍器（純 TS，不依賴 cc、不碰存檔）。
 *
 * - 只看「正在觀看」的時間：不看時小事、大事計時都凍結（不歸零、不補發）。
 * - 小事約 30 秒一次、大事約 5 分鐘一次，每輪間隔加 ±jitter 隨機；開始看後 6～10 秒先來一件小事。
 * - 同時到期先給大事，小事延到 retrySec 後。
 * - 呼叫端流程：tick() 回傳 weight → 自己挑人、演事件 → done(weight, event|null, atSec)。
 *   回傳 weight 後到 done() 之前，計時凍結、不會再回傳新的 weight。
 * - 只提供「同一對／同一人冷卻」的查詢；連續劇的下一步不受 pairBlocked 限制，由呼叫端決定。
 */
import type { LifeHappening, LifeHappeningWeight } from './LifeHappening';

export interface LifeStoryDirectorConfig {
    /** 小事基準間隔（秒） */
    smallSec: number;
    /** 大事基準間隔（秒） */
    bigSec: number;
    /** 間隔抖動比例，0～1；實際間隔 = 基準 × (1 ± jitter) */
    jitter: number;
    /** 沒東西可演時，多久後再試（秒） */
    retrySec: number;
    /** 同一對兩人，演過後多久內不再安排（秒） */
    pairCooldownSec: number;
    /** 同一人演過後，多久內不再安排（秒） */
    actorCooldownSec: number;
}

export const LIFE_STORY_DIRECTOR_DEFAULTS: Readonly<LifeStoryDirectorConfig> = Object.freeze({
    smallSec: 30,
    bigSec: 300,
    jitter: 0.2,
    retrySec: 5,
    pairCooldownSec: 150,
    actorCooldownSec: 20,
});

/** 開始看後，第一件小事在這個秒數範圍內出現（6～10 秒） */
const FIRST_SMALL_MIN_SEC = 6;
const FIRST_SMALL_SPAN_SEC = 4;
/** 單次 tick 最多計入的秒數 */
const DT_MAX_SEC = 1;

function finitePositive(v: unknown, fallback: number): number {
    return typeof v === 'number' && isFinite(v) && v > 0 ? v : fallback;
}

function finiteNonNegative(v: unknown, fallback: number): number {
    return typeof v === 'number' && isFinite(v) && v >= 0 ? v : fallback;
}

/** 缺值或不合法的欄位回預設值；其他欄位照常保留 */
export function normalizeLifeStoryDirectorConfig(
    raw?: Partial<LifeStoryDirectorConfig> | null,
): LifeStoryDirectorConfig {
    const d = LIFE_STORY_DIRECTOR_DEFAULTS;
    const r: Partial<LifeStoryDirectorConfig> = raw && typeof raw === 'object' ? raw : {};
    const jitter = typeof r.jitter === 'number' && isFinite(r.jitter) && r.jitter >= 0 && r.jitter <= 1
        ? r.jitter
        : d.jitter;
    return {
        smallSec: finitePositive(r.smallSec, d.smallSec),
        bigSec: finitePositive(r.bigSec, d.bigSec),
        jitter,
        retrySec: finitePositive(r.retrySec, d.retrySec),
        pairCooldownSec: finiteNonNegative(r.pairCooldownSec, d.pairCooldownSec),
        actorCooldownSec: finiteNonNegative(r.actorCooldownSec, d.actorCooldownSec),
    };
}

function hasKey(map: Record<string, number>, key: string): boolean {
    return Object.prototype.hasOwnProperty.call(map, key);
}

/** 兩人配對鍵，不分順序 */
function pairKeyOf(a: string, b: string): string {
    return a < b ? a + '\u0001' + b : b + '\u0001' + a;
}

export class LifeStoryDirector {
    private readonly cfg: LifeStoryDirectorConfig;
    private readonly rnd: () => number;
    private smallLeft = 0;
    private bigLeft = 0;
    private pending: LifeHappeningWeight | null = null;
    private lastPairKey: string | null = null;
    /** 鍵為 'p' + pairKey，值為演過的 atSec */
    private pairAt: Record<string, number> = {};
    /** 鍵為 'a' + actorId，值為演過的 atSec */
    private actorAt: Record<string, number> = {};

    public constructor(config: Partial<LifeStoryDirectorConfig> | null | undefined, rnd: () => number) {
        this.cfg = normalizeLifeStoryDirectorConfig(config);
        this.rnd = typeof rnd === 'function' ? rnd : Math.random;
        this.reset();
    }

    /** 回到剛開始的狀態（第一件小事重新排 6～10 秒） */
    public reset(): void {
        this.smallLeft = FIRST_SMALL_MIN_SEC + FIRST_SMALL_SPAN_SEC * this.roll();
        this.bigLeft = this.jittered(this.cfg.bigSec);
        this.pending = null;
        this.lastPairKey = null;
        this.pairAt = {};
        this.actorAt = {};
    }

    /**
     * 每幀呼叫。watching 為 false 時完全凍結、回傳 null。
     * 回傳 weight 表示該演一件 weight 的事；之後要呼叫 done()。
     */
    public tick(dt: number, watching: boolean): LifeHappeningWeight | null {
        if (!watching) return null;
        if (this.pending !== null) return null;
        const step = typeof dt === 'number' && dt > 0 ? Math.min(dt, DT_MAX_SEC) : 0;
        this.smallLeft -= step;
        this.bigLeft -= step;
        if (this.bigLeft <= 0) {
            this.pending = 'big';
            if (this.smallLeft <= 0) this.smallLeft = this.cfg.retrySec;
            return 'big';
        }
        if (this.smallLeft <= 0) {
            this.pending = 'small';
            return 'small';
        }
        return null;
    }

    /**
     * 呼叫端演完（或演不出來）後回報。
     * event 為 null 表示這次沒東西可演：retrySec 後再試，大事不會消失。
     */
    public done(
        weight: LifeHappeningWeight,
        event: Pick<LifeHappening, 'actorId' | 'targetId'> | null,
        atSec: number,
    ): void {
        this.pending = null;
        const now = typeof atSec === 'number' && isFinite(atSec) ? atSec : 0;
        let next: number;
        if (event) {
            this.actorAt['a' + event.actorId] = now;
            const target = event.targetId;
            if (target !== null && target !== undefined) {
                this.actorAt['a' + target] = now;
                const key = pairKeyOf(event.actorId, target);
                this.pairAt['p' + key] = now;
                this.lastPairKey = key;
            }
            this.prune(now);
            next = this.jittered(weight === 'big' ? this.cfg.bigSec : this.cfg.smallSec);
        } else {
            next = this.cfg.retrySec;
        }
        if (weight === 'big') this.bigLeft = next;
        else this.smallLeft = next;
    }

    /** 兩人是否不宜再演：同一對在 pairCooldownSec 內演過，或上一件兩人事件就是這一對（不分順序）；a 與 b 相同也視為不可 */
    public pairBlocked(a: string, b: string, atSec: number): boolean {
        if (a === b) return true;
        const key = pairKeyOf(a, b);
        if (this.lastPairKey === key) return true;
        const pk = 'p' + key;
        if (!hasKey(this.pairAt, pk)) return false;
        return atSec - this.pairAt[pk] < this.cfg.pairCooldownSec;
    }

    private readonly quarrelSlot: Record<string, number> = Object.create(null);

    /** 吵架收場時記下這一對與時段（同一對吵完後至少隔一個時段才能再吵） */
    public noteQuarrel(a: string, b: string, slotSeq: number): void {
        if (a === b) return;
        this.quarrelSlot['q' + pairKeyOf(a, b)] = slotSeq;
    }

    /** 這一對吵完還不到一個時段：slotSeq 只差 0 或 1 都不可再吵 */
    public quarrelResting(a: string, b: string, slotSeq: number): boolean {
        const k = 'q' + pairKeyOf(a, b);
        if (!hasKey(this.quarrelSlot, k)) return false;
        return slotSeq - this.quarrelSlot[k] < 2;
    }

    /** 某人在 actorCooldownSec 內剛演過 */
    public actorBlocked(id: string, atSec: number): boolean {
        const ak = 'a' + id;
        if (!hasKey(this.actorAt, ak)) return false;
        return atSec - this.actorAt[ak] < this.cfg.actorCooldownSec;
    }

    private roll(): number {
        const v = this.rnd();
        if (!(v >= 0)) return 0;
        return v >= 1 ? 0.999999 : v;
    }

    private jittered(base: number): number {
        return base * (1 + this.cfg.jitter * (2 * this.roll() - 1));
    }

    private prune(now: number): void {
        const pairKeys = Object.keys(this.pairAt);
        for (let i = 0; i < pairKeys.length; i++) {
            const k = pairKeys[i];
            if (now - this.pairAt[k] >= this.cfg.pairCooldownSec) delete this.pairAt[k];
        }
        const actorKeys = Object.keys(this.actorAt);
        for (let i = 0; i < actorKeys.length; i++) {
            const k = actorKeys[i];
            if (now - this.actorAt[k] >= this.cfg.actorCooldownSec) delete this.actorAt[k];
        }
    }
}

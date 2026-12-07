/**
 * KillSpFlyPlan — 擊殺時 SP 飛入的純邏輯（無 Cocos 依賴，可直接單元測試）。
 *
 * 負責：參數解析（data/battle-kill-sp-fly.json，缺漏逐項用預設）、弧線取樣、光點池上限、
 * 「減少動態／低畫質」時的降級模式。畫面節點與 Graphics 在 battle/views/KillSpFlyIn.ts。
 */
/** 硬上限：同時飛行的光點數，不論資料檔寫多少都不超過 6（手機記憶體優先）。 */
export const KILL_SP_POOL_HARD_CAP = 6;

export interface KillSpFlyConfig {
    enabled: boolean;
    /** 每次擊殺的光點數下限／上限（含）；實際數量在這區間內取整數。 */
    minCount: number;
    maxCount: number;
    /** 同時存在的光點上限（已夾在 1～KILL_SP_POOL_HARD_CAP）。 */
    maxActive: number;
    /** 單顆光點從死亡位置飛到 SP 條的秒數。 */
    flightSec: number;
    /** 弧線最高點離直線的高度（UI 像素）。 */
    arcHeightPx: number;
    /** 出發時的隨機散開半徑（UI 像素）。 */
    spreadPx: number;
    /** 光點半徑（UI 像素）。 */
    sizePx: number;
    color: [number, number, number];
    /** SP 條抵達時的脈動：放大倍率與總秒數（放大一半、縮回一半）。 */
    pulse: { scale: number; sec: number };
}

export const DEFAULT_KILL_SP_FLY: Readonly<KillSpFlyConfig> = {
    enabled: true,
    minCount: 1,
    maxCount: 3,
    maxActive: KILL_SP_POOL_HARD_CAP,
    flightSec: 0.45,
    arcHeightPx: 90,
    spreadPx: 24,
    sizePx: 7,
    color: [255, 214, 120],
    pulse: { scale: 1.12, sec: 0.24 },
};

function num(v: unknown, lo: number, hi: number, fallback: number): number {
    return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
}

function rgb(v: unknown, fallback: [number, number, number]): [number, number, number] {
    if (!Array.isArray(v) || v.length !== 3) return [fallback[0], fallback[1], fallback[2]];
    const c = v.map((x) => num(x, 0, 255, NaN));
    return c.every((x) => !Number.isNaN(x)) ? [c[0], c[1], c[2]] : [fallback[0], fallback[1], fallback[2]];
}

/** 解析資料檔；raw 為 null／非物件時回傳預設。欄位錯誤逐項回退，不丟例外。 */
export function parseKillSpFlyConfig(raw: unknown): KillSpFlyConfig {
    const d = DEFAULT_KILL_SP_FLY;
    const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const pulse = (src.pulse && typeof src.pulse === 'object' ? src.pulse : {}) as Record<string, unknown>;
    const minCount = Math.round(num(src.minCount, 1, KILL_SP_POOL_HARD_CAP, d.minCount));
    const maxCount = Math.max(minCount, Math.round(num(src.maxCount, 1, KILL_SP_POOL_HARD_CAP, d.maxCount)));
    return {
        enabled: src.enabled !== false,
        minCount,
        maxCount,
        maxActive: Math.round(num(src.maxActive, 1, KILL_SP_POOL_HARD_CAP, d.maxActive)),
        flightSec: num(src.flightSec, 0.05, 3, d.flightSec),
        arcHeightPx: num(src.arcHeightPx, 0, 400, d.arcHeightPx),
        spreadPx: num(src.spreadPx, 0, 200, d.spreadPx),
        sizePx: num(src.sizePx, 1, 40, d.sizePx),
        color: rgb(src.color, d.color),
        pulse: {
            scale: num(pulse.scale, 1, 2, d.pulse.scale),
            sec: num(pulse.sec, 0.01, 2, d.pulse.sec),
        },
    };
}

/**
 * 本次擊殺要飛幾顆光點。rand 回傳 [0,1)，注入以利測試。
 * 區間為 [minCount, maxCount]，並以 maxActive 為上限。
 */
export function killSpParticleCount(cfg: KillSpFlyConfig, rand: () => number): number {
    const span = cfg.maxCount - cfg.minCount + 1;
    const n = cfg.minCount + Math.min(span - 1, Math.floor(rand() * span));
    return Math.min(n, cfg.maxActive);
}

export interface Point2 { x: number; y: number }

/**
 * 二次貝茲弧線取樣：起點 from、終點 to，控制點在中點往上抬 arcHeightPx。
 * t 夾在 [0,1]；t=0 為 from、t=1 為 to。結果寫入 out 並回傳。
 * 採 easeIn（前段慢、後段加速撲向 SP 條），看起來像被吸過去。
 */
export function sampleKillSpPath(t: number, from: Point2, to: Point2, arcHeightPx: number, out: Point2): Point2 {
    const u = Math.min(1, Math.max(0, t));
    const e = u * u;
    const mx = (from.x + to.x) / 2;
    const my = (from.y + to.y) / 2 + arcHeightPx;
    const a = (1 - e) * (1 - e);
    const b = 2 * (1 - e) * e;
    const c = e * e;
    out.x = a * from.x + b * mx + c * to.x;
    out.y = a * from.y + b * my + c * to.y;
    return out;
}

/** 固定容量的槽位池：acquire 回傳槽號（滿了回傳 -1），release 歸還。不配置新物件。 */
export class KillSpSlotPool {
    private readonly used: boolean[];
    private count = 0;

    constructor(capacity: number) {
        const cap = Math.min(KILL_SP_POOL_HARD_CAP, Math.max(1, Math.floor(capacity)));
        this.used = new Array<boolean>(cap).fill(false);
    }

    get capacity(): number { return this.used.length; }
    get active(): number { return this.count; }

    acquire(): number {
        for (let i = 0; i < this.used.length; i++) {
            if (!this.used[i]) {
                this.used[i] = true;
                this.count++;
                return i;
            }
        }
        return -1;
    }

    release(slot: number): void {
        if (slot < 0 || slot >= this.used.length || !this.used[slot]) return;
        this.used[slot] = false;
        this.count--;
    }

    reset(): void {
        this.used.fill(false);
        this.count = 0;
    }
}

export type KillSpMode = 'off' | 'pulseOnly' | 'full';

/**
 * 依設定決定演出等級：
 * - 功能關閉 → off；
 * - 玩家開「減少動態」或畫質 low → pulseOnly（只做 SP 條脈動，不飛光點）；
 * - 其餘 → full。
 */
export function resolveKillSpMode(cfg: KillSpFlyConfig, opts: { reduceMotion: boolean; lowQuality: boolean }): KillSpMode {
    if (!cfg.enabled) return 'off';
    return opts.reduceMotion || opts.lowQuality ? 'pulseOnly' : 'full';
}

/**
 * 讀玩家偏好 localStorage（與戰場 juicePrefs 同一把 key）裡的「減少動態」。
 * 欄位 reduceMotion 必須明確為 true 才視為開啟；缺漏或格式錯誤一律視為關閉。
 */
export function readReduceMotionPref(raw: string | null | undefined): boolean {
    if (!raw) return false;
    try {
        const d = JSON.parse(raw) as { reduceMotion?: unknown } | null;
        return d?.reduceMotion === true;
    } catch {
        return false;
    }
}

/**
 * SP 條脈動的基準 scale。同一節點只在第一次脈動時記錄，之後一律沿用，
 * 避免連續擊殺時把尚在放大中的 scale 當成基準（會越放越大、結束後停在較大尺寸）。
 */
export class KillSpPulseBase {
    private owner: object | null = null;
    private base: Point3 = { x: 1, y: 1, z: 1 };

    /** 回傳本次脈動要還原的基準 scale（副本）。owner 換了（重新綁定）才會重新記錄。 */
    public baseFor(owner: object, current: Point3): Point3 {
        if (this.owner !== owner) {
            this.owner = owner;
            this.base = { x: current.x, y: current.y, z: current.z };
        }
        return { ...this.base };
    }

    /** 節點銷毀或解除綁定時呼叫，下次脈動重新記錄。 */
    public reset(): void {
        this.owner = null;
    }
}

export interface Point3 { x: number; y: number; z: number }

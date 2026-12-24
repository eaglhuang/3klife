/**
 * TeaMiniGameRules — 茶藝打工小遊戲（清風茶館 mkt_teahouse，點茶擊拂）的純邏輯（不依賴 cc、不碰存檔、不發錢）。
 *
 * 碗裡有一圈白沫，畫面上有一條圓形軌道。手指沿軌道拖、畫圈攪拌，要畫滿 3 圈。
 * - 手指離開軌道太遠（不在帶內）或放開：進度暫停，不扣分；時限照走。
 * - 一圈的拖曳時間（只計手指在軌道上的時間）：不到 1 秒 → 沫散（這圈不算）；超過 6 秒 → 超時（這圈不算）。
 * - 有效圈的時間在 1.5～3.5 秒之間算「穩」。
 * - 結果 grade：0＝搞砸、1＝普通、2＝很好，對應 LifeWorkDesk 的 flop／ok／great。
 *   0：不到 2 圈，或沫散過、超時過；2：3 圈全完，且至少 2 圈是穩的；其餘 1。
 * 全部 3 圈完成或滿 20 秒就結束。工錢、經驗、次數由模擬市民用 LifeWorkDesk 依 grade 結算，這裡不算。
 * 角度只看弧度的絕對累積量：同一段軌道來回畫也會算進度（畫面不擋）。
 */
import type { WorkMiniGrade } from './WorkMiniGameRules';

export const TEA_RULES = {
    /** 要畫滿的圈數 */
    laps: 3,
    /** 遊戲上限（毫秒）；超過就結束 */
    timeLimitMs: 20000,
    /** 一圈拖曳時間低於此值＝沫散（毫秒） */
    fastLapMs: 1000,
    /** 一圈拖曳時間超過此值＝超時（毫秒） */
    slowLapMs: 6000,
    /** 「穩」的圈速範圍（毫秒） */
    sweetMinMs: 1500,
    sweetMaxMs: 3500,
    /** 至少幾圈「穩」才給很好 */
    sweetNeed: 2,
    /** 軌道帶寬（相對半徑）：|距離 − 半徑| ≤ 半徑 × bandRatio 才算在軌道上 */
    bandRatio: 0.3,
    /** 單次取樣的角度跳動上限（弧度）；超過視為跳點，不計進度 */
    maxStepRad: Math.PI / 2,
    /** 單次取樣計入的拖曳時間上限（毫秒），防止長時間沒取樣卻累積過多 */
    maxDtMs: 250,
} as const;

const TWO_PI = Math.PI * 2;

/** 操作：move 手指取樣（angle 弧度、near 是否在軌道帶內）；release 放開；leave 中途離開（回傳 null，不扣次數） */
export type TeaOp =
    | { readonly t: number; readonly kind: 'move'; readonly angle: number; readonly near: boolean }
    | { readonly t: number; readonly kind: 'release' }
    | { readonly t: number; readonly kind: 'leave' };

/** 單次取樣的演出事件：none 無、lap 完成一圈、scatter 沫散、timeout 超時 */
export type TeaEvent = 'none' | 'lap' | 'scatter' | 'timeout';

export interface TeaRun {
    /** 已完成的有效圈數（沫散與超時的圈不算） */
    laps: number;
    /** 每一有效圈的拖曳時間（毫秒） */
    lapMs: number[];
    /** 本圈累積的角度（弧度，取絕對值） */
    accRad: number;
    /** 本圈在軌道上的拖曳時間（毫秒） */
    lapActiveMs: number;
    /** 上一個有效取樣的角度；放開或離開軌道後為 null */
    lastAngle: number | null;
    /** 上一個有效取樣的時間；為 null 表示目前沒在拖 */
    lastMoveMs: number | null;
    /** 沫散次數、超時次數 */
    scattered: number;
    timedOut: number;
    /** 結束時間（毫秒）；未結束為 null */
    endMs: number | null;
    /** 目前遊戲時間（毫秒） */
    elapsedMs: number;
}

export function createTeaRun(): TeaRun {
    return {
        laps: 0,
        lapMs: [],
        accRad: 0,
        lapActiveMs: 0,
        lastAngle: null,
        lastMoveMs: null,
        scattered: 0,
        timedOut: 0,
        endMs: null,
        elapsedMs: 0,
    };
}

/** 把角度差折到 [-π, π) */
export function wrapAngle(d: number): number {
    return ((((d + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
}

/** 手指到圓心的距離是否在軌道帶內（畫面與規則共用同一判斷） */
export function teaNear(dist: number, radius: number): boolean {
    return Math.abs(dist - radius) <= radius * TEA_RULES.bandRatio;
}

/** 本圈重置（完成、沫散或超時後呼叫） */
function resetLap(run: TeaRun): void {
    run.accRad = 0;
    run.lapActiveMs = 0;
}

/** 推進時間到 tMs：到上限就結束。已結束則不動。 */
export function tickTea(run: TeaRun, tMs: number): void {
    run.elapsedMs = Math.max(run.elapsedMs, tMs);
    if (run.endMs !== null) return;
    if (tMs >= TEA_RULES.timeLimitMs) run.endMs = TEA_RULES.timeLimitMs;
}

/** 放開或離開軌道：進度暫停（不重置本圈），之後的取樣不計時間。 */
export function releaseTea(run: TeaRun): void {
    run.lastAngle = null;
    run.lastMoveMs = null;
}

/**
 * 一次手指取樣。結束後、不在軌道帶內（視同放開）時不計進度。
 * 回傳這一下的演出事件。
 */
export function stepTea(run: TeaRun, tMs: number, angle: number, near: boolean): TeaEvent {
    tickTea(run, tMs);
    if (run.endMs !== null) return 'none';
    if (!near) {
        releaseTea(run);
        return 'none';
    }
    if (run.lastAngle === null || run.lastMoveMs === null) {
        run.lastAngle = angle;
        run.lastMoveMs = tMs;
        return 'none';
    }
    const dt = Math.max(0, Math.min(tMs - run.lastMoveMs, TEA_RULES.maxDtMs));
    run.lapActiveMs += dt;
    const d = wrapAngle(angle - run.lastAngle);
    run.lastAngle = angle;
    run.lastMoveMs = tMs;
    if (Math.abs(d) <= TEA_RULES.maxStepRad) run.accRad += Math.abs(d);

    if (run.lapActiveMs > TEA_RULES.slowLapMs) {
        run.timedOut += 1;
        resetLap(run);
        return 'timeout';
    }
    if (run.accRad < TWO_PI) return 'none';

    const ms = run.lapActiveMs;
    resetLap(run);
    if (ms < TEA_RULES.fastLapMs) {
        run.scattered += 1;
        return 'scatter';
    }
    run.laps += 1;
    run.lapMs.push(ms);
    if (run.laps >= TEA_RULES.laps) run.endMs = tMs;
    return 'lap';
}

/** 有效圈中「穩」的圈數 */
export function teaSweetLaps(run: TeaRun): number {
    return run.lapMs.filter((ms) => ms >= TEA_RULES.sweetMinMs && ms <= TEA_RULES.sweetMaxMs).length;
}

export function teaGrade(run: TeaRun): WorkMiniGrade {
    if (run.laps < 2 || run.scattered > 0 || run.timedOut > 0) return 0;
    if (run.laps >= TEA_RULES.laps && teaSweetLaps(run) >= TEA_RULES.sweetNeed) return 2;
    return 1;
}

/**
 * 給定操作序列，回傳結果。
 * 操作依時間排序執行；leave 在遊戲結束前出現就回傳 null；遊戲結束後的操作忽略。
 * 操作跑完仍未結束，視同滿 20 秒結束。
 */
export function runTeaOps(ops: readonly TeaOp[]): { grade: WorkMiniGrade } | null {
    const run = createTeaRun();
    const sorted = ops.slice().sort((a, b) => a.t - b.t);
    for (const op of sorted) {
        if (run.endMs !== null) break;
        if (op.kind === 'leave') {
            if (op.t >= TEA_RULES.timeLimitMs) continue;
            return null;
        }
        if (op.kind === 'release') {
            tickTea(run, op.t);
            releaseTea(run);
            continue;
        }
        stepTea(run, op.t, op.angle, op.near);
    }
    tickTea(run, TEA_RULES.timeLimitMs);
    return { grade: teaGrade(run) };
}

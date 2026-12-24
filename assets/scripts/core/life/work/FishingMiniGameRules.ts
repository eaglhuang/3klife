/**
 * FishingMiniGameRules — 打工釣魚小遊戲的純邏輯（不依賴 cc、不碰存檔、不發錢）。
 *
 * 一共 3 次咬鉤。每次咬鉤的時間點由種子決定（畫面會先顯示水面，咬鉤時才亮起）。
 * 咬鉤後要在視窗內收竿：剛好在咬鉤時收竿得 2 分，稍早或稍晚但仍在視窗內得 1 分，
 * 咬鉤前太早按的不算（忽略，不消耗這次咬鉤）；超過視窗才按或完全沒按，這次得 0 分。
 * 合計 6 分滿分。全部咬鉤結算完或滿 30 秒就結束。
 * 結果 grade：0＝搞砸、1＝普通、2＝很好，對應 LifeWorkDesk 的 flop／ok／great。
 * 工錢、經驗、次數由模擬市民用 LifeWorkDesk 依 grade 結算，這裡不算。
 */
import { makeRng } from '../LifeSeedRng';
import type { WorkMiniGrade, WorkMiniOp } from './WorkMiniGameRules';

export const FISHING_RULES = {
    /** 咬鉤次數 */
    bites: 3,
    /** 遊戲上限（毫秒）；超過就結束，沒收到的咬鉤算 0 分 */
    timeLimitMs: 30000,
    /** 第一次咬鉤的時間範圍（毫秒，相對遊戲開始） */
    firstBiteMinMs: 3000,
    firstBiteMaxMs: 5000,
    /** 相鄰兩次咬鉤的間隔範圍（毫秒） */
    gapMinMs: 4000,
    gapMaxMs: 6000,
    /** 完美收竿：距咬鉤時間的半寬（毫秒） */
    perfectHalfMs: 200,
    /** 咬鉤前多早按仍會被接受（毫秒）；早於此忽略 */
    earlyMs: 400,
    /** 咬鉤後收竿視窗（毫秒）；超過即這次咬鉤得 0 分 */
    windowMs: 1000,
    pointsPerfect: 2,
    pointsGood: 1,
    /** 合計分數達到門檻才給該等級 */
    grade2Min: 5,
    grade1Min: 3,
} as const;

export const FISHING_MAX_SCORE = FISHING_RULES.bites * FISHING_RULES.pointsPerfect;

/** 由種子決定每次咬鉤的時間點（毫秒，遞增） */
export function fishingBites(seed: string): number[] {
    const rng = makeRng(`fishing|${seed}`);
    const out: number[] = [];
    const first = FISHING_RULES.firstBiteMinMs + (FISHING_RULES.firstBiteMaxMs - FISHING_RULES.firstBiteMinMs) * rng();
    out.push(Math.round(first));
    const gapSpan = FISHING_RULES.gapMaxMs - FISHING_RULES.gapMinMs;
    for (let i = 1; i < FISHING_RULES.bites; i++) {
        const gap = FISHING_RULES.gapMinMs + gapSpan * rng();
        out.push(out[i - 1] + Math.round(gap));
    }
    return out;
}

/** 單次收竿得分：完美 2、視窗內 1、其餘 0（視窗外不在這裡判斷） */
export function fishingPoints(tMs: number, biteMs: number): number {
    const d = tMs - biteMs;
    if (Math.abs(d) <= FISHING_RULES.perfectHalfMs) return FISHING_RULES.pointsPerfect;
    if (d >= -FISHING_RULES.earlyMs && d <= FISHING_RULES.windowMs) return FISHING_RULES.pointsGood;
    return 0;
}

export function fishingGrade(score: number): WorkMiniGrade {
    if (score >= FISHING_RULES.grade2Min) return 2;
    if (score >= FISHING_RULES.grade1Min) return 1;
    return 0;
}

/**
 * 給定種子與操作序列，回傳結果。
 * 操作依時間排序執行；leave 在遊戲結束前出現就回傳 null；遊戲結束後的操作忽略。
 * 收竿（swing）早於 earlyMs 的咬鉤前一律忽略；超過視窗才收竿，該次咬鉤記 0 分並換下一次。
 * 收竿時間 ≥ 30 秒一律不算，遊戲在 30 秒結束。
 * 未結束（咬鉤沒全部結算）而操作序列跑完，視同滿 30 秒結束。
 */
export function runFishingRules(seed: string, ops: readonly WorkMiniOp[]): { grade: WorkMiniGrade } | null {
    const bites = fishingBites(seed);
    const sorted = ops.slice().sort((a, b) => a.t - b.t);
    let k = 0;
    let score = 0;
    let ended = false;
    for (const op of sorted) {
        if (ended) break;
        if (op.kind === 'leave') {
            if (op.t >= FISHING_RULES.timeLimitMs) continue;
            return null;
        }
        if (op.t >= FISHING_RULES.timeLimitMs) {
            ended = true;
            break;
        }
        // 把已過視窗、沒收竿的咬鉤結算為 0，直到找到還能接的那一次
        while (k < bites.length && op.t > bites[k] + FISHING_RULES.windowMs) k++;
        if (k >= bites.length) {
            ended = true;
            break;
        }
        // 咬鉤前太早按：忽略，不消耗這次咬鉤
        if (op.t < bites[k] - FISHING_RULES.earlyMs) continue;
        score += fishingPoints(op.t, bites[k]);
        k++;
        if (k >= bites.length) ended = true;
    }
    return { grade: fishingGrade(score) };
}

/**
 * 即時版（畫面用）：一邊玩一邊推進。規則與 runFishingRules 相同：
 * tick 推進時間（過了視窗沒收的咬鉤記 0 分並換下一次，滿 30 秒或全部結算即結束）；
 * swing 收竿（咬鉤前太早忽略、結束後忽略）。
 */
export interface FishingRun {
    readonly bites: readonly number[];
    /** 已結算（得分或過期）的咬鉤數，也是目前等待中的咬鉤索引 */
    k: number;
    score: number;
    /** 結束時間（毫秒）；未結束為 null */
    endMs: number | null;
}

export function createFishingRun(seed: string): FishingRun {
    return { bites: fishingBites(seed), k: 0, score: 0, endMs: null };
}

/** 推進時間：過期咬鉤直接記 0 分換下一次；全部結算或滿 30 秒即結束。 */
export function tickFishing(run: FishingRun, tMs: number): void {
    if (run.endMs !== null) return;
    while (run.k < run.bites.length && tMs > run.bites[run.k] + FISHING_RULES.windowMs) run.k++;
    if (run.k >= run.bites.length) run.endMs = Math.min(tMs, FISHING_RULES.timeLimitMs);
    else if (tMs >= FISHING_RULES.timeLimitMs) run.endMs = FISHING_RULES.timeLimitMs;
}

/** 收竿：結束後、咬鉤前太早、超時都忽略。回傳是否有效。 */
export function swingFishing(run: FishingRun, tMs: number): boolean {
    tickFishing(run, tMs);
    if (run.endMs !== null) return false;
    if (run.k >= run.bites.length) return false;
    if (tMs < run.bites[run.k] - FISHING_RULES.earlyMs) return false;
    run.score += fishingPoints(tMs, run.bites[run.k]);
    run.k++;
    if (run.k >= run.bites.length) run.endMs = tMs;
    return true;
}

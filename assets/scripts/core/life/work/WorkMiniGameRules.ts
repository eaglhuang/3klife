/**
 * WorkMiniGameRules — 打工小遊戲的純邏輯（不依賴 cc、不碰存檔、不發錢）。
 *
 * 目前只有鐵匠（mkt_smithy）：鐵砧上有一條來回擺動的火星標記，每一下錘擊都要敲在
 * 目標區（由種子決定，畫面會先顯示）。一共 6 下，全部打完或滿 30 秒就結束。
 * 完全準的得 2 分，擦邊得 1 分，沒敲到 0 分；合計 12 分滿分。
 * 結果 grade：0＝搞砸、1＝普通、2＝很好，對應 LifeWorkDesk 的 flop／ok／great。
 * 工錢、經驗、次數由模擬市民用 LifeWorkDesk 依 grade 結算，這裡不算。
 */
import { makeRng } from '../LifeSeedRng';

export type WorkMiniGrade = 0 | 1 | 2;

export const SMITHY_RULES = {
    /** 錘擊下數 */
    strikes: 6,
    /** 遊戲上限（毫秒）；超過就結束，剩下的下數算沒敲到 */
    timeLimitMs: 30000,
    /** 標記從頭到尾來回一趟的時間 */
    periodMs: 1200,
    /** 完美區半寬（標記位置 0～1 的單位） */
    perfectHalf: 0.07,
    /** 擦邊區半寬（超過完美區、在這範圍內算擦邊） */
    goodHalf: 0.18,
    /** 目標區中心的取值範圍（避免貼邊） */
    centerMin: 0.15,
    centerMax: 0.85,
    /** 兩下之間最短間隔，防止連點亂敲 */
    minGapMs: 200,
    pointsPerfect: 2,
    pointsGood: 1,
    /** 合計分數達到門檻才給該等級 */
    grade2Min: 9,
    grade1Min: 5,
} as const;

export const SMITHY_MAX_SCORE = SMITHY_RULES.strikes * SMITHY_RULES.pointsPerfect;

/** 操作：swing 錘一下；leave 中途離開（回傳 null，不扣次數） */
export type WorkMiniOp = { readonly t: number; readonly kind: 'swing' | 'leave' };

export interface SmithyRun {
    readonly centers: readonly number[];
    /** 已錘的下數 */
    struck: number;
    score: number;
    /** 結束時間（毫秒）；未結束為 null */
    endMs: number | null;
    /** 上一下的時間（毫秒）；沒有為 -Infinity */
    lastSwingMs: number;
}

/** 標記位置 0～1，三角波，t 為遊戲開始後毫秒數 */
export function markerAt(tMs: number): number {
    const phase = ((tMs % SMITHY_RULES.periodMs) + SMITHY_RULES.periodMs) % SMITHY_RULES.periodMs / SMITHY_RULES.periodMs;
    return phase < 0.5 ? phase * 2 : 2 - phase * 2;
}

/** 由種子決定每一下的目標區中心 */
export function smithyCenters(seed: string): number[] {
    const rng = makeRng(`smithy|${seed}`);
    const out: number[] = [];
    const span = SMITHY_RULES.centerMax - SMITHY_RULES.centerMin;
    for (let i = 0; i < SMITHY_RULES.strikes; i++) out.push(SMITHY_RULES.centerMin + span * rng());
    return out;
}

export function createSmithyRun(seed: string): SmithyRun {
    return { centers: smithyCenters(seed), struck: 0, score: 0, endMs: null, lastSwingMs: -Infinity };
}

/** 單下得分：完美 2、擦邊 1、沒敲到 0 */
export function swingPoints(tMs: number, center: number): number {
    const d = Math.abs(markerAt(tMs) - center);
    if (d <= SMITHY_RULES.perfectHalf) return SMITHY_RULES.pointsPerfect;
    if (d <= SMITHY_RULES.goodHalf) return SMITHY_RULES.pointsGood;
    return 0;
}

/** 推進時間：超過上限就結束。已結束則不動。 */
export function tickSmithy(run: SmithyRun, tMs: number): void {
    if (run.endMs !== null) return;
    if (tMs >= SMITHY_RULES.timeLimitMs) run.endMs = SMITHY_RULES.timeLimitMs;
}

/** 錘一下：結束後、間隔太短、超過時間上限都忽略。回傳是否有效。 */
export function swingSmithy(run: SmithyRun, tMs: number): boolean {
    tickSmithy(run, tMs);
    if (run.endMs !== null) return false;
    if (tMs - run.lastSwingMs < SMITHY_RULES.minGapMs) return false;
    run.score += swingPoints(tMs, run.centers[run.struck]);
    run.struck += 1;
    run.lastSwingMs = tMs;
    if (run.struck >= SMITHY_RULES.strikes) run.endMs = tMs;
    return true;
}

export function smithyGrade(score: number): WorkMiniGrade {
    if (score >= SMITHY_RULES.grade2Min) return 2;
    if (score >= SMITHY_RULES.grade1Min) return 1;
    return 0;
}

/**
 * 給定種子與操作序列，回傳結果。
 * 操作依時間排序執行；leave 在遊戲結束前出現就回傳 null；遊戲結束後的操作忽略。
 * 未結束（時間未到、下數未滿）而操作序列跑完，視同滿 30 秒結束。
 */
export function runSmithyRules(seed: string, ops: readonly WorkMiniOp[]): { grade: WorkMiniGrade } | null {
    const run = createSmithyRun(seed);
    const sorted = ops.slice().sort((a, b) => a.t - b.t);
    for (const op of sorted) {
        if (run.endMs !== null) break;
        if (op.kind === 'leave') {
            if (op.t >= SMITHY_RULES.timeLimitMs) continue;
            return null;
        }
        swingSmithy(run, op.t);
    }
    tickSmithy(run, SMITHY_RULES.timeLimitMs);
    return { grade: smithyGrade(run.score) };
}

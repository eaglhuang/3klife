/**
 * 直屏大頭版演出純計算（規格 ③ 段）：給定起點、接觸點、經過時間，算出位置偏移與受擊閃動強度。
 *
 * - 不 import cc、不畫圖；位置單位為 px（偏移量，相對起點）。
 * - 結果只看呼叫端傳入的真實結算（struck 由 DuelExchange.dodged 等真實事件換算）；本檔不算勝負、傷害、兵數。
 * - 時間參照 規格-直屏大頭版視角.md 演出參數表（試玩原值 ms）。
 * - 加速倍率只縮短時間；跳過直接回終點狀態（偏移歸零、phase = done）。
 */

export type BigHeadPhase = 'advance' | 'windup' | 'impact' | 'hold' | 'bounce' | 'done';

/** 各段時間（ms，試玩原值）。來源：規格參數表 advance / clash_windup / clash_impact / clash_hold / bounce。 */
export const BIGHEAD_PHASE_MS = {
    advance: 300,
    windup: 240,
    impact: 85,
    hold: 105,
    bounce: 380,
} as const;

/** 距離（格寬倍數）。holdPush 取自規格（格寬 × 0.04）；其餘規格為「原始碼未定」，為建議值。 */
export const BIGHEAD_DISTANCE_CW = {
    /** 建議值：蓄力前停在接觸點前方的距離 */
    windupGap: 0.5,
    /** 建議值：蓄力時往後拉的距離 */
    windupPull: 0.2,
    /** 規格：clash_hold 格寬 × 0.04（原 2.2 px） */
    holdPush: 0.04,
} as const;

/** 加速倍率範圍（差異表：正式版 1／2／3 倍）。超出範圍者夾回。 */
export const BIGHEAD_SPEED_MIN = 1;
export const BIGHEAD_SPEED_MAX = 3;

const ORDER: ReadonlyArray<Exclude<BigHeadPhase, 'done'>> = ['advance', 'windup', 'impact', 'hold', 'bounce'];

export interface BigHeadMotionPlan {
    /** 起點（px，格位中心換算後） */
    startX: number;
    startY: number;
    /** 接觸點（px）；撞擊時的位置 */
    targetX: number;
    targetY: number;
    /** 本格格寬（px）；距離以格寬倍數換算。非正數時距離視為 0。 */
    cellWidthPx: number;
    /** 加速倍率，預設 1；非有限數或小於 1 視為 1，大於 BIGHEAD_SPEED_MAX 夾為上限。 */
    speed?: number;
    /**
     * 本次是否受擊（由呼叫端以真實結算換算，例如 !DuelExchange.dodged）。
     * false＝閃避或未受擊：位置照走，閃動強度為 0。預設 true。
     */
    struck?: boolean;
}

export interface BigHeadMotionState {
    phase: BigHeadPhase;
    /** 本段進度 0..1（done 為 1） */
    t: number;
    /** 位置偏移（px，相對起點） */
    offsetX: number;
    offsetY: number;
    /** 受擊閃動強度 0..1 */
    flash: number;
    done: boolean;
}

/** 演出總時長（ms，未加速）。 */
export function bigHeadTotalMs(): number {
    return ORDER.reduce((sum, p) => sum + BIGHEAD_PHASE_MS[p], 0);
}

/** 夾住加速倍率：非有限數或 < 1 視為 1；> 3 夾為 3。 */
export function resolveBigHeadSpeed(speed: number | undefined): number {
    if (typeof speed !== 'number' || !Number.isFinite(speed) || speed < BIGHEAD_SPEED_MIN) return BIGHEAD_SPEED_MIN;
    return Math.min(BIGHEAD_SPEED_MAX, speed);
}

/**
 * 依「已縮放時間」（真實經過 ms × 加速倍率）找出所在段與段內進度。
 * 段界點屬於下一段（例如 300 ms 為 windup 的 t=0）；總時長以後為 done。
 */
export function bigHeadPhaseAt(scaledMs: number): { phase: BigHeadPhase; t: number } {
    const ms = Number.isFinite(scaledMs) ? Math.max(0, scaledMs) : 0;
    let acc = 0;
    for (const p of ORDER) {
        const dur = BIGHEAD_PHASE_MS[p];
        if (ms < acc + dur) return { phase: p, t: (ms - acc) / dur };
        acc += dur;
    }
    return { phase: 'done', t: 1 };
}

interface Vec { x: number; y: number }

/** 各段端點（相對起點）：[advance 終, windup 終, impact 終, hold 終, bounce 終] 的順序對應 ORDER。 */
function keyPoints(plan: BigHeadMotionPlan): { start: Vec; pre: Vec; pulled: Vec; hit: Vec; push: Vec } {
    const tx = plan.targetX - plan.startX;
    const ty = plan.targetY - plan.startY;
    const len = Math.hypot(tx, ty);
    const ux = len > 0 ? tx / len : 0;
    const uy = len > 0 ? ty / len : 0;
    const cw = Number.isFinite(plan.cellWidthPx) && plan.cellWidthPx > 0 ? plan.cellWidthPx : 0;
    const gap = BIGHEAD_DISTANCE_CW.windupGap * cw;
    const pull = BIGHEAD_DISTANCE_CW.windupPull * cw;
    const push = BIGHEAD_DISTANCE_CW.holdPush * cw;
    const hit: Vec = { x: tx, y: ty };
    return {
        start: { x: 0, y: 0 },
        pre: { x: tx - ux * gap, y: ty - uy * gap },
        pulled: { x: tx - ux * (gap + pull), y: ty - uy * (gap + pull) },
        hit,
        push: { x: tx + ux * push, y: ty + uy * push },
    };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * 算出某時刻的演出狀態。elapsedMs 為真實經過時間（ms，未加速）。
 * 加速：內部用 elapsedMs × speed 推進，所以加速只縮短總時間。
 */
export function bigHeadMotionAt(plan: BigHeadMotionPlan, elapsedMs: number): BigHeadMotionState {
    const speed = resolveBigHeadSpeed(plan.speed);
    const real = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
    const { phase, t } = bigHeadPhaseAt(real * speed);
    const struck = plan.struck !== false;
    if (phase === 'done') return { phase, t: 1, offsetX: 0, offsetY: 0, flash: 0, done: true };

    const k = keyPoints(plan);
    let from: Vec;
    let to: Vec;
    let flash = 0;
    switch (phase) {
        case 'advance': from = k.start; to = k.pre; break;
        case 'windup': from = k.pre; to = k.pulled; break;
        case 'impact': from = k.pulled; to = k.hit; flash = struck ? 1 : 0; break;
        case 'hold': from = k.hit; to = k.push; flash = struck ? 1 - t : 0; break;
        default: from = k.push; to = k.start; break; // bounce：退回起點
    }
    return {
        phase,
        t,
        offsetX: lerp(from.x, to.x, t),
        offsetY: lerp(from.y, to.y, t),
        flash,
        done: false,
    };
}

/** 跳過：直接回終點狀態（偏移歸零、閃動為 0、phase = done）。 */
export function bigHeadSkipState(): BigHeadMotionState {
    return { phase: 'done', t: 1, offsetX: 0, offsetY: 0, flash: 0, done: true };
}

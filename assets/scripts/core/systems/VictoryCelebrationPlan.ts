// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §3 慶祝演出、實作卡 PROG-2-11577
/**
 * VictoryCelebrationPlan — 勝利結算的彩帶鞭炮與主將勝利姿勢計畫（純邏輯，不依賴 cc，同輸入同輸出）。
 *
 * - planVictoryConfetti：金紅色彩帶落下計畫；動態版全部在 durationSec 內落完，減少動態改為靜態點綴（不位移）。
 * - planVictoryPose：主將姿勢；有 Spine 勝利類動畫就播，否則立繪彈跳＋光暈；減少動態不彈跳。
 * - planVictoryCelebration：總入口，只有玩家勝利才回傳計畫，其餘（敗北、平手、撤退）回 null。
 * 不用亂數，方便測試與截圖重現。
 */

/** 金紅色系（金、深金、正紅、朱紅、暖橙），不新增美術 */
export const VICTORY_CONFETTI_COLORS: readonly string[] = ['#FFD24A', '#E8BE60', '#D84A3A', '#B8281E', '#FF8A3C'];

/** 彩帶總落下時間上限（秒）；規格 1.5～2.5 */
export const VICTORY_CONFETTI_MIN_SEC = 1.5;
export const VICTORY_CONFETTI_MAX_SEC = 2.5;
/** 減少動態時的靜態點綴數（固定，不依機型） */
export const VICTORY_CONFETTI_STATIC_COUNT = 10;

export interface VictoryConfettiConfig {
    confettiCount: { default: number; lowEnd: number; reducedMotion: number };
    durationSec: number;
}

export interface VictoryConfettiSpec {
    /** 起點橫向位置 0～1（面板寬度比例） */
    readonly x: number;
    /** 垂直起點／靜態位置 0～1（0＝最上緣）；動態版固定 0，靜態版散在上緣帶 */
    readonly y: number;
    readonly delay: number;
    readonly fall: number;
    readonly sway: number;
    readonly spin: number;
    readonly colorIndex: number;
    /** 靜態點綴：不位移不轉動 */
    readonly isStatic: boolean;
    /** 形狀：長條或小方片（混搭） */
    readonly shape: 'strip' | 'square';
    /** 片寬、片長（設計解析度像素，812x375 螢幕約 ×0.35）；長條 13～17 × 26～44，方片 18～22 見方 */
    readonly w: number;
    readonly h: number;
    /** 開場爆開片：從 (x, y) 出發向外噴 (burstDx, burstDy)（像素，y 向上為正），再落下 */
    readonly burst: boolean;
    readonly burstDx: number;
    readonly burstDy: number;
}

/** 開場爆開時間點（秒）與噴出歷時（秒） */
export const VICTORY_BURST_DELAY_SEC = 0.2;
export const VICTORY_BURST_SEC = 0.35;
/** 爆開片占比（鞭炮炸開），其餘為一般落下 */
export const VICTORY_BURST_RATIO = 0.33;
/** 爆開起點：標題兩側（橫向比例）與標題高度（由上緣起算的比例） */
export const VICTORY_BURST_ORIGIN_X = 0.22;
export const VICTORY_BURST_ORIGIN_Y = 0.12;
/**
 * 一般落下片的起始延遲基準（秒）：開場 0.4 秒內只有爆開片在標題列附近飛，不讓落下片在 0.3 秒時
 * 掃過左側「主將」等面板標籤（PROG-2-11610）。
 */
export const VICTORY_FALL_DELAY_BASE_SEC = 0.4;

function pieceShape(i: number): { shape: 'strip' | 'square'; w: number; h: number } {
    if (i % 3 === 2) {
        const sz = 18 + (i % 2) * 4;
        return { shape: 'square', w: sz, h: sz };
    }
    return { shape: 'strip', w: 13 + (i % 3) * 2, h: 26 + (i % 4) * 6 };
}

export function clampConfettiDuration(durationSec: number): number {
    if (!Number.isFinite(durationSec)) return VICTORY_CONFETTI_MAX_SEC;
    return Math.min(VICTORY_CONFETTI_MAX_SEC, Math.max(VICTORY_CONFETTI_MIN_SEC, durationSec));
}

/** 本場彩帶粒子數：減少動態用靜態點綴數，否則依機型取 default／lowEnd；至少 0 */
export function resolveConfettiCount(config: VictoryConfettiConfig, reduceMotion: boolean, lowEnd: boolean): number {
    if (reduceMotion) return VICTORY_CONFETTI_STATIC_COUNT;
    const n = lowEnd ? config.confettiCount.lowEnd : config.confettiCount.default;
    return Math.max(0, Math.floor(n));
}

/** 彩帶計畫；每枚的 delay+fall 都不超過 clamp 後的 durationSec。 */
export function planVictoryConfetti(config: VictoryConfettiConfig, reduceMotion: boolean, lowEnd: boolean): VictoryConfettiSpec[] {
    const count = resolveConfettiCount(config, reduceMotion, lowEnd);
    const total = clampConfettiDuration(config.durationSec);
    const specs: VictoryConfettiSpec[] = [];
    const burstCount = reduceMotion ? 0 : Math.floor(count * VICTORY_BURST_RATIO);
    for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        const x = (0.07 + i * 0.618034) % 1;
        const colorIndex = i % VICTORY_CONFETTI_COLORS.length;
        const look = pieceShape(i);
        if (reduceMotion) {
            specs.push({ x, y: 0.04 + (i % 3) * 0.05, delay: 0, fall: 0, sway: 0, spin: 0, colorIndex, isStatic: true, ...look, burst: false, burstDx: 0, burstDy: 0 });
            continue;
        }
        if (i < burstCount) {
            const bDelay = VICTORY_BURST_DELAY_SEC + (i % 3) * 0.02;
            specs.push({
                x: 0.5 + side * VICTORY_BURST_ORIGIN_X,
                y: VICTORY_BURST_ORIGIN_Y,
                delay: bDelay,
                fall: Math.min(1.7 + (i % 3) * 0.15, total - bDelay),
                sway: side * (24 + (i % 4) * 10),
                spin: side * (360 + (i % 3) * 120),
                colorIndex,
                isStatic: false,
                ...look,
                burst: true,
                burstDx: side * (130 + (i % 5) * 55),
                burstDy: 30 + (i % 4) * 30,
            });
            continue;
        }
        const delay = VICTORY_FALL_DELAY_BASE_SEC + (i % 6) * 0.1;
        const fall = Math.min(1.2 + ((i * 3) % 5) * 0.2, total - delay);
        specs.push({
            x,
            y: 0,
            delay,
            fall,
            sway: side * (30 + (i % 4) * 12),
            spin: side * (200 + (i % 3) * 90),
            colorIndex,
            isStatic: false,
            ...look,
            burst: false,
            burstDx: 0,
            burstDy: 0,
        });
    }
    return specs;
}

/** 動態彩帶全部結束的時間（秒）；靜態點綴回 0 */
export function confettiEndSec(specs: readonly VictoryConfettiSpec[]): number {
    let end = 0;
    for (const s of specs) if (!s.isStatic) end = Math.max(end, s.delay + s.fall);
    return end;
}

/** Spine 勝利類動畫名（依優先序）；呼叫端用 findAnimation 之類的查詢挑第一個存在的 */
export const VICTORY_SPINE_ANIMS: readonly string[] = ['victory', 'cheer', 'win', 'celebrate'];

export function pickVictorySpineAnim(has: (name: string) => boolean): string | null {
    for (const name of VICTORY_SPINE_ANIMS) if (has(name)) return name;
    return null;
}

export const VICTORY_POSE_PEAK_SCALE = 1.08;
export const VICTORY_POSE_SEC = 0.4;

export type VictoryPosePlan =
    | { kind: 'spine'; anim: string }
    | { kind: 'bounce'; peakScale: number; sec: number; glow: true }
    | { kind: 'none' };

/** 主將姿勢：減少動態不彈跳；有 Spine 勝利動畫播之；否則立繪彈跳（1→1.08→1，共 0.4 秒）加光暈。 */
export function planVictoryPose(reduceMotion: boolean, spineAnim: string | null): VictoryPosePlan {
    if (reduceMotion) return { kind: 'none' };
    if (spineAnim) return { kind: 'spine', anim: spineAnim };
    return { kind: 'bounce', peakScale: VICTORY_POSE_PEAK_SCALE, sec: VICTORY_POSE_SEC, glow: true };
}

export interface VictoryCelebrationPlan {
    confetti: VictoryConfettiSpec[];
    pose: VictoryPosePlan;
}

/** 只有玩家勝利才有慶祝；敗北、平手、撤退一律 null */
export function planVictoryCelebration(
    isVictory: boolean,
    config: VictoryConfettiConfig,
    reduceMotion: boolean,
    lowEnd: boolean,
    spineAnim: string | null,
): VictoryCelebrationPlan | null {
    if (!isVictory) return null;
    return { confetti: planVictoryConfetti(config, reduceMotion, lowEnd), pose: planVictoryPose(reduceMotion, spineAnim) };
}

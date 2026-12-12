/**
 * ReduceMotionGate.ts — 戰場「減少動態」守則的純函式單一來源（PROG-2-11088）
 *
 * 玩家開「減少動態」時（偏好一律經 loadReduceMotionPref() 讀取，本檔不碰 localStorage）：
 * - 鏡頭震動不震：EffectSystem.playCameraShake／playHitCameraShake 入口把關，
 *   涵蓋出手（playCastRelease）、重擊、部署落地等所有震動呼叫。
 * - 全屏閃光峰值 ×0.4（與 cut-in 入場閃光同值 REDUCE_MOTION_FLASH_SCALE）。
 * - 脈動（縮放呼吸、環境 shader 脈動）停在靜態值。
 */
import { REDUCE_MOTION_FLASH_SCALE } from '../../shared/cutin/cutinCore';

/** 鏡頭震動是否允許。減少動態開啟時一律不震。 */
export function cameraShakeAllowed(reduceMotion: boolean): boolean {
    return !reduceMotion;
}

/** 全屏閃光的透明度峰值：減少動態時 ×0.4，否則原值。 */
export function reduceMotionFlashAlpha(alpha: number, reduceMotion: boolean): number {
    return reduceMotion ? alpha * REDUCE_MOTION_FLASH_SCALE : alpha;
}

/** 減益命中特效（虛弱／恐懼等上身的分組閃光）是否播放：減少動態時整段關掉，不做爆發與餘韻。 */
export function debuffHitFxAllowed(reduceMotion: boolean): boolean {
    return !reduceMotion;
}

/** 脈動振幅：減少動態時歸 0（shader 的 sin 脈動即退化為靜態值）。 */
export function reduceMotionPulseAmp(amp: number, reduceMotion: boolean): number {
    return reduceMotion ? 0 : amp;
}

/** 脈動參數四元組（x, amp, z, w）：減少動態時只把振幅（第 2 分量）歸 0，其餘保留。 */
export function reduceMotionPulseParams(base: readonly [number, number, number, number], reduceMotion: boolean): [number, number, number, number] {
    return [base[0], reduceMotionPulseAmp(base[1], reduceMotion), base[2], base[3]];
}

/** SP 條擊殺回饋計畫：一般為縮放脈動；減少動態時不縮放，改成一次淡亮（透明度 from→1）。 */
export type KillSpPulsePlan = { kind: 'pulse'; scale: number; sec: number } | { kind: 'fadeIn'; from: number; sec: number };

/** SP 條擊殺回饋：減少動態時不做縮放脈動，改為一次淡亮（PROG-2-11096）。 */
export function killSpPulsePlan(scale: number, sec: number, reduceMotion: boolean, fadeFrom = 0.55): KillSpPulsePlan {
    return reduceMotion ? { kind: 'fadeIn', from: fadeFrom, sec } : { kind: 'pulse', scale, sec };
}

/** 受擊抖動振幅：減少動態時歸 0（呼叫端仍照常走完時間軸，只是位移為零，節奏不變）。 */
export function hitShakeAmplitude(amplitudePx: number, reduceMotion: boolean): number {
    return reduceMotion ? 0 : Math.max(0, amplitudePx);
}

/** 受擊擊退距離：減少動態時歸 0（位移屬動態，命中仍由閃白與跳字表達）。 */
export function hitPushPx(pushPx: number, reduceMotion: boolean): number {
    return reduceMotion ? 0 : Math.max(0, pushPx);
}

/** 純裝飾特效（粒子、暗幕、落腳塵、落地碎屑等）是否生成：減少動態時一律不生成。 */
export function decorativeFxEnabled(reduceMotion: boolean): boolean {
    return !reduceMotion;
}

/** 循環／光暈類特效的取樣時間：減少動態時凍結在 frozenT（靜態呈現，時長不變）。 */
export function freezeFxTime(t: number, reduceMotion: boolean, frozenT = 0): number {
    return reduceMotion ? frozenT : t;
}

/** 奧義大字的取樣時間：減少動態時跳過彈出段（不縮放、不位移），直接從持續段開始。 */
export function slamSampleTime(t: number, popSec: number, reduceMotion: boolean): number {
    return reduceMotion ? t + Math.max(0, popSec) : t;
}

/** 小兵死亡倒地後的淡出：減少動態時跳過淡出，躺完停留時間直接回收（武將維持原樣）。 */
export function troopDeathFadeAllowed(isGeneral: boolean, reduceMotion: boolean): boolean {
    return isGeneral || !reduceMotion;
}

/** 特效積木（playBlock）減少動態時的粒子縮放倍率：大型粒子縮小，仍可辨識施放者。 */
export const REDUCE_MOTION_BLOCK_SCALE = 0.6;

/** 特效積木粒子覆寫：減少動態時縮小粒子尺寸、速度與發射量；關閉時原樣回傳（PROG-2-12070）。 */
export function calmBlockOverride<T extends { sizeScale?: number; startSpeed?: number; rateOverTime?: number }>(override: T | undefined, reduceMotion: boolean): T | undefined {
    if (!reduceMotion) return override;
    const o = { ...(override ?? {}) } as T;
    o.sizeScale = (o.sizeScale ?? 1) * REDUCE_MOTION_BLOCK_SCALE;
    if (o.startSpeed !== undefined) o.startSpeed *= REDUCE_MOTION_BLOCK_SCALE;
    if (o.rateOverTime !== undefined) o.rateOverTime *= 0.5;
    return o;
}

/** 一般粒子數量倍率：減少動態時發射量 ×0.5（與特效積木 rateOverTime 同值）。 */
export const REDUCE_MOTION_PARTICLE_COUNT_SCALE = 0.5;

/** 粒子數量：減少動態時減半（四捨五入，至少留 1 顆讓特效仍可辨識）；0 維持 0。 */
export function calmParticleCount(n: number, reduceMotion: boolean): number {
    if (!reduceMotion || n <= 0) return n;
    return Math.max(1, Math.round(n * REDUCE_MOTION_PARTICLE_COUNT_SCALE));
}

/** 入場滑入進度：減少動態時直接定位到終點（1），不滑入；關閉時照原進度。 */
export function slideEnterProgress(progress: number, reduceMotion: boolean): number {
    return reduceMotion ? 1 : progress;
}

/** 單位身上光暈的位移與縮放：減少動態時不飄升、不放大，停在原位靜態淡入淡出（PROG-2-12105）。 */
export function unitGlowMotion(rise: number, reduceMotion: boolean): { rise: number; startScale: number; endScale: number } {
    return reduceMotion ? { rise: 0, startScale: 1, endScale: 1 } : { rise, startScale: 0.85, endScale: 1.15 };
}

/** 戰法閃現（SSR／UR 半身立繪）演出計畫：減少動態時不滑入（直接定位）、暗帶透明度 ×0.4；淡入淡出與文字保留。 */
export function tacticFlashPlan(reduceMotion: boolean, bandAlpha = 150): { slide: boolean; bandAlpha: number } {
    return { slide: !reduceMotion, bandAlpha: Math.round(reduceMotionFlashAlpha(bandAlpha, reduceMotion)) };
}

/** 小兵減少動態時的短淡出秒數（不下沉、不放碎屑），約 0.15 秒（PROG-2-12222）。 */
export const REDUCE_MOTION_TROOP_FADE_SEC = 0.15;

/** 倒地淡出的實際秒數：武將與關閉減少動態沿用原淡出秒數；減少動態的小兵改短淡出（PROG-2-12222）。 */
export function deathFadeSec(isGeneral: boolean, reduceMotion: boolean, fullSec: number): number {
    if (isGeneral || !reduceMotion) return fullSec;
    return Math.min(Math.max(0, fullSec), REDUCE_MOTION_TROOP_FADE_SEC);
}

/**
 * 倒地淡出時的下沉位移（畫面像素，往下為正）：停留段不動，淡出段以 ease-in 線性推到 maxPx 後停住。
 * 減少動態、maxPx≤0 或 dur≤0 時為 0（PROG-2-12222）。
 */
export function deathSinkPx(t: number, hold: number, dur: number, maxPx: number, reduceMotion: boolean): number {
    if (reduceMotion || maxPx <= 0 || dur <= 0) return 0;
    const k = Math.min(1, Math.max(0, (t - Math.max(0, hold)) / dur));
    return maxPx * k * k;
}

/** 倒地淡出下沉的最大距離（畫面像素）。 */
export const DEATH_SINK_PX = 10;

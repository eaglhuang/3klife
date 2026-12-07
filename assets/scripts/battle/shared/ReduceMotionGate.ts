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

/** 脈動振幅：減少動態時歸 0（shader 的 sin 脈動即退化為靜態值）。 */
export function reduceMotionPulseAmp(amp: number, reduceMotion: boolean): number {
    return reduceMotion ? 0 : amp;
}

// @spec-source → 大招前搖「三姿勢殘影橫移」原型（PM 筆記 大招前搖橫移-1217.md）；分鏡時序 Antigravity 2026-12-17 22:50（ux_ult_storyboard）
/**
 * UltWindupTimeline — 大招前搖的時序與殘影透明度（純邏輯，不依賴 cc）。
 *
 * 只給「時間 → 該畫什麼」：壓暗、三姿勢殘影橫移、推近停格、閃白。
 * 不改戰鬥規則：這裡不判斷傷害、不決定是否凍結其他單位（那是演出層，由呼叫端決定）。
 *
 * 時序（同場第一次，毫秒）：
 *   0–150    壓暗定格
 *   150–450  三姿勢依序橫移，殘影透明度 0.25／0.5／0.85
 *   450–750  推近停格（1.0 → 1.15 倍），書法字砸下
 *   750–900  閃白出招
 * 同場第二次起縮成約 600ms（比例縮放）。
 *
 * 開關預設關（ULT_WINDUP_SWITCH.enabled）；未接線前不會被呼叫。
 */

export const ULT_WINDUP_SWITCH = { enabled: false };

export const ULT_WINDUP_FIRST_MS = 900;
export const ULT_WINDUP_REPEAT_MS = 600;
/** 三個姿勢殘影的透明度（依分鏡：先到的淡、最後一張最實） */
export const ULT_WINDUP_GHOST_ALPHA: readonly number[] = [0.25, 0.5, 0.85];
export const ULT_WINDUP_PUSH_SCALE = { from: 1.0, to: 1.15 };

export type UltWindupPhase = 'dim' | 'sweep' | 'push' | 'flash' | 'done';

export interface UltWindupFrame {
    readonly phase: UltWindupPhase;
    /** 壓暗強度 0～1 */
    readonly dim: number;
    /** 目前時間落在哪一個姿勢（sweep 期間 0～2，其他為 -1） */
    readonly poseIndex: number;
    /** 每個姿勢殘影透明度；未開始的姿勢為 0 */
    readonly ghostAlpha: readonly [number, number, number];
    /** 推近倍率 */
    readonly scale: number;
    /** 閃白強度 0～1 */
    readonly flash: number;
}

/** 依是否為同場第幾次施放，取得總長（毫秒） */
export function ultWindupDurationMs(castIndexInBattle: number): number {
    return castIndexInBattle <= 1 ? ULT_WINDUP_FIRST_MS : ULT_WINDUP_REPEAT_MS;
}

/**
 * 算出某一時間點的畫面參數。tMs 超過總長回 done。
 * 第二次起各段按比例縮到總長（0.6 秒）。
 */
export function ultWindupAt(tMs: number, castIndexInBattle: number): UltWindupFrame {
    const total = ultWindupDurationMs(castIndexInBattle);
    const k = total / ULT_WINDUP_FIRST_MS;
    const t = tMs / k;
    const off: readonly [number, number, number, number] = [0, 150, 450, 750];
    const none: UltWindupFrame = { phase: 'done', dim: 0, poseIndex: -1, ghostAlpha: [0, 0, 0], scale: 1, flash: 0 };
    if (tMs < 0) return { ...none, phase: 'dim', dim: 0 };
    if (t >= ULT_WINDUP_FIRST_MS) return none;

    if (t < off[1]) {
        return { phase: 'dim', dim: Math.min(1, t / off[1]), poseIndex: -1, ghostAlpha: [0, 0, 0], scale: 1, flash: 0 };
    }
    if (t < off[2]) {
        const span = off[2] - off[1];
        const p = Math.floor(((t - off[1]) / span) * 3);
        const idx = Math.min(2, p);
        const ghost: [number, number, number] = [0, 0, 0];
        for (let i = 0; i <= idx; i++) ghost[i] = ULT_WINDUP_GHOST_ALPHA[i];
        return { phase: 'sweep', dim: 1, poseIndex: idx, ghostAlpha: ghost, scale: 1, flash: 0 };
    }
    if (t < off[3]) {
        const p = (t - off[2]) / (off[3] - off[2]);
        const scale = ULT_WINDUP_PUSH_SCALE.from + (ULT_WINDUP_PUSH_SCALE.to - ULT_WINDUP_PUSH_SCALE.from) * p;
        return { phase: 'push', dim: 1, poseIndex: 2, ghostAlpha: [0, 0, 0], scale, flash: 0 };
    }
    const p = (t - off[3]) / (ULT_WINDUP_FIRST_MS - off[3]);
    return { phase: 'flash', dim: 1, poseIndex: 2, ghostAlpha: [0, 0, 0], scale: ULT_WINDUP_PUSH_SCALE.to, flash: Math.min(1, p * 2) };
}

/** 我方由左到右掃過，敵方反向 */
export function ultWindupSweepDirection(faction: 'player' | 'enemy'): 1 | -1 {
    return faction === 'player' ? 1 : -1;
}

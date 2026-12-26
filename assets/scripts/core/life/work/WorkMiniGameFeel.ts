/**
 * WorkMiniGameFeel — 打工小遊戲（鐵匠、釣魚共用）的手感純邏輯。
 *
 * 不依賴 cc、不碰存檔、不發錢、不改評等。只回答「這一下要怎麼演」：
 * 連擊數、是否大成功、震動幅度與時長、縮放、停格毫秒、浮字 i18n 鍵、粒子數。
 * 輸入是每一下的判定（perfect／good／miss），由 judgeFromPoints 把 0～2 分轉成判定。
 * 同一組輸入永遠得到同一組輸出（沒有隨機），方便測試與回放。
 *
 * 連擊規則：完美 +1；擦邊保持不變；沒敲到歸零。
 * 大成功：完美且連擊數為 BIG_SUCCESS_EVERY 的倍數（預設每 3 連完美一次）。
 */

export type WorkFeelJudge = 'perfect' | 'good' | 'miss';

export interface WorkFeelState {
    /** 目前連擊數（連續完美的下數） */
    readonly combo: number;
}

export interface WorkFeelCue {
    readonly judge: WorkFeelJudge;
    /** 這一下判定後的連擊數 */
    readonly combo: number;
    /** 是否大成功（完美且連擊達到倍數） */
    readonly bigSuccess: boolean;
    /** 震動幅度（像素，畫面位移的最大值） */
    readonly shakePx: number;
    /** 震動時長（毫秒，之後線性衰減到 0） */
    readonly shakeMs: number;
    /** 錘子／標記的縮放峰值（1 為原大小） */
    readonly scale: number;
    /** 停格毫秒（打擊瞬間凍結畫面的時間，0 為不停格） */
    readonly hitStopMs: number;
    /** 浮字 i18n 鍵（判定或大成功文字） */
    readonly floatTextKey: string;
    /** 連擊提示（連擊 ≥ COMBO_SHOW_MIN 才有）；arg 為連擊數 */
    readonly comboText: { readonly key: string; readonly arg: number } | null;
    /** 粒子數（火星飛濺） */
    readonly particles: number;
}

export interface WorkFeelResult {
    readonly state: WorkFeelState;
    readonly cue: WorkFeelCue;
}

/** 每 N 連完美觸發一次大成功 */
export const BIG_SUCCESS_EVERY = 3;
/** 連擊達到此數才顯示連擊提示 */
export const COMBO_SHOW_MIN = 2;

/** 各判定的基本演出參數；大成功在此之上加 BIG_BONUS */
export const WORK_FEEL_PARAMS = {
    perfect: { shakePx: 12, shakeMs: 180, scale: 1.25, hitStopMs: 80, particles: 18, floatTextKey: 'work.mini.feel.perfect' },
    good: { shakePx: 5, shakeMs: 100, scale: 1.1, hitStopMs: 40, particles: 6, floatTextKey: 'work.mini.feel.good' },
    miss: { shakePx: 2, shakeMs: 60, scale: 0.95, hitStopMs: 0, particles: 0, floatTextKey: 'work.mini.feel.miss' },
} as const;

/** 大成功額外加成 */
export const WORK_FEEL_BIG_BONUS = {
    shakePx: 8,
    shakeMs: 120,
    scale: 0.15,
    hitStopMs: 60,
    particles: 24,
    floatTextKey: 'work.mini.feel.big',
} as const;

export const WORK_FEEL_COMBO_KEY = 'work.mini.feel.combo';

/** 0～2 分轉判定：2 分 perfect、1 分 good、其餘 miss（鐵匠與釣魚的得分都是 2／1／0） */
export function judgeFromPoints(points: number): WorkFeelJudge {
    if (points >= 2) return 'perfect';
    if (points >= 1) return 'good';
    return 'miss';
}

export function createWorkFeelState(): WorkFeelState {
    return { combo: 0 };
}

/** 推進一下：不改動傳入的 state，回傳新 state 與本下的演出 cue */
export function stepWorkFeel(state: WorkFeelState, judge: WorkFeelJudge): WorkFeelResult {
    let combo = state.combo;
    if (judge === 'perfect') combo += 1;
    else if (judge === 'miss') combo = 0;

    const bigSuccess = judge === 'perfect' && combo > 0 && combo % BIG_SUCCESS_EVERY === 0;
    const base = WORK_FEEL_PARAMS[judge];

    let shakePx: number = base.shakePx;
    let shakeMs: number = base.shakeMs;
    let scale: number = base.scale;
    let hitStopMs: number = base.hitStopMs;
    let particles: number = base.particles;
    let floatTextKey: string = base.floatTextKey;
    if (bigSuccess) {
        shakePx += WORK_FEEL_BIG_BONUS.shakePx;
        shakeMs += WORK_FEEL_BIG_BONUS.shakeMs;
        scale += WORK_FEEL_BIG_BONUS.scale;
        hitStopMs += WORK_FEEL_BIG_BONUS.hitStopMs;
        particles += WORK_FEEL_BIG_BONUS.particles;
        floatTextKey = WORK_FEEL_BIG_BONUS.floatTextKey;
    }

    const comboText = combo >= COMBO_SHOW_MIN ? { key: WORK_FEEL_COMBO_KEY, arg: combo } : null;

    return {
        state: { combo },
        cue: {
            judge,
            combo,
            bigSuccess,
            shakePx,
            shakeMs,
            scale: Math.round(scale * 100) / 100,
            hitStopMs,
            floatTextKey,
            comboText,
            particles,
        },
    };
}

/**
 * WorkMiniGameFx — 打工小遊戲音效與震動的事件對應（純邏輯，不依賴 cc）。
 *
 * 事件名：success（成功）、bigSuccess（大成功）、miss（失誤）、combo（連擊）。
 * workFxEvents(cue) 把一下的手感判定轉成要響的事件（同一下最多兩個：成功或大成功或失誤，外加連擊）。
 * 音效 key 對應 assets/resources/data/ui-audio.json（clip 留空＝靜默，目前沒有專屬音檔）。
 * 震動樣式（毫秒或交替的停與振）；裝置不支援時由 ui/life/work/WorkMiniGameFx.ts 安靜略過。
 */

export type WorkFxEvent = 'success' | 'bigSuccess' | 'miss' | 'combo';

/** 最小輸入：WorkFeelCue 的子集（不依賴 WorkMiniGameFeel 的型別，方便測試） */
export interface WorkFxCueLike {
    readonly judge: 'perfect' | 'good' | 'miss';
    readonly bigSuccess: boolean;
    readonly comboText: { readonly key: string; readonly arg: number } | null;
}

/** 事件 → ui-audio.json 的音效 key */
export const WORK_FX_SFX_KEY: Readonly<Record<WorkFxEvent, string>> = {
    success: 'work.mini.success',
    bigSuccess: 'work.mini.big',
    miss: 'work.mini.miss',
    combo: 'work.mini.combo',
};

/** 事件 → 震動樣式（毫秒；陣列為振、停、振…） */
export const WORK_FX_VIBRATE: Readonly<Record<WorkFxEvent, number | readonly number[]>> = {
    success: 12,
    bigSuccess: [20, 40, 20],
    miss: 30,
    combo: 8,
};

/** 一下判定要響的事件（順序：主判定在前、連擊在後） */
export function workFxEvents(cue: WorkFxCueLike): WorkFxEvent[] {
    const out: WorkFxEvent[] = [];
    if (cue.judge === 'miss') out.push('miss');
    else if (cue.bigSuccess) out.push('bigSuccess');
    else out.push('success');
    if (cue.judge !== 'miss' && cue.comboText) out.push('combo');
    return out;
}

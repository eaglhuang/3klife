/**
 * WorkMiniGameFx — 打工小遊戲音效與震動的單一介面（依事件名）。
 *
 * 呼叫：playWorkFx('success' | 'bigSuccess' | 'miss' | 'combo')，或 playWorkFxForCue(cue) 一次依判定播完。
 * 音效：走既有的 services().audio.playUiSfx（AudioSystem 統一處理靜音與節流）；key 登記在 ui-audio.json，clip 留空即靜默。
 * 震動：用瀏覽器的 navigator.vibrate；裝置或環境不支援（無 navigator、無 vibrate）時安靜略過，不丟例外。
 * 事件與樣式的對應在 core/life/work/WorkMiniGameFx.ts。
 */
import { services } from '../../../core/managers/ServiceLoader';
import {
    WORK_FX_SFX_KEY, WORK_FX_VIBRATE, workFxEvents, type WorkFxCueLike, type WorkFxEvent,
} from '../../../core/life/work/WorkMiniGameFx';

function vibrate(pattern: number | readonly number[]): void {
    try {
        const nav = (globalThis as { navigator?: { vibrate?: (p: number | number[]) => boolean } }).navigator;
        if (nav && typeof nav.vibrate === 'function') nav.vibrate(Array.isArray(pattern) ? [...pattern] : pattern as number);
    } catch {
        /* 不支援或被擋：安靜略過 */
    }
}

/** 播一個事件的音效與震動 */
export function playWorkFx(event: WorkFxEvent): void {
    try {
        services().audio.playUiSfx(WORK_FX_SFX_KEY[event]);
    } catch {
        /* 音效失敗不影響遊戲 */
    }
    vibrate(WORK_FX_VIBRATE[event]);
}

/** 依一下的判定播對應事件（成功／大成功／失誤，外加連擊） */
export function playWorkFxForCue(cue: WorkFxCueLike): void {
    for (const ev of workFxEvents(cue)) playWorkFx(ev);
}

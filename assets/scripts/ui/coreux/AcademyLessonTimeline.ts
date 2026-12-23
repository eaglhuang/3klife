// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）
/**
 * AcademyLessonTimeline — 上課演出的時間軸與控制器（純函式／純邏輯，不依賴 cc）。
 * 1 倍速總長 LESSON_SCENE_MS：0～400 蓄勢爆發、400～900 切場景入場、900～2400 動作三次並噴數字、2400～2800 結算條。
 */
import { LESSON_SCENE_MS } from './AcademyMobileTypes';

export const LESSON_BURST_END_MS = 400;
export const LESSON_ENTER_END_MS = 900;
export const LESSON_ACT_END_MS = 2400;
export const LESSON_ACT_COUNT = 3;
/** 噴出數字從出現到飛進結算條的單顆時間 */
export const LESSON_CHUNK_LIFE_MS = 700;
/** 數字出現的時間窗（演出時間，毫秒）：在動作段前半依序噴出，確保 2400 前全部飛完 */
export const LESSON_CHUNK_WINDOW_MS = 800;

export type LessonPhaseName = 'burst' | 'enter' | 'act' | 'settle' | 'done';

export interface LessonPhaseState {
    phase: LessonPhaseName;
    /** 該階段內進度 0～1 */
    t: number;
    /** 全程進度 0～1 */
    total: number;
    /** 蓄勢爆發閃光進度 0～1；沒有 burst 或不在 0～400 為 -1 */
    burstT: number;
    /** 目前第幾次動作（0..2），不在動作段為 -1 */
    actIndex: number;
    /** 該次動作內進度 0～1 */
    actT: number;
}

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** 演出時間（毫秒，已含倍速）對應的階段狀態 */
export function lessonPhaseAt(sceneMs: number, hasBurst: boolean): LessonPhaseState {
    const ms = Number.isFinite(sceneMs) ? Math.max(0, sceneMs) : 0;
    const total = clamp01(ms / LESSON_SCENE_MS);
    let phase: LessonPhaseName;
    let t: number;
    if (ms < LESSON_BURST_END_MS) { phase = 'burst'; t = ms / LESSON_BURST_END_MS; }
    else if (ms < LESSON_ENTER_END_MS) { phase = 'enter'; t = (ms - LESSON_BURST_END_MS) / (LESSON_ENTER_END_MS - LESSON_BURST_END_MS); }
    else if (ms < LESSON_ACT_END_MS) { phase = 'act'; t = (ms - LESSON_ENTER_END_MS) / (LESSON_ACT_END_MS - LESSON_ENTER_END_MS); }
    else if (ms < LESSON_SCENE_MS) { phase = 'settle'; t = (ms - LESSON_ACT_END_MS) / (LESSON_SCENE_MS - LESSON_ACT_END_MS); }
    else { phase = 'done'; t = 1; }
    let actIndex = -1;
    let actT = 0;
    if (phase === 'act') {
        const x = t * LESSON_ACT_COUNT;
        actIndex = Math.min(LESSON_ACT_COUNT - 1, Math.floor(x));
        actT = x - actIndex;
    }
    return { phase, t: clamp01(t), total, burstT: hasBurst && phase === 'burst' ? clamp01(t) : -1, actIndex, actT: clamp01(actT) };
}

export type LessonChunkPhase = 'wait' | 'rise' | 'fly' | 'gone';

export interface LessonChunkState {
    phase: LessonChunkPhase;
    /** 階段內進度 0～1 */
    t: number;
}

/** 第 index 顆（共 count 顆）數字的出現時間（演出毫秒） */
export function lessonChunkStartMs(index: number, count: number): number {
    if (count <= 1) return LESSON_ENTER_END_MS;
    return LESSON_ENTER_END_MS + (index / (count - 1)) * LESSON_CHUNK_WINDOW_MS;
}

/** 第 index 顆數字在演出時間 sceneMs 的狀態：前半往上噴，後半飛進結算條 */
export function lessonChunkAt(sceneMs: number, index: number, count: number): LessonChunkState {
    const local = sceneMs - lessonChunkStartMs(index, count);
    if (local < 0) return { phase: 'wait', t: 0 };
    if (local >= LESSON_CHUNK_LIFE_MS) return { phase: 'gone', t: 1 };
    const half = LESSON_CHUNK_LIFE_MS / 2;
    if (local < half) return { phase: 'rise', t: local / half };
    return { phase: 'fly', t: (local - half) / half };
}

/** 到演出時間 sceneMs 為止已飛進結算條的數字總和（values 為各顆數值） */
export function lessonArrivedSum(sceneMs: number, values: readonly number[]): number {
    let s = 0;
    for (let i = 0; i < values.length; i++) if (lessonChunkAt(sceneMs, i, values.length).phase === 'gone') s += values[i];
    return s;
}

/**
 * 演出時鐘：推進時間、倍速、跳過、銷毀；onDone 最多呼叫一次，dispose 後不再回呼。
 */
export class LessonClock {
    private _ms = 0;
    private _speed = 1;
    private _done = false;
    private _disposed = false;

    constructor(private readonly _onDone: () => void) {}

    get sceneMs(): number { return this._ms; }
    get speed(): number { return this._speed; }
    get finished(): boolean { return this._done; }
    get disposed(): boolean { return this._disposed; }

    setSpeed(speed: number): void {
        this._speed = speed >= 2 ? 2 : 1;
    }

    /** 推進真實經過的毫秒；回傳是否仍在進行 */
    advance(realDtMs: number): boolean {
        if (this._disposed || this._done) return false;
        const dt = Number.isFinite(realDtMs) ? Math.max(0, realDtMs) : 0;
        this._ms = Math.min(LESSON_SCENE_MS, this._ms + dt * this._speed);
        if (this._ms >= LESSON_SCENE_MS) this._finish();
        return !this._done;
    }

    skip(): void {
        if (this._disposed || this._done) return;
        this._ms = LESSON_SCENE_MS;
        this._finish();
    }

    dispose(): void {
        this._disposed = true;
    }

    private _finish(): void {
        if (this._done || this._disposed) return;
        this._done = true;
        this._onDone();
    }
}

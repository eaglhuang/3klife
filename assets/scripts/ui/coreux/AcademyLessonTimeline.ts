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
export const LESSON_CHUNK_LIFE_MS = 1000;
/** 單顆數字出現後停在空中的時間（毫秒，至少 0.8 秒才開始飛） */
export const LESSON_CHUNK_RISE_MS = 800;
/** 數字出現的時間窗（演出時間，毫秒）：在動作段前半依序噴出，確保 2400 前全部飛完 */
export const LESSON_CHUNK_WINDOW_MS = 500;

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
    if (local < LESSON_CHUNK_RISE_MS) return { phase: 'rise', t: local / LESSON_CHUNK_RISE_MS };
    return { phase: 'fly', t: (local - LESSON_CHUNK_RISE_MS) / (LESSON_CHUNK_LIFE_MS - LESSON_CHUNK_RISE_MS) };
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

// ── 爆竹／煙火粒子（純計算；畫法集中在場景的 drawLessonParticles，方便日後換正式貼圖）──

/** 同時存在的粒子上限（與「+數字」節點分開計） */
export const LESSON_MAX_PARTICLES = 120;
const FUSE_SPARKS = 8;
const PAPER_PER_HEAD = 28;
const FIREWORK_RAYS = 18;
const PAPER_LIFE_MS = 1000;
const FIREWORK_LIFE_MS = 800;
const FIREWORK_START_MS = [600, 850];

export interface LessonPoint { x: number; y: number }

export interface LessonParticle {
    kind: 'spark' | 'paper' | 'firework';
    x: number;
    y: number;
    size: number;
    /** 弧度 */
    angle: number;
    /** 色票索引（由畫圖函式決定實際顏色） */
    color: number;
    /** 0～1 */
    alpha: number;
}

/** 固定的偽亂數 0～1（同一顆粒子每幀軌跡一致） */
function noise(i: number): number {
    const v = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
    return v - Math.floor(v);
}

/**
 * 演出時間 sceneMs 的全部粒子。heads＝蓄勢爆發陪練的頭部位置（最多取 3 個），沒有就沒有任何粒子；
 * sky＝煙花綻放點（最多取 2 個）。0～400 引信火花；400 起紅紙屑飛散；600 起煙花。
 */
export function lessonParticlesAt(sceneMs: number, heads: readonly LessonPoint[], sky: readonly LessonPoint[]): LessonParticle[] {
    const out: LessonParticle[] = [];
    const hs = heads.slice(0, 3);
    if (hs.length === 0) return out;
    if (sceneMs >= 0 && sceneMs < LESSON_BURST_END_MS) {
        hs.forEach((p, h) => {
            for (let i = 0; i < FUSE_SPARKS; i++) {
                const t = (sceneMs / 220 + i / FUSE_SPARKS) % 1;
                const a = (i / FUSE_SPARKS) * Math.PI * 2 + h;
                out.push({ kind: 'spark', x: p.x + Math.cos(a) * 26 * t, y: p.y + Math.sin(a) * 26 * t, size: 6 * (1 - t) + 2, angle: a, color: i % 2, alpha: 1 - t * 0.5 });
            }
        });
    }
    const paperT = (sceneMs - LESSON_BURST_END_MS) / PAPER_LIFE_MS;
    if (paperT >= 0 && paperT < 1) {
        const sec = (paperT * PAPER_LIFE_MS) / 1000;
        hs.forEach((p, h) => {
            for (let i = 0; i < PAPER_PER_HEAD; i++) {
                const k = h * 100 + i;
                const a = noise(k) * Math.PI * 2;
                const v = 120 + noise(k + 1) * 260;
                out.push({
                    kind: 'paper',
                    x: p.x + Math.cos(a) * v * sec,
                    y: p.y + Math.sin(a) * v * sec + 140 * sec - 420 * sec * sec,
                    size: 8 + noise(k + 2) * 8,
                    angle: a + sec * (4 + noise(k + 3) * 6),
                    color: i % 4,
                    alpha: paperT < 0.7 ? 1 : (1 - paperT) / 0.3,
                });
            }
        });
    }
    sky.slice(0, 2).forEach((p, f) => {
        const t = (sceneMs - FIREWORK_START_MS[f]) / FIREWORK_LIFE_MS;
        if (t < 0 || t >= 1) return;
        const r = 130 * (1 - (1 - t) * (1 - t));
        for (let i = 0; i < FIREWORK_RAYS; i++) {
            const a = (i / FIREWORK_RAYS) * Math.PI * 2;
            out.push({ kind: 'firework', x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r - 60 * t * t, size: 7 * (1 - t) + 2, angle: a, color: f, alpha: 1 - t });
        }
    });
    return out.slice(0, LESSON_MAX_PARTICLES);
}

/** 天上彩虹光弧的透明度：蓄勢爆發陪練 3 人以上才有，1400 起柔和淡入 */
export function lessonRainbowAlpha(sceneMs: number, burstCount: number): number {
    return burstCount >= 3 ? clamp01((sceneMs - 1400) / 500) : 0;
}

// ── 飄字（+N）的字寬夾限與同時段錯開（純計算；場景只負責把結果套到節點）──

/** 粗體數字與加號的字寬估算：每字約 0.62 em（偏大，寧可多留空） */
export const LESSON_FLOAT_CHAR_EM = 0.62;
/** 飄字放大的最大倍率（規劃用，蓋過出現時的彈跳與縮放） */
export const LESSON_FLOAT_PEAK = 1.35;

/** 飄字的半寬（畫面單位）：chars 個字、字級 size、總縮放 scale；outline 為描邊寬（左右各加一次） */
export function lessonFloatHalfWidth(chars: number, size: number, scale: number, outline: number): number {
    return (Math.max(0, chars) * size * LESSON_FLOAT_CHAR_EM * scale) / 2 + outline * scale;
}

/** 中心 x 夾進 [-halfScreen + margin, halfScreen - margin]，並計入字寬的一半；字寬放不下時置中 */
export function clampFloatX(x: number, halfW: number, halfScreen: number, margin: number): number {
    const lim = Math.max(0, halfScreen - margin - halfW);
    return x < -lim ? -lim : x > lim ? lim : x;
}

export interface LessonFloatBox {
    /** 出現時間（演出毫秒） */
    startMs: number;
    /** 出現位置（畫面單位，未夾限） */
    x: number;
    y: number;
    /** 最大放大時的半寬與半高 */
    halfW: number;
    halfH: number;
}

export interface LessonFloatSpot { x: number; y: number }

export interface LessonFloatOpts {
    /** 畫面半寬，與夾限邊距 */
    halfScreen: number;
    margin: number;
    /** 車道間距（x）與列距（y） */
    stepX: number;
    stepY: number;
    /** 出現時間差在此毫秒內視為同時段 */
    overlapMs: number;
}

const FLOAT_LANE_ORDER = [0, -1, 1, -2, 2, -3, 3];
const FLOAT_ROW_ORDER = [0, 1, -1, 2, -2];
const FLOAT_GAP = 4;

/**
 * 同時段的飄字錯開：依出現順序為每顆挑一個位置（先試同一列的左右車道，再試上下列），
 * 與同時段已排好的字框不重疊；全部排不下就取重疊最少者。每個位置的 x 都已夾進畫面。
 */
export function placeLessonFloats(boxes: readonly LessonFloatBox[], opts: LessonFloatOpts): LessonFloatSpot[] {
    const placed: { startMs: number; x: number; y: number; halfW: number; halfH: number }[] = [];
    const out: LessonFloatSpot[] = [];
    for (const b of boxes) {
        let best: LessonFloatSpot = { x: clampFloatX(b.x, b.halfW, opts.halfScreen, opts.margin), y: b.y };
        let bestHit = Infinity;
        let found = false;
        for (const r of FLOAT_ROW_ORDER) {
            for (const k of FLOAT_LANE_ORDER) {
                const x = clampFloatX(b.x + k * opts.stepX, b.halfW, opts.halfScreen, opts.margin);
                const y = b.y + r * opts.stepY;
                let hit = 0;
                for (const p of placed) {
                    if (Math.abs(p.startMs - b.startMs) >= opts.overlapMs) continue;
                    if (Math.abs(x - p.x) < b.halfW + p.halfW + FLOAT_GAP && Math.abs(y - p.y) < b.halfH + p.halfH + FLOAT_GAP) hit++;
                }
                if (hit === 0) { best = { x, y }; found = true; break; }
                if (hit < bestHit) { bestHit = hit; best = { x, y }; }
            }
            if (found) break;
        }
        placed.push({ startMs: b.startMs, x: best.x, y: best.y, halfW: b.halfW, halfH: b.halfH });
        out.push(best);
    }
    return out;
}

/** 上課演出的版面：直拿是上下排（人物在中、成果卡在下），橫拿是左右排（人物在左、成果卡與按鈕在右） */
export interface LessonStageLayout {
    /** 文字列與按鈕的放大倍率（手機邏輯尺寸 → 蓋層設計尺寸） */
    u: number;
    /** 成果卡與兩顆按鈕的中心 x、按鈕與成果卡中心 y */
    barX: number;
    btnY: number;
    barY: number;
    speedX: number;
    skipX: number;
    /** 人物腳底線與身高 */
    groundY: number;
    studentH: number;
    mentorH: number;
    /** 人物中心 x 占畫面寬的比例 */
    studentFrac: number;
    mentorFracs: number[];
    /** 蓄勢／失手字牌與彩虹弧的中心 x、弧半徑 */
    badgeX: number;
    arcR: number;
}

export function lessonStageLayout(
    W: number, H: number, inset: { left: number; right: number; top: number; bottom: number },
    o: { barW: (viewW: number) => number; barH: number; btnW: number; btnH: number; mentors: number },
): LessonStageLayout {
    const wide = W > H;
    const u = wide ? Math.max(1, H / 375) : Math.max(1, Math.min(W / 390, H / 720));
    const centerX = (inset.left - inset.right) / 2;
    const btnY = -H / 2 + inset.bottom + (12 + o.btnH / 2) * u;
    const barY = btnY + (o.btnH / 2 + (wide ? 8 : 12) + o.barH / 2) * u;
    const many = o.mentors;
    if (!wide) {
        return {
            u, barX: centerX, btnY, barY,
            speedX: -W / 2 + inset.left + (12 + o.btnW / 2) * u,
            skipX: W / 2 - inset.right - (12 + o.btnW / 2) * u,
            groundY: Math.max(-H * 0.12, barY + (o.barH / 2 + 12) * u),
            studentH: H * 0.42, mentorH: H * (many <= 1 ? 0.37 : 0.32),
            studentFrac: many > 0 ? 0.36 : 0.5,
            mentorFracs: many === 1 ? [0.6] : many === 2 ? [0.6, 0.74] : [0.6, 0.72, 0.84],
            badgeX: centerX, arcR: W * 0.46,
        };
    }
    const barW = o.barW((W - inset.left - inset.right) / u);
    const barX = Math.min(centerX + W / 4, W / 2 - inset.right - (barW / 2 + 8) * u);
    return {
        u, barX, btnY, barY,
        speedX: barX - (o.btnW / 2 + 6) * u,
        skipX: barX + (o.btnW / 2 + 6) * u,
        groundY: -H / 2 + inset.bottom + 16 * u,
        studentH: H * 0.5, mentorH: H * (many <= 1 ? 0.43 : 0.36),
        studentFrac: many > 0 ? 0.17 : 0.25,
        mentorFracs: many === 1 ? [0.32] : many === 2 ? [0.29, 0.38] : [0.27, 0.34, 0.41],
        badgeX: -W / 4, arcR: H * 0.6,
    };
}

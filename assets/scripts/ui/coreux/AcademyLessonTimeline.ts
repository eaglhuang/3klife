// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）
/**
 * AcademyLessonTimeline — 上課演出的時間軸與控制器（純函式／純邏輯，不依賴 cc）。
 * 1 倍速總長 LESSON_SCENE_MS：0～400 站定、400～900 切場景入場、900～2400 動作三次並噴數字、2400～2800 結算條。
 * 爆發三段演出另在 AcademyBurstTimeline。
 */
import { LESSON_SCENE_MS } from './AcademyMobileTypes';

export const LESSON_READY_END_MS = 400;
export const LESSON_ENTER_END_MS = 900;
export const LESSON_ACT_END_MS = 2400;
export const LESSON_ACT_COUNT = 3;
/** 噴出數字從出現到飛進結算條的單顆時間 */
export const LESSON_CHUNK_LIFE_MS = 1000;
/** 單顆數字出現後停在空中的時間（毫秒，至少 0.8 秒才開始飛） */
export const LESSON_CHUNK_RISE_MS = 800;
/** 數字出現的時間窗（演出時間，毫秒）：在動作段前半依序噴出，確保 2400 前全部飛完 */
export const LESSON_CHUNK_WINDOW_MS = 500;

export type LessonPhaseName = 'ready' | 'enter' | 'act' | 'settle' | 'done';

export interface LessonPhaseState {
    phase: LessonPhaseName;
    /** 該階段內進度 0～1 */
    t: number;
    /** 全程進度 0～1 */
    total: number;
    /** 目前第幾次動作（0..2），不在動作段為 -1 */
    actIndex: number;
    /** 該次動作內進度 0～1 */
    actT: number;
}

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** 演出時間（毫秒，已含倍速）對應的階段狀態 */
export function lessonPhaseAt(sceneMs: number): LessonPhaseState {
    const ms = Number.isFinite(sceneMs) ? Math.max(0, sceneMs) : 0;
    const total = clamp01(ms / LESSON_SCENE_MS);
    let phase: LessonPhaseName;
    let t: number;
    if (ms < LESSON_READY_END_MS) { phase = 'ready'; t = ms / LESSON_READY_END_MS; }
    else if (ms < LESSON_ENTER_END_MS) { phase = 'enter'; t = (ms - LESSON_READY_END_MS) / (LESSON_ENTER_END_MS - LESSON_READY_END_MS); }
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
    return { phase, t: clamp01(t), total, actIndex, actT: clamp01(actT) };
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

    constructor(private readonly _onDone: () => void, private readonly _endMs: number = LESSON_SCENE_MS) {}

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
        this._ms = Math.min(this._endMs, this._ms + dt * this._speed);
        if (this._ms >= this._endMs) this._finish();
        return !this._done;
    }

    skip(): void {
        if (this._disposed || this._done) return;
        this._ms = this._endMs;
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

/** 直拿陪練最多畫幾位、橫拿最多幾位 */
export const LESSON_PORTRAIT_MAX_MENTORS = 5;
export const LESSON_WIDE_MAX_MENTORS = 3;
/** 直拿每排幾個人 */
export const LESSON_GRID_COLUMNS = 3;
/** 格內身高對格寬的倍率上限 */
const LESSON_CELL_ASPECT = 1.9;

/** 一個人物的站位：腳底中心 (x, y)、身高 h、圖最寬 maxW */
export interface LessonActorSpot { x: number; y: number; h: number; maxW: number }

/**
 * 直拿格狀排位（第 0 個是學員，之後依序是陪練）：每排最多 LESSON_GRID_COLUMNS 個、各佔一格互不重疊，
 * 學員在上排最左（頭上泡泡不壓到別人）。腳底線盡量停在 preferY，上面放不下就往下挪到 lowestY，再放不下才縮身高。
 */
export function lessonPortraitGrid(o: {
    left: number; right: number; count: number; lowestY: number; preferY: number; topY: number; maxH: number; gap: number;
}): LessonActorSpot[] {
    const count = Math.max(1, Math.min(LESSON_PORTRAIT_MAX_MENTORS + 1, Math.floor(o.count)));
    const cols = Math.min(LESSON_GRID_COLUMNS, count);
    const rows = Math.ceil(count / LESSON_GRID_COLUMNS);
    const cellW = (o.right - o.left) / cols;
    const maxW = cellW - o.gap;
    const fit = (o.topY - o.lowestY - o.gap * (rows - 1)) / rows;
    const h = Math.max(1, Math.min(o.maxH, count > 1 ? maxW * LESSON_CELL_ASPECT : o.maxH, fit));
    const total = h * rows + o.gap * (rows - 1);
    const baseY = Math.max(o.lowestY, Math.min(o.preferY, o.topY - total));
    return Array.from({ length: count }, (_, i) => ({
        x: o.left + cellW * ((i % LESSON_GRID_COLUMNS) + 0.5),
        y: baseY + (rows - 1 - Math.floor(i / LESSON_GRID_COLUMNS)) * (h + o.gap),
        h, maxW,
    }));
}

/** 橫拿一格的高寬比上限 */
const WIDE_ACTOR_ASPECT = 1.6;

/** 上課演出的版面：直拿是上下排（人物在中、結算條在下），橫拿是左右排（人物在左、友情彈字與結算條在右）；兩種都是左下加速、右下跳過 */
export interface LessonStageLayout {
    /** 文字列與按鈕的放大倍率（手機邏輯尺寸 → 蓋層設計尺寸） */
    u: number;
    /** 結算條與兩顆按鈕的中心 x、按鈕與結算條中心 y */
    barX: number;
    btnY: number;
    barY: number;
    speedX: number;
    skipX: number;
    /** 最前排的腳底線 */
    groundY: number;
    /** 站位：第 0 個是學員，之後是陪練 */
    actors: LessonActorSpot[];
    /** 失手字牌的中心 x */
    badgeX: number;
    /** 橫拿「+N 友情」彈字的起點（結算條上方）；直拿沒給＝跟著學員頭頂 */
    friend?: { x: number; y: number };
}

export function lessonStageLayout(
    W: number, H: number, inset: { left: number; right: number; top: number; bottom: number },
    o: { barW: (viewW: number) => number; barH: number; btnW: number; btnH: number; mentors: number; headroom: number },
): LessonStageLayout {
    const wide = W > H;
    const u = wide ? Math.max(1, H / 375) : Math.max(1, Math.min(W / 390, H / 720));
    const centerX = (inset.left - inset.right) / 2;
    const btnY = -H / 2 + inset.bottom + (12 + o.btnH / 2) * u;
    const barLow = btnY + (o.btnH / 2 + (wide ? 8 : 12) + o.barH / 2) * u;
    // 橫拿的結算條停在畫面中段偏下（分鏡格 2），矮畫面退到按鈕上方
    const barY = wide ? Math.max(barLow, -H * 0.05) : barLow;
    const speedX = -W / 2 + inset.left + (12 + o.btnW / 2) * u;
    const skipX = W / 2 - inset.right - (12 + o.btnW / 2) * u;
    const many = Math.max(0, Math.min(wide ? LESSON_WIDE_MAX_MENTORS : LESSON_PORTRAIT_MAX_MENTORS, o.mentors));
    if (!wide) {
        const lowestY = barY + (o.barH / 2 + 12) * u;
        const actors = lessonPortraitGrid({
            left: -W / 2 + inset.left + 12 * u, right: W / 2 - inset.right - 12 * u, count: many + 1,
            lowestY, preferY: Math.max(-H * 0.12, lowestY), topY: H / 2 - inset.top - o.headroom * u,
            maxH: H * 0.42, gap: 8 * u,
        });
        return {
            u, barX: centerX, btnY, barY, speedX, skipX,
            groundY: Math.min(...actors.map((a) => a.y)), actors, badgeX: centerX,
            // 友情彈字固定在結算條上緣，不跟能力飄字疊在一起
            friend: { x: centerX, y: barY + (o.barH / 2 + 34) * u },
        };
    }
    const barW = o.barW((W - inset.left - inset.right) / u);
    const barX = Math.min(centerX + W / 4, W / 2 - inset.right - (barW / 2 + 8) * u);
    // 腳底線在左下加速鈕之上，頭頂留在課名卡之下
    const groundY = btnY + (o.btnH / 2 + 6) * u;
    const tallest = Math.min(H * 0.62, H / 2 - inset.top - 84 * u - groundY);
    // 左半（結算條左緣以左）平分給每個人：分鏡格 2 的大 Q 版，各占一格不互疊
    const left = -W / 2 + inset.left + 8 * u;
    const cell = (barX - (barW / 2) * u - 8 * u - left) / (many + 1);
    const maxW = Math.max(1, cell - 6 * u);
    const h = Math.max(1, Math.min(tallest, maxW * WIDE_ACTOR_ASPECT));
    const actors = Array.from({ length: many + 1 }, (_, i) => ({ x: left + cell * (i + 0.5), y: groundY, h, maxW }));
    return {
        u, barX, btnY, barY, speedX, skipX,
        groundY, actors, badgeX: -W / 4,
        friend: { x: barX, y: barY + (o.barH / 2 + 34) * u },
    };
}

// ── 「+N 友情」獨立彈字 ──

export const LESSON_FRIEND_START_MS = 1600;
export const LESSON_FRIEND_LIFE_MS = 1100;

/** 彈字的份量：陪練帶來的部分，不超過實際增量；失手沒有 */
export function lessonFriendBonus(failed: boolean, gain: number, mentorSum: number): number {
    return failed ? 0 : Math.max(0, Math.min(gain, mentorSum));
}

/** 彈字在演出時間 sceneMs 的透明度與上升進度（皆 0～1） */
export function lessonFriendFloatAt(sceneMs: number): { alpha: number; rise: number } {
    const t = (sceneMs - LESSON_FRIEND_START_MS) / LESSON_FRIEND_LIFE_MS;
    if (!(t > 0) || t >= 1) return { alpha: 0, rise: t >= 1 ? 1 : 0 };
    return { alpha: Math.min(1, t / 0.15, (1 - t) / 0.35), rise: 1 - (1 - t) * (1 - t) };
}

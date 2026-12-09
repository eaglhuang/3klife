// @spec-source → 女神祈禱分鏡逐格表（69b，12/09）；數值與時間軸為建議值，待 PM 校準（PROG-2-11425）
/**
 * AcademyGoddessPrayerTimeline — 女神祈禱演出的時間軸與數字動畫（純函式，不依賴 cc，不做畫面）。
 *
 * 所有函式只吃「經過秒數 t」與結算結果，回傳數值或事件名稱，不保存狀態。
 * 畫面元件 AcademyGoddessPrayerFx 每幀呼叫這裡取值，因此時間軸可直接寫測試。
 *
 * 總長 55 秒、9 格（見 PRAYER_SEGMENTS）。第 8 格起的數字已在結算寫入，演出只讀結果、不重算。
 * Unity 對照：像一支 Timeline 資產加上一組純 static 的曲線函式，播放頭只負責餵 t。
 */

/** 演出總長（秒） */
export const PRAYER_TOTAL_SEC = 55;

/** 九個分段；區間為 [start, end) */
export const PRAYER_SEGMENTS: readonly { id: string; start: number; end: number }[] = [
    { id: 'eve', start: 0, end: 5 },
    { id: 'descent', start: 5, end: 11 },
    { id: 'pupil', start: 11, end: 18 },
    { id: 'wave1', start: 18, end: 26 },
    { id: 'wave2', start: 26, end: 32 },
    { id: 'wave3', start: 32, end: 41 },
    { id: 'achieve', start: 41, end: 46 },
    { id: 'settle', start: 46, end: 52 },
    { id: 'newYear', start: 52, end: 55 },
];

/** 第 6 格（主屬性大爆發）索引：略過需長按 1 秒 */
export const WAVE3_SEGMENT_INDEX = 5;
/** 第 8 格（結算）索引：略過後的落點，本身不可略過 */
export const SETTLE_SEGMENT_INDEX = 7;
/** 第 9 格（第二年開學）索引：不可略過 */
export const NEWYEAR_SEGMENT_INDEX = 8;

/** 長按略過的淡出秒數；淡出後直接跳到第 8 格 */
export const SKIP_FADE_SEC = 0.4;
/** 一般格的長按略過門檻 */
export const SKIP_HOLD_SEC = 0.4;
/** 第 6 格的長按略過門檻（避免誤觸） */
export const WAVE3_SKIP_HOLD_SEC = 1.0;

/** 第 4 格：每維顯示一次「逐條爆發」的起點間隔與單條長度 */
export const STAT_REVEAL_STEP_SEC = 1.6;
export const STAT_REVEAL_START_SEC = 18;
export const STAT_ROLL_SEC = 0.8;
/** 第 4 格結束時的五聲和弦（25.5 秒） */
export const WAVE1_CHORD_SEC = 25.5;

export const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
export const easeOutCubic = (v: number): number => {
    const p = clamp01(v);
    return 1 - Math.pow(1 - p, 3);
};

/** 依時間回傳所在分段索引（0～8）；t 超出範圍時夾住 */
export function segmentIndexAt(t: number): number {
    for (let i = 0; i < PRAYER_SEGMENTS.length; i++) {
        if (t < PRAYER_SEGMENTS[i].end) return i;
    }
    return PRAYER_SEGMENTS.length - 1;
}

/** 某分段是否可被略過（第 8、9 格不可；第 6 格需長按 1 秒） */
export function canSkipAt(segIndex: number): boolean {
    return segIndex >= 0 && segIndex < SETTLE_SEGMENT_INDEX;
}

/** 某分段需要的長按秒數；不可略過時回傳 Infinity */
export function skipHoldSecFor(segIndex: number): number {
    if (!canSkipAt(segIndex)) return Infinity;
    return segIndex === WAVE3_SEGMENT_INDEX ? WAVE3_SKIP_HOLD_SEC : SKIP_HOLD_SEC;
}

/** 長按是否已達略過門檻 */
export function shouldSkip(holdSec: number, segIndex: number): boolean {
    return holdSec >= skipHoldSecFor(segIndex);
}

/** 略過的落點時間（第 8 格起點） */
export function skipTargetSec(): number {
    return PRAYER_SEGMENTS[SETTLE_SEGMENT_INDEX].start;
}

/**
 * 單次數字動畫：從 from 以 ease-out 滾到 to。
 * 開始前回傳 from，結束後回傳 to；取整數（數字不出現小數）。
 */
export function countValue(from: number, to: number, t: number, startSec: number, durSec: number): number {
    const p = durSec <= 0 ? 1 : clamp01((t - startSec) / durSec);
    return Math.round(from + (to - from) * easeOutCubic(p));
}

/** 分段式數字：每段 from→to，段與段之間可留停頓（from === to 即為停頓） */
export interface PrayerNumberPhase {
    from: number;
    to: number;
    startSec: number;
    durSec: number;
}

/** 依時間取分段式數字的值；尚未開始回傳第一段 from，全部結束回傳最後一段 to */
export function phasedValue(phases: readonly PrayerNumberPhase[], t: number): number {
    if (phases.length === 0) return 0;
    const first = phases[0];
    if (t <= first.startSec) return first.from;
    for (const ph of phases) {
        if (t < ph.startSec + ph.durSec) return countValue(ph.from, ph.to, t, ph.startSec, ph.durSec);
    }
    return phases[phases.length - 1].to;
}

/**
 * 第 6 格主祈願數字的三段：m2 滾到中途、停頓 0.5 秒、再滾到祈禱後的值。
 * m2 = 第二波結束的值（before + wave2），after = 祈禱後的值。
 */
export function mainStatPhases(m2: number, after: number): PrayerNumberPhase[] {
    const mid = Math.round(m2 + (after - m2) * 0.5);
    return [
        { from: m2, to: mid, startSec: 33, durSec: 1.2 },
        { from: mid, to: mid, startSec: 34.2, durSec: 0.5 },
        { from: mid, to: after, startSec: 34.7, durSec: 1.5 },
    ];
}

/**
 * 單一維度在第 4～6 格的顯示數值（絕對值）。
 * 第 4 格逐維滾到 before+wave1；第 5 格（30 秒起）滾到 before+wave2；
 * 第 6 格主祈願分段滾到 after，其餘維度於 36 秒滾到 after。
 */
export function statDisplayValue(
    r: { before: number; wave1: number; wave2: number; after: number },
    revealIndex: number,
    isMain: boolean,
    t: number,
): number {
    const s1 = r.before + r.wave1;
    const m2 = r.before + r.wave2;
    if (t < 30) return countValue(r.before, s1, t, statRevealStart(revealIndex), STAT_ROLL_SEC);
    if (isMain) {
        return phasedValue([{ from: s1, to: m2, startSec: 30, durSec: 1.0 }, ...mainStatPhases(m2, r.after)], t);
    }
    return phasedValue(
        [
            { from: s1, to: m2, startSec: 30, durSec: 1.0 },
            { from: m2, to: r.after, startSec: 36, durSec: 1.0 },
        ],
        t,
    );
}

/** 第 4 格第 i 維（0 起算）的開始秒數 */
export function statRevealStart(i: number): number {
    return STAT_REVEAL_START_SEC + i * STAT_REVEAL_STEP_SEC;
}

/** 第 4 格第 i 維的進度 0～1（用於光環與光粒） */
export function statRevealProgress(i: number, t: number): number {
    return clamp01((t - statRevealStart(i)) / STAT_ROLL_SEC);
}

/** 第 2 格光柱寬度占畫面比例（6.5 秒展開，第 6 格 33 秒再衝一次） */
export function beamFraction(t: number): number {
    if (t >= 6.5 && t < 12) return easeOutCubic((t - 6.5) / 0.8) * 0.18;
    if (t >= 33 && t < 41) return easeOutCubic((t - 33) / 0.6) * 0.4;
    return 0;
}

/** 第 6 格光環半徑（0～1，35 秒開始擴散成圓環，38 秒碎裂淡出） */
export function ringRadiusAt(t: number): number {
    if (t < 35 || t >= 38) return 0;
    return easeOutCubic((t - 35) / 3);
}

/** 第 6 格畫面變暗比例（32 秒降 40%，40 秒回亮） */
export function dimAt(t: number): number {
    if (t < 32) return 0;
    if (t < 33) return 0.4 * easeOutCubic(t - 32);
    if (t < 40) return 0.4;
    if (t < 41) return 0.4 * (1 - (t - 40));
    return 0;
}

/** 女神像輪廓透明度（7.5 秒浮現，1.5 秒淡入；41 秒後保留低透明度） */
export function figureAlpha(t: number): number {
    const fadeIn = clamp01((t - 7.5) / 1.5);
    return fadeIn * (t < 41 ? 1 : 0.25);
}

/** 第 2 格鏡頭：光柱出現瞬間的輕震位移（像素，0.15 秒內衰減） */
export function shakeOffset(t: number, amplitudePx: number, startSec: number, durSec: number): number {
    if (t < startSec || t >= startSec + durSec) return 0;
    const p = (t - startSec) / durSec;
    return Math.round(amplitudePx * (1 - p) * (p < 0.5 ? 1 : -1));
}

/** 第 6 格印章震動（37 秒、12 px、0.25 秒） */
export function seal6Shake(t: number): number {
    return shakeOffset(t, 12, 37, 0.25);
}

/** 音效事件：時間點與名稱（名稱由呼叫端映射到實際音效，這裡不綁素材） */
export interface PrayerCue {
    t: number;
    name: string;
}

/** 依小成就數量產生完整音效事件表（已依時間排序） */
export function buildPrayerCues(achievedCount: number): PrayerCue[] {
    const cues: PrayerCue[] = [
        { t: 0, name: 'ambient.night' },
        { t: 2, name: 'wood.block' },
        { t: 4.2, name: 'incense.ignite' },
        { t: 5, name: 'bell.low' },
        { t: 6.5, name: 'beam.whoosh' },
        { t: 7.5, name: 'choir.pad' },
        { t: 11.5, name: 'pupil.bars.slide' },
        { t: 13.5, name: 'main.ding' },
        { t: 17, name: 'choir.rise' },
        { t: 25.5, name: 'wave1.chord' },
        { t: 30, name: 'mentor.total.roll' },
        { t: 31.5, name: 'mentor.close.low' },
        { t: 32, name: 'burst.heartbeat' },
        { t: 33, name: 'burst.column.boom' },
        { t: 33.5, name: 'burst.heartbeat' },
        { t: 34, name: 'burst.heartbeat' },
        { t: 35, name: 'burst.rings.0' },
        { t: 35.4, name: 'burst.rings.1' },
        { t: 35.8, name: 'burst.rings.2' },
        { t: 37, name: 'burst.seal.thud' },
        { t: 38, name: 'burst.feather.shatter' },
        { t: 39, name: 'burst.fanfare' },
        { t: 44.5, name: 'achieve.pending.hint' },
        { t: 46.5, name: 'settle.page' },
        { t: 47, name: 'settle.page' },
        { t: 47.5, name: 'settle.page' },
        { t: 48, name: 'settle.total.roll' },
        { t: 49.2, name: 'settle.total.set' },
        { t: 50, name: 'settle.rating.tip' },
        { t: 52, name: 'newyear.bell' },
        { t: 52.5, name: 'newyear.birds' },
        { t: 53.5, name: 'newyear.horn' },
    ];
    for (let i = 0; i < 5; i++) {
        cues.push({ t: 6.5 + i * 0.3, name: `star.chime.${i}` });
        cues.push({ t: statRevealStart(i), name: `stat.note.${i}` });
    }
    for (let i = 0; i < 8; i++) {
        cues.push({ t: 15 + i * 0.4, name: `pupil.wood.${i}` });
    }
    for (let i = 0; i < 4; i++) {
        cues.push({ t: 26.5 + i * 1.2, name: `mentor.aura.${i}` });
    }
    for (let i = 0; i < Math.min(achievedCount, 5); i++) {
        cues.push({ t: 41 + i * 0.3, name: `achieve.ding.${i}` });
    }
    cues.sort((a, b) => a.t - b.t);
    return cues;
}

/** 回傳落在 (fromSec, toSec] 區間內的事件名稱，確保每個事件只觸發一次 */
export function cuesBetween(cues: readonly PrayerCue[], fromSec: number, toSec: number): string[] {
    const out: string[] = [];
    for (const c of cues) {
        if (c.t > fromSec && c.t <= toSec) out.push(c.name);
    }
    return out;
}

// @spec-source → 女神祈禱分鏡逐格表（69b，12/09）；數值與時間軸為建議值，待 PM 校準（PROG-2-11425）
/**
 * AcademyGoddessPrayerTimeline — 女神祈禱演出的時間軸與數字動畫（純函式，不依賴 cc，不做畫面）。
 *
 * 所有函式只吃「經過秒數 t」與結算結果，回傳數值或事件名稱，不保存狀態。
 * 畫面元件 AcademyGoddessPrayerFx 每幀呼叫這裡取值，因此時間軸可直接寫測試。
 *
 * 總長 55 秒、9 格（見 PRAYER_SEGMENTS）；結業年（final=true）多 1b「最後衝刺」格，共 10 格、60 秒
 * （見 PRAYER_SEGMENTS_FINAL）。結業年時間軸＝一般時間軸在 5 秒處插入 5 秒；其餘曲線函式一律吃
 * 「一般時間」，由 baseTimeAt 換算。第 8 格起的數字已在結算寫入，演出只讀結果、不重算。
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

/** 結業年版本：在第 1 格後插入 1b「最後衝刺」（5～10 秒），其後各格整體延後 5 秒；區間為 [start, end) */
export const PRAYER_SEGMENTS_FINAL: readonly { id: string; start: number; end: number }[] = [
    { id: 'eve', start: 0, end: 5 },
    { id: 'sprint', start: 5, end: 10 },
    { id: 'descent', start: 10, end: 16 },
    { id: 'pupil', start: 16, end: 23 },
    { id: 'wave1', start: 23, end: 31 },
    { id: 'wave2', start: 31, end: 37 },
    { id: 'wave3', start: 37, end: 46 },
    { id: 'achieve', start: 46, end: 51 },
    { id: 'settle', start: 51, end: 57 },
    { id: 'newYear', start: 57, end: 60 },
];
/** 結業年版本總長（秒） */
export const PRAYER_TOTAL_SEC_FINAL = 60;
/** 結業年 1b 格的長度（秒），也是其後各格相對一般版的位移 */
export const SPRINT_SEC = 5;
/** 結業年 1b 格的起點（秒） */
export const SPRINT_START_SEC = 5;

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

/** 依版本取分段表 */
export function segmentsFor(final: boolean): readonly { id: string; start: number; end: number }[] {
    return final ? PRAYER_SEGMENTS_FINAL : PRAYER_SEGMENTS;
}

/** 依版本取總長（秒） */
export function totalSecFor(final: boolean): number {
    return final ? PRAYER_TOTAL_SEC_FINAL : PRAYER_TOTAL_SEC;
}

/** 某分段 id 在該版本的索引；找不到回傳 -1 */
export function segmentIndexOfId(id: string, final: boolean): number {
    return segmentsFor(final).findIndex((sg) => sg.id === id);
}

/**
 * 把「演出時間」換算成「一般時間軸」（供曲線函式使用）。
 * 結業年 1b 期間（5～10 秒）凍結在 5 秒前一刻（仍是第 1 格的暮色畫面），之後整體減 5 秒。
 */
export function baseTimeAt(t: number, final: boolean): number {
    if (!final || t < SPRINT_START_SEC) return t;
    if (t < SPRINT_START_SEC + SPRINT_SEC) return SPRINT_START_SEC - 0.001;
    return t - SPRINT_SEC;
}

export const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
export const easeOutCubic = (v: number): number => {
    const p = clamp01(v);
    return 1 - Math.pow(1 - p, 3);
};

/** 依時間回傳所在分段索引（一般版 0～8、結業年 0～9）；t 超出範圍時夾住 */
export function segmentIndexAt(t: number, final = false): number {
    const segs = segmentsFor(final);
    for (let i = 0; i < segs.length; i++) {
        if (t < segs[i].end) return i;
    }
    return segs.length - 1;
}

/** 某分段是否可被略過（結算與其後各格不可；第 6 格需長按 1 秒） */
export function canSkipAt(segIndex: number, final = false): boolean {
    return segIndex >= 0 && segIndex < segmentIndexOfId('settle', final);
}

/** 某分段需要的長按秒數；不可略過時回傳 Infinity */
export function skipHoldSecFor(segIndex: number, final = false): number {
    if (!canSkipAt(segIndex, final)) return Infinity;
    return segIndex === segmentIndexOfId('wave3', final) ? WAVE3_SKIP_HOLD_SEC : SKIP_HOLD_SEC;
}

/** 長按是否已達略過門檻 */
export function shouldSkip(holdSec: number, segIndex: number, final = false): boolean {
    return holdSec >= skipHoldSecFor(segIndex, final);
}

/** 略過的落點時間（結算格起點；一般版 46 秒、結業年 51 秒） */
export function skipTargetSec(final = false): number {
    return segmentsFor(final)[segmentIndexOfId('settle', final)].start;
}

/** 數字曲線：out＝ease-out 收尾；accelSlow＝先加速滾動、最後 20% 時間慢到定（第 6 格第三段） */
export type PrayerEase = 'out' | 'accelSlow';

/** 加速滾動：前 80% 時間走完 85% 距離（二次加速），最後 20% 時間 ease-out 慢到定；兩段在 0.8 銜接 */
export function accelSlow(v: number): number {
    const p = clamp01(v);
    if (p < 0.8) return 0.85 * Math.pow(p / 0.8, 2);
    return 0.85 + 0.15 * easeOutCubic((p - 0.8) / 0.2);
}

/**
 * 單次數字動畫：從 from 以 ease-out 滾到 to。
 * 開始前回傳 from，結束後回傳 to；取整數（數字不出現小數）。
 */
export function countValue(
    from: number,
    to: number,
    t: number,
    startSec: number,
    durSec: number,
    ease: PrayerEase = 'out',
): number {
    const p = durSec <= 0 ? 1 : clamp01((t - startSec) / durSec);
    return Math.round(from + (to - from) * (ease === 'accelSlow' ? accelSlow(p) : easeOutCubic(p)));
}

/** 分段式數字：每段 from→to，段與段之間可留停頓（from === to 即為停頓） */
export interface PrayerNumberPhase {
    from: number;
    to: number;
    startSec: number;
    durSec: number;
    /** 省略＝ease-out */
    ease?: PrayerEase;
}

/** 依時間取分段式數字的值；尚未開始回傳第一段 from，全部結束回傳最後一段 to */
export function phasedValue(phases: readonly PrayerNumberPhase[], t: number): number {
    if (phases.length === 0) return 0;
    const first = phases[0];
    if (t <= first.startSec) return first.from;
    for (const ph of phases) {
        if (t < ph.startSec + ph.durSec) return countValue(ph.from, ph.to, t, ph.startSec, ph.durSec, ph.ease);
    }
    return phases[phases.length - 1].to;
}

/**
 * 第 6 格主祈願大數字（分鏡表第 6 格「分四段」）：
 * 33 秒 before→before+wave1（1.2 秒）、34.2 秒→before+wave2（0.8 秒）、停頓 0.5 秒、
 * 35.5 秒→after（1.5 秒，加速滾動、最後 0.3 秒慢到定）。例：168→184→191→停→203。
 * r.wave2 為累計值（第二波結束時的增量）。
 */
export function mainBigPhases(r: { before: number; wave1: number; wave2: number; after: number }): PrayerNumberPhase[] {
    const s1 = r.before + r.wave1;
    const m2 = r.before + r.wave2;
    return [
        { from: r.before, to: s1, startSec: 33, durSec: 1.2 },
        { from: s1, to: m2, startSec: 34.2, durSec: 0.8 },
        { from: m2, to: m2, startSec: 35, durSec: 0.5 },
        { from: m2, to: r.after, startSec: 35.5, durSec: 1.5, ease: 'accelSlow' },
    ];
}

/** 第 6 格主祈願大數字在時間 t 的值 */
export function mainBigValue(r: { before: number; wave1: number; wave2: number; after: number }, t: number): number {
    return phasedValue(mainBigPhases(r), t);
}

/** 第 6 格主祈願大數字結束的秒數（之後彈出「+N」） */
export const MAIN_BIG_END_SEC = 37;

/** 第 6 格「+N」放大倍率：37 秒起 1.6 倍縮回 1（0.3 秒）；之前回傳 0（不顯示） */
export function burstBadgeScale(t: number): number {
    if (t < MAIN_BIG_END_SEC) return 0;
    return 1.6 - 0.6 * easeOutCubic((t - MAIN_BIG_END_SEC) / 0.3);
}

/** 第 6 格「距上限還有 N」淡入透明度 0～1（37.3 秒起 0.5 秒） */
export function capHintAlpha(t: number): number {
    return clamp01((t - 37.3) / 0.5);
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
        // 第 6 格 35.5 秒起與大數字同一曲線收尾（加速、最後慢到定）；中間停在 m2
        return phasedValue(
            [
                { from: s1, to: m2, startSec: 30, durSec: 1.0 },
                { from: m2, to: m2, startSec: 31, durSec: 4.5 },
                { from: m2, to: r.after, startSec: 35.5, durSec: 1.5, ease: 'accelSlow' },
            ],
            t,
        );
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

/** 第 6 格三道圓環的起點秒數（分鏡表：35 秒起擴散成三道，與三聲升高鐘對齊） */
export const RING_START_SECS: readonly number[] = [35, 35.4, 35.8];
/** 單道圓環擴散的長度（秒） */
export const RING_LIFE_SEC = 2;

/** 第 6 格三道圓環在時間 t 的半徑（0～1）；尚未出現或已結束為 0 */
export function ringRadiiAt(t: number): number[] {
    return RING_START_SECS.map((s) => {
        if (t < s || t >= s + RING_LIFE_SEC) return 0;
        return easeOutCubic((t - s) / RING_LIFE_SEC);
    });
}

/** 第 6 格主祈願「×1.5」金色印章：37 秒砸下（0.25 秒內由 2.5 倍落到 1 倍）；之前回傳 0 */
export function sealScaleAt(t: number): number {
    if (t < 37) return 0;
    return 1 + 1.5 * (1 - clamp01((t - 37) / 0.25));
}

/** 印章透明度 0～1：37 秒起全亮，39.5 秒起 0.5 秒淡出 */
export function sealAlphaAt(t: number): number {
    if (t < 37 || t >= 40) return 0;
    return t < 39.5 ? 1 : 1 - (t - 39.5) / 0.5;
}

/**
 * 鏡頭縮放（作用於整個演出畫面）。final 為結業年時 t 為演出時間。
 * 第 1 格 1.00→1.06；結業年 1b 格 1.06→1.12；第 6 格 32～33 秒快速推近到 1.25、38～41 秒拉遠回 1.00；
 * 第 9 格 52～54 秒由 1.15 拉遠回 1.00。
 */
export function cameraScaleAt(t: number, final = false): number {
    if (final && t >= SPRINT_START_SEC && t < SPRINT_START_SEC + SPRINT_SEC) {
        return 1.06 + 0.06 * ((t - SPRINT_START_SEC) / SPRINT_SEC);
    }
    const b = baseTimeAt(t, final);
    if (b < 5) return 1 + 0.06 * (b / 5);
    if (b >= 32 && b < 33) return 1 + 0.25 * (b - 32);
    if (b >= 33 && b < 38) return 1.25;
    if (b >= 38 && b < 41) return 1.25 - 0.25 * ((b - 38) / 3);
    if (b >= 52 && b < 54) return 1.15 - 0.15 * ((b - 52) / 2);
    if (b >= 54 && b < 55) return 1;
    return 1;
}

/** 結業年 1b「最後衝刺」格的資料（衝刺期為第 25～36 回合）；由呼叫端從修業紀錄算好傳入 */
export interface PrayerSprintData {
    /** 衝刺期訓練次數 */
    trainCount: number;
    /** 衝刺期彩圈圈數 */
    ringCircles: number;
    /** 三年累計彩圈 */
    totalRingCircles: number;
}

/** 1b 格面板由左向右滑入的進度 0～1（5.5 秒起 0.6 秒） */
export function sprintPanelProgress(t: number): number {
    return easeOutCubic((t - 5.5) / 0.6);
}

/** 1b 格三個數字：訓練次數與彩圈各 0.6 秒計數、累計彩圈 0.8 秒計數（t 為演出時間，從 6.0 秒起依序） */
export function sprintValues(d: PrayerSprintData, t: number): { train: number; rings: number; total: number } {
    return {
        train: countValue(0, d.trainCount, t, 6.0, 0.6),
        rings: countValue(0, d.ringCircles, t, 6.7, 0.6),
        total: countValue(0, d.totalRingCircles, t, 7.4, 0.8),
    };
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
export function buildPrayerCues(achievedCount: number, final = false): PrayerCue[] {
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
        // fx.* 為「畫面事件」：與音效同一份資料，呼叫端可據以觸發額外視覺（印章、圓環、鏡頭）
        { t: 32, name: 'fx.camera.push' },
        { t: 35, name: 'fx.ring.0' },
        { t: 35.4, name: 'fx.ring.1' },
        { t: 35.8, name: 'fx.ring.2' },
        { t: 37, name: 'fx.seal.stamp' },
        { t: 38, name: 'fx.camera.pull' },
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
    if (!final) {
        cues.sort((a, b) => a.t - b.t);
        return cues;
    }
    // 結業年：5 秒起的事件整體延後 5 秒，再插入 1b 最後衝刺的音效
    const out: PrayerCue[] = cues.map((c) => (c.t >= SPRINT_START_SEC ? { t: c.t + SPRINT_SEC, name: c.name } : c));
    out.push({ t: 5.5, name: 'sprint.drum' });
    out.push({ t: 7.0, name: 'sprint.wood.0' });
    out.push({ t: 7.3, name: 'sprint.wood.1' });
    out.push({ t: 9.2, name: 'sprint.incense' });
    out.sort((a, b) => a.t - b.t);
    return out;
}

/** 回傳落在 (fromSec, toSec] 區間內的事件名稱，確保每個事件只觸發一次 */
export function cuesBetween(cues: readonly PrayerCue[], fromSec: number, toSec: number): string[] {
    const out: string[] = [];
    for (const c of cues) {
        if (c.t > fromSec && c.t <= toSec) out.push(c.name);
    }
    return out;
}

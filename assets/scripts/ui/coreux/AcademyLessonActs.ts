// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）
/**
 * AcademyLessonActs — 上課場景各課種的 Q 版動作、道具剪影與成敗反應（純資料／純函式，不依賴 cc）。
 *
 * 五課：str 練武（劈、刺、躍斬）、lea 演兵（令旗揮舞、踏地）、int 讀書（翻頁、頓悟）、
 * pol 批文（伏案運筆、蓋印）、cha 撫琴（搖身撥弦、音符）。
 * 結果：great 蓄勢爆發大成功（連身躍起、星環）、good 一般成功（小跳）、fail 失手（道具掉落、垂頭、烏雲與汗滴）。
 *
 * 座標以角色高度 h 為 1，原點在腳底中央，x 正向＝角色面向。全部在既有時間軸內演完（不加長總長度）。
 * 每幀使用的函式都寫進呼叫端給的物件，不配置新物件。
 */
import type { AcademyStatKey } from './AcademyMobileTypes';
import { MOBILE_STAT_COLOR, PALETTE_FX_TEXT, PALETTE_INK, PALETTE_RESULT_TEXT } from './AcademyMobilePalette';
import { LESSON_ACT_COUNT, LESSON_ACT_END_MS, LESSON_ENTER_END_MS } from './AcademyLessonTimeline';

export type LessonOutcome = 'great' | 'good' | 'fail';

/** 成功反應開始（第三下動作的收尾改成反應） */
export const LESSON_REACT_MS = 2250;
/** 失手的瞬間 */
export const LESSON_BOTCH_MS = 1450;
/** 成功反應演完、定格的時間 */
const REACT_END_MS = 2800;
/** 陪練依序晚一點起手 */
const MENTOR_LAG_MS = 90;

export interface LessonActPose {
    /** 身體位移（h）、前傾角（度，正＝往面向傾）、縮放 */
    dx: number; dy: number; lean: number; sx: number; sy: number;
    /** 主道具：相對靜止點位移、角度（度，逆時針正，面向右時）、透明度 */
    tx: number; ty: number; tr: number; ta: number;
    /** 副道具（書頁、旗面、官印、另一隻手） */
    ux: number; uy: number; usx: number; ua: number;
    /** 課種特效進度與強度 */
    fxT: number; fxA: number;
    /** 頭頂星光 0～1 */
    star: number;
}

export function createLessonActPose(): LessonActPose {
    return { dx: 0, dy: 0, lean: 0, sx: 1, sy: 1, tx: 0, ty: 0, tr: 0, ta: 1, ux: 0, uy: 0, usx: 1, ua: 1, fxT: 0, fxA: 0, star: 0 };
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** [a,b] 區間內的進度 0～1 */
const seg = (t: number, a: number, b: number): number => clamp01((t - a) / (b - a));
const smooth = (t: number): number => t * t * (3 - 2 * t);
const out2 = (t: number): number => 1 - (1 - t) * (1 - t);
const bump = (t: number): number => (t <= 0 || t >= 1 ? 0 : Math.sin(t * Math.PI));

/** 主道具靜止角度 */
const REST_ANGLE: Readonly<Record<AcademyStatKey, number>> = { str: 12, lea: -8, int: 0, pol: -20, cha: 0 };

function rest(stat: AcademyStatKey, p: LessonActPose): void {
    p.dx = 0; p.dy = 0; p.lean = 0; p.sx = 1; p.sy = 1;
    p.tx = 0; p.ty = 0; p.tr = REST_ANGLE[stat]; p.ta = 1;
    p.ux = 0; p.uy = 0; p.usx = 1; p.ua = stat === 'pol' || stat === 'int' ? 0 : 1;
    p.fxT = 0; p.fxA = 0; p.star = 0;
}

/** 練武：第 1 下大劈、第 2 下突刺、第 3 下躍起斬 */
function actStr(p: LessonActPose, rep: number, t: number): void {
    const wind = out2(seg(t, 0, 0.36));
    const hit = seg(t, 0.36, 0.5) * seg(t, 0.36, 0.5);
    const back = smooth(seg(t, 0.72, 1));
    const thrust = rep === 1;
    const windAngle = thrust ? -84 : rep === 2 ? 105 : 68;
    const hitAngle = thrust ? -92 : -112;
    p.tr = mix(mix(mix(REST_ANGLE.str, windAngle, wind), hitAngle, hit), REST_ANGLE.str, back) - (thrust ? 0 : 9 * bump(seg(t, 0.5, 0.72)));
    p.tx = mix(mix((thrust ? -0.2 : -0.07) * wind, thrust ? 0.2 : 0.08, hit), 0, back);
    p.ty = mix(mix(rep === 2 ? 0.2 * wind : 0.05 * wind, -0.04, hit), 0, back);
    p.lean = mix(mix(-9 * wind, thrust ? 11 : 16, hit), 0, back);
    p.dx = mix(mix(-0.04 * wind, thrust ? 0.17 : 0.12, hit), 0, back);
    p.dy = rep === 2 ? 0.17 * bump(seg(t, 0.18, 0.5)) : 0;
    const crouch = 0.1 * wind * (1 - hit);
    const land = bump(seg(t, 0.5, 0.72));
    p.sx = 1 + crouch * 0.6 - 0.05 * bump(seg(t, 0.36, 0.55)) + 0.08 * land;
    p.sy = 1 - crouch + 0.07 * bump(seg(t, 0.36, 0.55)) - 0.09 * land;
    p.fxT = seg(t, 0.38, 0.72);
    p.fxA = t > 0.38 && t < 0.72 ? 1 - seg(t, 0.52, 0.72) : 0;
    p.star = bump(seg(t, 0.5, 0.86));
}

/** 演兵：高舉令旗、左右大揮（旗面翻飛）、收勢踏地 */
function actLea(p: LessonActPose, rep: number, t: number): void {
    const dir = rep === 1 ? -1 : 1;
    const up = out2(seg(t, 0, 0.26));
    const sweep = smooth(seg(t, 0.26, 0.6));
    const down = smooth(seg(t, 0.6, 0.74));
    const back = smooth(seg(t, 0.8, 1));
    p.tr = mix(mix(mix(REST_ANGLE.lea, 48 * dir, up), -62 * dir, sweep), REST_ANGLE.lea, down);
    p.ty = mix(0.15 * up, -0.03, down) * (1 - back);
    p.tx = mix(mix(-0.05 * dir * up, 0.09 * dir, sweep), 0, down);
    p.usx = 1 - 0.45 * Math.abs(Math.sin(t * Math.PI * 5)) * (1 - back);
    p.lean = mix(mix(-10 * dir * up, 11 * dir, sweep), 0, down);
    p.dy = 0.09 * bump(seg(t, 0.56, 0.74));
    const stomp = bump(seg(t, 0.74, 0.9));
    p.sx = 1 + 0.09 * stomp;
    p.sy = 1 + 0.05 * up * (1 - down) - 0.11 * stomp;
    p.fxT = seg(t, 0.74, 1);
    p.fxA = t > 0.74 ? 1 - p.fxT : 0;
    p.star = bump(seg(t, 0.76, 1));
}

/** 讀書：捧卷點頭、翻一頁、抬頭頓悟（字片飄起） */
function actInt(p: LessonActPose, rep: number, t: number): void {
    const nod = bump(seg(t, 0, 0.24));
    const flip = smooth(seg(t, 0.26, 0.56));
    const aha = bump(seg(t, 0.6, 0.94));
    p.lean = 13 * nod + 6 * bump(seg(t, 0.26, 0.56)) - 12 * aha;
    p.dy = -0.02 * nod + 0.09 * aha;
    p.sy = 1 - 0.07 * nod + 0.06 * aha;
    p.sx = 1 + 0.04 * nod - 0.03 * aha;
    p.ty = -0.045 * nod + 0.11 * aha;
    p.tr = -4 * nod + (rep === 1 ? 5 : -3) * aha;
    p.usx = Math.cos(flip * Math.PI);
    p.uy = 0.05 * bump(flip);
    p.ua = flip > 0 && flip < 1 ? 1 : 0;
    p.fxT = seg(t, 0.6, 1);
    p.fxA = t > 0.6 ? 1 - seg(t, 0.85, 1) : 0;
    p.star = aha;
}

/** 批文：伏案運筆、墨字逐行出現；第 3 下高舉官印重重蓋下 */
function actPol(p: LessonActPose, rep: number, t: number): void {
    if (rep < 2) {
        const bend = smooth(seg(t, 0, 0.14)) * (1 - smooth(seg(t, 0.82, 1)));
        const w = seg(t, 0.12, 0.8);
        const writing = bend;
        p.tx = 0.085 * Math.sin(w * Math.PI * 6) * writing;
        p.ty = (-0.015 * w + 0.022 * Math.abs(Math.sin(w * Math.PI * 12))) * writing;
        p.tr = REST_ANGLE.pol + 16 * Math.sin(w * Math.PI * 6 + 0.8) * writing;
        p.lean = 13 * bend;
        p.sy = 1 - 0.06 * bend;
        p.sx = 1 + 0.03 * bend;
        p.fxT = w;
        p.fxA = 1 - seg(t, 0.86, 1);
        p.star = bump(seg(t, 0.78, 1));
        return;
    }
    const lift = out2(seg(t, 0, 0.36));
    const slam = seg(t, 0.36, 0.46) * seg(t, 0.36, 0.46);
    const thud = bump(seg(t, 0.46, 0.66));
    p.ua = 1;
    p.uy = mix(0.3 * lift, 0, slam);
    p.lean = mix(-10 * lift, 13, slam);
    p.dy = 0.07 * lift * (1 - slam);
    p.sx = 1 + 0.12 * thud;
    p.sy = 1 + 0.06 * lift * (1 - slam) - 0.14 * thud;
    p.tr = REST_ANGLE.pol - 30 * lift;
    p.fxT = 1;
    p.fxA = 1;
    p.star = bump(seg(t, 0.46, 0.9));
}

/** 撫琴：身子隨拍左右搖、雙手輪流撥弦、音符飄出 */
function actCha(p: LessonActPose, rep: number, t: number): void {
    const beat = rep + t;
    const sway = Math.sin(beat * Math.PI);
    p.lean = 13 * sway;
    p.dx = 0.055 * sway;
    p.dy = 0.02 * Math.abs(Math.sin(beat * Math.PI * 2));
    p.sy = 1 + 0.035 * Math.cos(beat * Math.PI * 2);
    p.sx = 1 - 0.025 * Math.cos(beat * Math.PI * 2);
    const left = bump((beat * 4) % 2);
    const right = bump((beat * 4 + 1) % 2);
    p.ty = -0.045 * left + 0.02 * right;
    p.tx = 0.04 * Math.sin(beat * Math.PI * 2);
    p.uy = -0.045 * right + 0.02 * left;
    p.ux = -0.03 * Math.sin(beat * Math.PI * 2);
    p.fxT = (beat / LESSON_ACT_COUNT) % 1;
    p.fxA = 1;
    p.star = bump(seg(t, 0.55, 0.95)) * 0.7;
}

/** 練習中某一刻的姿態 */
function practiceAt(stat: AcademyStatKey, ms: number, lag: number, p: LessonActPose): void {
    rest(stat, p);
    const start = LESSON_ENTER_END_MS + lag;
    if (ms <= start) return;
    const x = clamp01((ms - start) / (LESSON_ACT_END_MS - start)) * LESSON_ACT_COUNT;
    const rep = Math.min(LESSON_ACT_COUNT - 1, Math.floor(x));
    const t = x - rep;
    if (stat === 'str') actStr(p, rep, t);
    else if (stat === 'lea') actLea(p, rep, t);
    else if (stat === 'int') actInt(p, rep, t);
    else if (stat === 'pol') actPol(p, rep, t);
    else actCha(p, rep, t);
}

/** 失手：學員的道具脫手，然後垂頭喪氣；陪練只是停手、歪頭看著 */
function applyFail(stat: AcademyStatKey, ms: number, lead: boolean, p: LessonActPose): void {
    const fall = seg(ms, LESSON_BOTCH_MS, LESSON_BOTCH_MS + 380);
    const drop = fall * fall;
    const slump = smooth(seg(ms, LESSON_BOTCH_MS + 200, LESSON_BOTCH_MS + 560));
    const calm = smooth(seg(ms, LESSON_BOTCH_MS, LESSON_BOTCH_MS + 250));
    p.fxA *= 1 - calm;
    p.star = 0;
    p.dx = mix(p.dx, 0, calm);
    p.dy = mix(p.dy, 0, calm);
    p.sx = mix(p.sx, 1, calm);
    p.sy = mix(p.sy, 1, calm);
    p.lean = mix(p.lean, 0, calm);
    p.tx = mix(p.tx, 0, calm);
    p.ty = mix(p.ty, 0, calm);
    p.ux = mix(p.ux, 0, calm);
    p.uy = mix(p.uy, 0, calm);
    p.tr = mix(p.tr, REST_ANGLE[stat], calm);
    p.usx = mix(p.usx, 1, calm);
    if (!lead) {
        p.lean = mix(p.lean, -9, slump);
        return;
    }
    p.lean = mix(p.lean, 12, slump);
    p.sx = mix(p.sx, 1.07, slump);
    p.sy = mix(p.sy, 0.86, slump);
    // 失手瞬間嚇一跳、抖兩下
    p.dy += 0.08 * bump(fall);
    p.dx += 0.025 * Math.sin((ms - LESSON_BOTCH_MS) / 28) * bump(seg(ms, LESSON_BOTCH_MS, LESSON_BOTCH_MS + 560));
    if (stat === 'str') {
        p.tx += 0.14 * fall; p.ty += 0.18 * bump(fall) - 0.36 * drop; p.tr = mix(p.tr, -446, fall);
    } else if (stat === 'lea') {
        p.tx += 0.1 * fall; p.ty += -0.24 * drop; p.tr = mix(p.tr, -104, drop); p.usx = mix(1, 0.35, drop);
    } else if (stat === 'int') {
        p.tx += 0.1 * fall; p.ty += 0.1 * bump(fall) - 0.3 * drop; p.tr = -150 * fall; p.ua = 0;
    } else if (stat === 'pol') {
        p.tx += 0.22 * fall; p.ty += 0.22 * bump(fall) - 0.2 * drop; p.tr = mix(p.tr, -380, fall); p.ua = 0;
    } else {
        // 斷弦：雙手彈開
        p.tx -= 0.1 * fall; p.ty += 0.16 * out2(fall); p.ux += 0.1 * fall; p.uy += 0.16 * out2(fall);
    }
}

/** 成功反應定格前的姿態；great 大、good 小 */
function reactionAt(stat: AcademyStatKey, ms: number, great: boolean, p: LessonActPose): void {
    rest(stat, p);
    const k = seg(ms, LESSON_REACT_MS, REACT_END_MS);
    const jump = seg(k, 0.18, 0.72);
    const held = smooth(seg(k, 0.6, 0.9));
    const crouch = bump(seg(k, 0, 0.28));
    const land = bump(seg(k, 0.72, 0.94));
    p.dy = (great ? 0.22 : 0.08) * bump(jump) + (great ? 0.03 : 0) * held;
    p.sx = 1 + 0.08 * crouch + 0.09 * land - (great ? 0.02 * held : 0);
    p.sy = 1 - 0.13 * crouch - 0.1 * land + 0.05 * bump(jump) + (great ? 0.05 * held : 0);
    p.lean = great ? 12 * Math.sin(jump * Math.PI * 2) - 7 * held : -5 * held;
    const lift = smooth(seg(k, 0.12, 0.5));
    if (stat === 'cha') {
        p.ty = (great ? 0.22 : 0.08) * lift;
        p.uy = p.ty;
        p.tx = (great ? -0.08 : 0) * lift;
        p.ux = -p.tx;
    } else {
        p.ty = (great ? 0.22 : 0.06) * lift;
        p.tr = mix(REST_ANGLE[stat], great ? (stat === 'int' || stat === 'pol' ? 14 : 0) : REST_ANGLE[stat], lift);
    }
    p.star = great ? smooth(seg(k, 0.2, 0.5)) : bump(seg(k, 0.2, 0.75)) + 0.6 * held;
}

function blend(a: LessonActPose, b: LessonActPose, t: number): void {
    a.dx = mix(a.dx, b.dx, t); a.dy = mix(a.dy, b.dy, t); a.lean = mix(a.lean, b.lean, t);
    a.sx = mix(a.sx, b.sx, t); a.sy = mix(a.sy, b.sy, t);
    a.tx = mix(a.tx, b.tx, t); a.ty = mix(a.ty, b.ty, t); a.tr = mix(a.tr, b.tr, t); a.ta = mix(a.ta, b.ta, t);
    a.ux = mix(a.ux, b.ux, t); a.uy = mix(a.uy, b.uy, t); a.usx = mix(a.usx, b.usx, t); a.ua = mix(a.ua, b.ua, t);
    a.fxA = mix(a.fxA, b.fxA, t); a.star = mix(a.star, b.star, t);
}

const scratch = createLessonActPose();

/**
 * 演出時間 sceneMs 的姿態，寫進 p。order 0＝學員，1 起是陪練（依序晚起手）。
 * 同一時間同樣輸入結果相同；跳過（直接到結尾）得到定格姿態。
 */
export function lessonActPoseAt(stat: AcademyStatKey, sceneMs: number, outcome: LessonOutcome, order: number, p: LessonActPose): LessonActPose {
    const ms = Number.isFinite(sceneMs) ? Math.max(0, sceneMs) : 0;
    const lag = Math.max(0, order) * MENTOR_LAG_MS;
    if (outcome === 'fail') {
        practiceAt(stat, Math.min(ms, LESSON_BOTCH_MS), lag, p);
        if (ms > LESSON_BOTCH_MS) applyFail(stat, ms, order === 0, p);
        return p;
    }
    practiceAt(stat, Math.min(ms, LESSON_REACT_MS), lag, p);
    if (ms > LESSON_REACT_MS) {
        reactionAt(stat, ms, outcome === 'great', scratch);
        blend(p, scratch, smooth(seg(ms, LESSON_REACT_MS, LESSON_REACT_MS + 120)));
    }
    return p;
}

// ── 特效節點（音符、字片、墨字、刀光、震波、星星、烏雲、汗滴）──

export interface LessonFxPose { x: number; y: number; rot: number; sx: number; sy: number; alpha: number }

export function createLessonFxPose(): LessonFxPose {
    return { x: 0, y: 0, rot: 0, sx: 1, sy: 1, alpha: 0 };
}

/** 各課特效節點數 */
export const LESSON_ACT_FX_COUNT: Readonly<Record<AcademyStatKey, number>> = { str: 1, lea: 1, int: 3, pol: 3, cha: 3 };
/** 各結果反應節點數 */
export const LESSON_REACT_FX_COUNT: Readonly<Record<LessonOutcome, number>> = { great: 8, good: 3, fail: 2 };

/** 第 i 個課種特效節點 */
export function lessonActFxAt(stat: AcademyStatKey, pose: LessonActPose, i: number, o: LessonFxPose): LessonFxPose {
    const t = pose.fxT;
    o.rot = 0; o.sx = 1; o.sy = 1;
    if (stat === 'str') {
        o.x = 0.24 + pose.dx; o.y = 0.42; o.rot = 14 - 40 * t; o.sx = 0.75 + 0.35 * t; o.sy = o.sx; o.alpha = pose.fxA;
    } else if (stat === 'lea') {
        o.x = 0.02; o.y = 0.03; o.sx = 0.35 + 1.05 * out2(t); o.sy = o.sx; o.alpha = pose.fxA;
    } else if (stat === 'int') {
        const u = clamp01(t * 1.5 - i * 0.22);
        o.x = 0.02 + (i - 1) * 0.2 + 0.03 * Math.sin(u * 7 + i); o.y = 0.56 + 0.4 * out2(u); o.rot = (i - 1) * 14 + 18 * Math.sin(u * 5);
        o.alpha = u > 0 ? pose.fxA : 0;
    } else if (stat === 'pol') {
        o.x = -0.02; o.y = 0.285 - i * 0.033; o.sx = clamp01(t * 3 - i); o.alpha = o.sx > 0 ? pose.fxA : 0;
    } else {
        const u = (t * 2 + i / 3) % 1;
        o.x = 0.2 + i * 0.08 + 0.06 * Math.sin(u * 8 + i * 2); o.y = 0.4 + 0.55 * u; o.rot = 14 * Math.sin(u * 9);
        o.sx = 0.7 + 0.4 * u; o.sy = o.sx;
        o.alpha = pose.fxA * bump(u) * (t > 0 ? 1 : 0);
    }
    return o;
}

/** 第 i 個反應節點：great 星環展開後停住、good 頭上三顆小星、fail 烏雲（0）與汗滴（1） */
export function lessonReactFxAt(outcome: LessonOutcome, sceneMs: number, i: number, o: LessonFxPose): LessonFxPose {
    o.rot = 0; o.sx = 1; o.sy = 1;
    if (outcome === 'fail') {
        const k = seg(sceneMs, LESSON_BOTCH_MS + 250, LESSON_BOTCH_MS + 700);
        if (i === 0) { o.x = 0; o.y = 1.04 - 0.08 * out2(k); o.sx = 0.7 + 0.3 * out2(k); o.sy = o.sx; o.alpha = k; }
        else { o.x = 0.25; o.y = 0.84 - 0.16 * seg(sceneMs, LESSON_BOTCH_MS + 300, REACT_END_MS); o.alpha = k; }
        return o;
    }
    const k = seg(sceneMs, LESSON_REACT_MS + 100, LESSON_REACT_MS + 450);
    const grow = out2(k);
    if (outcome === 'great') {
        const a = (i / LESSON_REACT_FX_COUNT.great) * Math.PI * 2 + 0.4;
        const r = 0.18 + 0.3 * grow;
        o.x = Math.cos(a) * r; o.y = 0.62 + Math.sin(a) * r * 1.1; o.rot = 90 * grow;
        o.sx = (i % 2 === 0 ? 1.2 : 0.75) * (0.4 + 0.6 * grow); o.sy = o.sx;
        o.alpha = k > 0 ? 1 : 0;
    } else {
        o.x = (i - 1) * 0.2; o.y = 0.82 + (i === 1 ? 0.16 : 0.08) * grow; o.rot = 40 * grow;
        o.sx = i === 1 ? 0.8 : 0.55; o.sy = o.sx;
        o.alpha = k > 0 ? 1 : 0;
    }
    return o;
}

// ── 道具剪影（以 h 為 1 的向量圖元，畫一次後只改節點變形）──

export type LessonShape =
    | { k: 'poly'; c: readonly number[]; p: readonly number[] }
    | { k: 'line'; c: readonly number[]; p: readonly number[]; w: number }
    | { k: 'circle'; c: readonly number[]; p: readonly number[] };

const poly = (c: readonly number[], ...p: number[]): LessonShape => ({ k: 'poly', c, p });
const line = (c: readonly number[], w: number, ...p: number[]): LessonShape => ({ k: 'line', c, w, p });
const circle = (c: readonly number[], x: number, y: number, r: number): LessonShape => ({ k: 'circle', c, p: [x, y, r] });
const box = (c: readonly number[], x: number, y: number, w: number, h: number): LessonShape => poly(c, x, y, x + w, y, x + w, y + h, x, y + h);

/** 色票字串轉圖元用的 RGBA */
function rgba(hex: string, a = 255): number[] {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
}

const INK = rgba(PALETTE_INK);
const WOOD = rgba(PALETTE_RESULT_TEXT);
const WOOD_HI = rgba(MOBILE_STAT_COLOR.cha);
const RED = rgba(MOBILE_STAT_COLOR.str);
const BLUE = rgba(MOBILE_STAT_COLOR.lea);
const GOLD = rgba(MOBILE_STAT_COLOR.cha);
const NOTE = rgba(PALETTE_FX_TEXT);
// 色票沒有的中性色：紙、鐵、膚
const PAPER = [250, 242, 218, 255];
const STEEL = [225, 232, 240, 255];
const SKIN = [244, 204, 168, 255];

export interface LessonPropSpec {
    /** 不動的底座（桌、琴） */
    base: LessonShape[];
    /** 主道具與副道具：at＝靜止點（h），follow＝跟著身體位移（手持） */
    tool: { at: readonly [number, number]; follow: boolean; shapes: LessonShape[] };
    part: { at: readonly [number, number]; follow: boolean; shapes: LessonShape[] };
    fx: LessonShape[];
}

const SPEAR: LessonShape[] = [
    line(INK, 0.034, 0, -0.2, 0, 0.44), line(WOOD_HI, 0.018, 0, -0.195, 0, 0.44),
    poly(RED, -0.05, 0.4, 0.05, 0.4, 0.022, 0.45, -0.022, 0.45),
    poly(INK, -0.052, 0.45, 0, 0.62, 0.052, 0.45), poly(STEEL, -0.036, 0.458, 0, 0.595, 0.036, 0.458),
    circle(SKIN, 0, 0, 0.034), circle(SKIN, 0, -0.1, 0.03),
];

const PROPS: Readonly<Record<AcademyStatKey, LessonPropSpec>> = {
    str: {
        base: [],
        tool: { at: [0.2, 0.38], follow: true, shapes: SPEAR },
        part: { at: [0, 0], follow: true, shapes: [] },
        // 刀光：前方一彎月牙
        fx: [
            poly(rgba(PALETTE_FX_TEXT, 215), -0.02, 0.4, 0.2, 0.32, 0.34, 0.14, 0.36, -0.08, 0.26, -0.26, 0.27, -0.06, 0.22, 0.12, 0.12, 0.26),
            line(rgba(MOBILE_STAT_COLOR.cha, 230), 0.014, -0.02, 0.4, 0.2, 0.32, 0.34, 0.14, 0.36, -0.08, 0.26, -0.26),
        ],
    },
    lea: {
        base: [],
        tool: {
            at: [0.22, 0.34], follow: true,
            shapes: [line(INK, 0.032, 0, -0.14, 0, 0.56), line(WOOD_HI, 0.016, 0, -0.135, 0, 0.56), circle(GOLD, 0, 0.58, 0.032), circle(SKIN, 0, 0, 0.036)],
        },
        part: {
            at: [0.22, 0.34], follow: true,
            shapes: [poly(INK, 0.008, 0.555, 0.31, 0.47, 0.008, 0.3), poly(BLUE, 0.012, 0.538, 0.275, 0.468, 0.012, 0.318), circle(GOLD, 0.09, 0.44, 0.038)],
        },
        // 踏地震波
        fx: [line(NOTE, 0.016, -0.34, 0, -0.24, 0.045, 0, 0.065, 0.24, 0.045, 0.34, 0, 0.24, -0.045, 0, -0.065, -0.24, -0.045, -0.34, 0)],
    },
    int: {
        base: [],
        tool: {
            at: [0.08, 0.36], follow: true,
            shapes: [
                poly(INK, -0.22, -0.085, 0, -0.11, 0.22, -0.085, 0.22, 0.095, 0, 0.07, -0.22, 0.095),
                poly(PAPER, -0.2, -0.065, -0.008, -0.088, -0.008, 0.056, -0.2, 0.078),
                poly(PAPER, 0.008, -0.088, 0.2, -0.065, 0.2, 0.078, 0.008, 0.056),
                line(INK, 0.007, -0.16, 0.035, -0.05, 0.025), line(INK, 0.007, -0.16, -0.005, -0.05, -0.015), line(INK, 0.007, 0.05, 0.025, 0.16, 0.035),
                circle(SKIN, -0.2, -0.05, 0.034), circle(SKIN, 0.2, -0.05, 0.034),
            ],
        },
        part: { at: [0.08, 0.36], follow: true, shapes: [poly(PAPER, 0, -0.088, 0.19, -0.062, 0.19, 0.085, 0, 0.058), line(INK, 0.006, 0, -0.088, 0.19, -0.062, 0.19, 0.085, 0, 0.058)] },
        // 飄起的字簡
        fx: [box(INK, -0.036, -0.052, 0.072, 0.104), box(PAPER, -0.028, -0.044, 0.056, 0.088), line(INK, 0.01, -0.014, 0.018, 0.014, 0.018), line(INK, 0.01, 0, 0.032, 0, -0.026)],
    },
    pol: {
        // 矮書案與展開的公文
        base: [
            box(INK, -0.2, 0.165, 0.56, 0.06), box(WOOD, -0.19, 0.175, 0.54, 0.042),
            box(WOOD, -0.16, 0, 0.045, 0.17), box(WOOD, 0.28, 0, 0.045, 0.17),
            poly(INK, -0.11, 0.212, 0.22, 0.212, 0.2, 0.322, -0.09, 0.322), poly(PAPER, -0.098, 0.22, 0.206, 0.22, 0.188, 0.312, -0.08, 0.312),
        ],
        tool: {
            at: [0.12, 0.3], follow: false,
            shapes: [line(INK, 0.03, 0, 0.03, 0, 0.27), line(WOOD_HI, 0.014, 0, 0.035, 0, 0.268), poly(INK, -0.028, 0.045, 0, -0.035, 0.028, 0.045), circle(SKIN, 0, 0.1, 0.036)],
        },
        part: {
            at: [0.26, 0.3], follow: false,
            shapes: [box(INK, -0.06, -0.022, 0.12, 0.085), box(RED, -0.048, -0.012, 0.096, 0.065), circle(GOLD, 0, 0.088, 0.034), circle(SKIN, 0.04, 0.085, 0.032)],
        },
        // 墨字（由左往右長出）
        fx: [line(INK, 0.012, 0, 0, 0.07, 0.006, 0.13, -0.002, 0.2, 0.004)],
    },
    cha: {
        // 古琴與琴几
        base: [
            box(WOOD, -0.2, 0, 0.04, 0.2), box(WOOD, 0.28, 0, 0.04, 0.2),
            poly(INK, -0.3, 0.19, 0.4, 0.19, 0.43, 0.225, 0.4, 0.305, -0.27, 0.305, -0.32, 0.23),
            poly(RED, -0.28, 0.202, 0.39, 0.202, 0.41, 0.228, 0.385, 0.29, -0.26, 0.29, -0.3, 0.232),
            line(PAPER, 0.006, -0.27, 0.272, 0.38, 0.272), line(PAPER, 0.006, -0.28, 0.248, 0.39, 0.248), line(PAPER, 0.006, -0.28, 0.224, 0.39, 0.224),
        ],
        tool: { at: [-0.1, 0.31], follow: false, shapes: [circle(INK, 0, 0, 0.046), circle(SKIN, 0, 0, 0.037)] },
        part: { at: [0.2, 0.31], follow: false, shapes: [circle(INK, 0, 0, 0.046), circle(SKIN, 0, 0, 0.037)] },
        // 八分音符
        fx: [
            circle(INK, -0.012, -0.03, 0.034), line(INK, 0.026, 0.015, -0.03, 0.015, 0.075, 0.062, 0.044),
            circle(NOTE, -0.012, -0.03, 0.025), line(NOTE, 0.012, 0.015, -0.028, 0.015, 0.072, 0.06, 0.043),
        ],
    },
};

export function lessonPropSpec(stat: AcademyStatKey): LessonPropSpec {
    return PROPS[stat] ?? PROPS.int;
}

function starShape(c: readonly number[], outer: number, inner: number): LessonShape {
    const p: number[] = [];
    for (let k = 0; k < 10; k++) {
        const r = k % 2 === 0 ? outer : inner;
        const a = Math.PI / 2 + (k * Math.PI) / 5;
        p.push(Math.cos(a) * r, Math.sin(a) * r);
    }
    return { k: 'poly', c, p };
}

/** 反應節點的圖 */
export function lessonReactShapes(outcome: LessonOutcome, i: number): LessonShape[] {
    if (outcome !== 'fail') return [starShape(INK, 0.064, 0.03), starShape(GOLD, 0.05, 0.022)];
    const cloud = rgba(MOBILE_STAT_COLOR.int, 240);
    const rain = BLUE;
    if (i === 0) {
        return [
            circle(cloud, -0.09, 0, 0.06), circle(cloud, 0, 0.03, 0.082), circle(cloud, 0.09, 0, 0.062), box(cloud, -0.09, -0.055, 0.18, 0.06),
            line(rain, 0.012, -0.08, -0.08, -0.095, -0.13), line(rain, 0.012, 0, -0.08, -0.015, -0.14), line(rain, 0.012, 0.08, -0.08, 0.065, -0.13),
        ];
    }
    return [circle(INK, 0, 0, 0.04), poly(INK, -0.035, 0.02, 0, 0.098, 0.035, 0.02), circle(BLUE, 0, 0, 0.03), poly(BLUE, -0.026, 0.016, 0, 0.08, 0.026, 0.016)];
}

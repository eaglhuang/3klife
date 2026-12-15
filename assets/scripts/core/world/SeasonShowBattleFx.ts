/**
 * SeasonShowBattleFx — 季末天下演出「交戰特效」邏輯層（PROG-2-12255，docs/season-turn-world-show.md §3A-2、§3A-4）
 *
 * 純邏輯，不依賴 cc。兩州交戰時雙方主將 Q 頭互跳，撞擊瞬間出現：
 *   刀光（交叉兩道）／箭雨（弧線落點）／火攻（火苗粒子）／槍刺（PROG-2-12262：雙手握、全伸、前腳跨、命中頓格）。
 * 本模組只決定「用哪種、什麼時候、同時幾個」，畫面層（ui/world/anim/WorldMapBattleFxDraw）依 FxFrame 畫幾筆線。
 * 數值皆暫定（provisional）；同時上限預設 3（任務卡指定；規劃書 §3A-4 寫 2，實測後定案）。
 */
import type { GroupAnim, ShowGroup } from './SeasonShowStage';
import type { ShowGrade } from './SeasonShowTypes';

export type BattleFxKind = 'slash' | 'arrows' | 'fire' | 'spear';

export interface BattleFxTuning {
    /** 同時最多幾組特效（暫定 3） */
    maxConcurrent: number;
    /** 繪製更新頻率（暫定 30FPS） */
    fps: number;
    /** 起手（Q 頭拉開蓄勢）毫秒 */
    windupMs: number;
    /** 撞擊（特效最亮）毫秒 */
    impactMs: number;
    /** 收尾（淡出）毫秒 */
    recoverMs: number;
    /** 兩次撞擊之間的休息毫秒 */
    restMs: number;
    /** 各組起手錯開毫秒（避免同一刻全爆） */
    staggerMs: number;
}

export const DEFAULT_BATTLE_FX_TUNING: BattleFxTuning = {
    maxConcurrent: 3, fps: 30, windupMs: 350, impactMs: 300, recoverMs: 350, restMs: 500, staggerMs: 260,
};

/** 各特效的撞擊長度倍率（箭雨落地較久、火攻燃燒較久；暫定） */
const IMPACT_SCALE: Record<BattleFxKind, number> = { slash: 1, arrows: 1.3, fire: 1.6, spear: 1.15 };

/** 事件 id 片段／kind → 特效（資料沒有武器欄位時的簡單對應；暫定） */
const FIRE_WORDS = ['fire', 'burn', 'flame', '火'];
const ARROW_WORDS = ['arrow', 'archer', 'bow', 'volley', 'ambush', '箭'];
const SPEAR_WORDS = ['spear', 'lance', 'pike', 'thrust', '槍'];

function has(text: string, words: string[]): boolean {
    for (const w of words) if (text.indexOf(w) >= 0) return true;
    return false;
}

/** 依事件 id／kind／選填 tag 挑特效：火攻 > 箭雨 > 槍刺 > 刀光（預設） */
export function pickBattleFx(group: Pick<ShowGroup, 'eventId' | 'kind'>, tag?: string): BattleFxKind {
    const text = `${tag ?? ''}|${group.eventId}|${group.kind}`.toLowerCase();
    if (has(text, FIRE_WORDS)) return 'fire';
    if (has(text, ARROW_WORDS)) return 'arrows';
    if (has(text, SPEAR_WORDS)) return 'spear';
    return 'slash';
}

export interface FxTimeline {
    kind: BattleFxKind;
    windupMs: number;
    impactMs: number;
    recoverMs: number;
    /** 一輪總長（不含休息） */
    totalMs: number;
    /** 一輪加休息 */
    periodMs: number;
}

export function fxTimeline(kind: BattleFxKind, grade: ShowGrade, tuning: BattleFxTuning = DEFAULT_BATTLE_FX_TUNING): FxTimeline {
    // S 級切身戰事：撞擊多停 25%，讓玩家看清楚
    const boost = grade === 'S' ? 1.25 : 1;
    const impactMs = Math.round(tuning.impactMs * IMPACT_SCALE[kind] * boost);
    const totalMs = tuning.windupMs + impactMs + tuning.recoverMs;
    return { kind, windupMs: tuning.windupMs, impactMs, recoverMs: tuning.recoverMs, totalMs, periodMs: totalMs + tuning.restMs };
}

export type FxPhase = 'idle' | 'windup' | 'impact' | 'recover';

export interface FxFrame {
    phase: FxPhase;
    /** 本階段進度 0..1 */
    progress: number;
    /** 特效整體強度 0..1（撞擊 1，收尾淡出） */
    intensity: number;
}

const IDLE: FxFrame = { phase: 'idle', progress: 0, intensity: 0 };

/** 某條時間軸在第 tMs（自該組起手算）時的畫面狀態；循環播放 */
export function fxFrameAt(tl: FxTimeline, tMs: number): FxFrame {
    if (tMs < 0 || tl.periodMs <= 0) return IDLE;
    const t = tMs % tl.periodMs;
    if (t < tl.windupMs) return { phase: 'windup', progress: t / tl.windupMs, intensity: 0 };
    const i = t - tl.windupMs;
    if (i < tl.impactMs) return { phase: 'impact', progress: i / tl.impactMs, intensity: 1 };
    const r = i - tl.impactMs;
    if (r < tl.recoverMs) return { phase: 'recover', progress: r / tl.recoverMs, intensity: 1 - r / tl.recoverMs };
    return IDLE;
}

export interface FxSlot {
    /** 對應 ShowScript.groups 的索引 */
    groupIndex: number;
    eventId: string;
    grade: ShowGrade;
    timeline: FxTimeline;
    /** 起手錯開 */
    offsetMs: number;
}

const GRADE_ORDER: Record<ShowGrade, number> = { S: 4, A: 3, B: 2, C: 1, D: 0 };

/** 能演特效的組：只有「交戰」（clash）；低階機上限由呼叫端傳入 */
export function planBattleFx(
    groups: ReadonlyArray<Pick<ShowGroup, 'eventId' | 'kind' | 'grade' | 'anim'>>,
    tuning: BattleFxTuning = DEFAULT_BATTLE_FX_TUNING,
    maxOverride?: number,
): FxSlot[] {
    const cap = Math.max(0, Math.min(tuning.maxConcurrent, maxOverride ?? tuning.maxConcurrent));
    const cands: FxSlot[] = [];
    groups.forEach((g, i) => {
        if ((g.anim as GroupAnim) !== 'clash') return;
        cands.push({
            groupIndex: i, eventId: g.eventId, grade: g.grade,
            timeline: fxTimeline(pickBattleFx(g), g.grade, tuning), offsetMs: 0,
        });
    });
    cands.sort((a, b) => GRADE_ORDER[b.grade] - GRADE_ORDER[a.grade] || a.groupIndex - b.groupIndex);
    const slots = cands.slice(0, cap);
    slots.forEach((s, k) => { s.offsetMs = k * tuning.staggerMs; });
    return slots;
}

/** 此刻（自演出起 tMs）正在亮的特效數；測試與預算檢查用 */
export function activeFxCount(slots: ReadonlyArray<FxSlot>, tMs: number): number {
    let n = 0;
    for (const s of slots) if (fxFrameAt(s.timeline, tMs - s.offsetMs).phase !== 'idle') n++;
    return n;
}

/** 繪製節流：依 fps 決定這一幀要不要重畫；回傳 [是否重畫, 新的累積秒] */
export function fxShouldRedraw(accumSec: number, dtSec: number, fps: number): [boolean, number] {
    const step = 1 / Math.max(1, fps);
    const acc = accumSec + dtSec;
    return acc >= step ? [true, acc % step] : [false, acc];
}

/** 槍刺姿勢（0..1 皆為比例，畫面層乘上像素長度；數值暫定 provisional） */
export interface SpearPose {
    /** 槍尖伸出比例：-0.2（後拉）… 1（全伸） */
    reach: number;
    /** 前腳跨出比例 0..1 */
    stride: number;
    /** 命中頓格中（全伸凍結，閃一下） */
    hitStop: boolean;
}

/** 撞擊期前段多少比例刺出，其餘為命中頓格（凍結在全伸；暫定） */
export const SPEAR_THRUST_PORTION = 0.35;

/**
 * 槍刺各階段姿勢：起手後拉蓄勢（雙手握、後拉）→ 撞擊前段快速刺出到全伸（前腳同步跨）→ 撞擊後段頓格（全伸不動）→ 收尾收回。
 * 前手始終在桿上：畫面層以 reach 決定桿位置，前手固定在桿前段比例，不離桿。
 */
export function spearPoseAt(f: FxFrame): SpearPose {
    switch (f.phase) {
        case 'windup': {
            const e = f.progress;
            return { reach: -0.2 * e, stride: 0, hitStop: false };
        }
        case 'impact': {
            if (f.progress < SPEAR_THRUST_PORTION) {
                const k = f.progress / SPEAR_THRUST_PORTION;
                const e = 1 - (1 - k) * (1 - k); // 快出
                return { reach: -0.2 + 1.2 * e, stride: e, hitStop: false };
            }
            return { reach: 1, stride: 1, hitStop: true };
        }
        case 'recover': {
            const e = 1 - f.progress;
            return { reach: 1 * e, stride: e, hitStop: false };
        }
        default:
            return { reach: 0, stride: 0, hitStop: false };
    }
}

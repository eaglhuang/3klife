/**
 * DomesticOutcomePlayback — 內政成果演出的純邏輯（不依賴 cc）
 *
 * 指派武將或本季結算後，畫面播一段成果演出：插圖 → 數值跳動 → 光暈粒子。
 * 本檔只算「現在該顯示什麼」，畫面層每幀拿 outcomeFrameAt() 的結果去設 Label／Node。
 *
 * 規則：
 * - 可隨時點擊略過：skipOutcome() 之後 outcomeFrameAt() 一律回傳終幀。
 * - 減少動態（loadReduceMotionPref）：不做數字滾動與粒子，直接顯示終幀（文字仍在，只是不動）。
 * - 插圖：該內政項目的現有插圖沒有時用色塊＋圖示佔位（placeholder = true），
 *   缺圖清單由 missingDomesticArt() 列出，給 Codex 補圖用。
 */
import type { DomesticTaskId } from '../../core/systems/DomesticTasks';

export interface OutcomeCue {
    taskId: DomesticTaskId;
    /** 任務白話名（農耕、商業…），由呼叫端用 i18n 帶入 */
    label: string;
    /** 資源名稱（糧草、黃金…） */
    resourceLabel: string;
    /** 本次入帳量（正整數） */
    amount: number;
}

/** 每個內政項目的插圖路徑；目前全部尚未出圖，留空字串表示缺圖 */
export const DOMESTIC_ART_PATHS: Readonly<Record<DomesticTaskId, string>> = Object.freeze({
    farming: '',
    commerce: '',
    diplomacy: '',
    arms: '',
    scouting: '',
});

/** 色塊佔位：每個項目一個主色（不依賴圖檔） */
export const DOMESTIC_PLACEHOLDER_COLOR: Readonly<Record<DomesticTaskId, string>> = Object.freeze({
    farming: '#6b8f3a',
    commerce: '#b88a2e',
    diplomacy: '#3d6a9a',
    arms: '#8a3b3b',
    scouting: '#5b4a7a',
});

export interface OutcomeArt {
    /** 插圖路徑；null 表示用色塊＋圖示佔位 */
    path: string | null;
    placeholder: boolean;
    color: string;
}

export function domesticArtFor(taskId: DomesticTaskId, exists: (path: string) => boolean = () => false): OutcomeArt {
    const path = DOMESTIC_ART_PATHS[taskId];
    const usable = !!path && exists(path);
    return { path: usable ? path : null, placeholder: !usable, color: DOMESTIC_PLACEHOLDER_COLOR[taskId] };
}

/** 缺圖清單（給 Codex）：列出目前沒有插圖的內政項目與建議檔名 */
export function missingDomesticArt(exists: (path: string) => boolean = () => false): Array<{ taskId: DomesticTaskId; suggestedPath: string }> {
    return (Object.keys(DOMESTIC_ART_PATHS) as DomesticTaskId[])
        .filter((id) => !domesticArtFor(id, exists).path)
        .map((id) => ({ taskId: id, suggestedPath: `ui/domestic/outcome_${id}.png` }));
}

/** 演出時間軸（秒）：插圖淡入 → 數字跳動 → 光暈停留 */
export const OUTCOME_TIMELINE = Object.freeze({
    illustrationSec: 0.35,
    countSec: 0.9,
    glowSec: 0.6,
});

export interface OutcomePlan {
    cue: OutcomeCue;
    reduceMotion: boolean;
    totalSec: number;
    /** 演出中要顯示的終幀文字，例如「糧草 +138」 */
    finalText: string;
}

export function buildOutcomePlan(cue: OutcomeCue, reduceMotion: boolean): OutcomePlan {
    const totalSec = reduceMotion ? 0 : OUTCOME_TIMELINE.illustrationSec + OUTCOME_TIMELINE.countSec + OUTCOME_TIMELINE.glowSec;
    return { cue, reduceMotion, totalSec, finalText: `${cue.resourceLabel} +${cue.amount}` };
}

export interface OutcomeFrame {
    /** 目前顯示的數字（整數，從 0 滾到 amount） */
    shownAmount: number;
    /** 插圖透明度 0..1 */
    illustrationAlpha: number;
    /** 光暈強度 0..1 */
    glow: number;
    /** 要畫的粒子數（減少動態為 0） */
    particles: number;
    done: boolean;
}

/** 數字跳動的 ease-out：前段快、後段慢，避免停頓感 */
function easeOut(t: number): number {
    const c = Math.min(1, Math.max(0, t));
    return 1 - (1 - c) * (1 - c);
}

export function outcomeFrameAt(plan: OutcomePlan, elapsedSec: number, skipped: boolean = false): OutcomeFrame {
    const amount = Math.max(0, Math.floor(plan.cue.amount));
    if (skipped || plan.reduceMotion || elapsedSec >= plan.totalSec) {
        return { shownAmount: amount, illustrationAlpha: 1, glow: 0, particles: 0, done: true };
    }
    const t = Math.max(0, elapsedSec);
    const illustrationAlpha = Math.min(1, t / OUTCOME_TIMELINE.illustrationSec);
    const countStart = OUTCOME_TIMELINE.illustrationSec;
    const countT = (t - countStart) / OUTCOME_TIMELINE.countSec;
    const shownAmount = t < countStart ? 0 : Math.round(amount * easeOut(countT));
    const glowStart = countStart + OUTCOME_TIMELINE.countSec;
    const glowT = (t - glowStart) / OUTCOME_TIMELINE.glowSec;
    const glow = t < glowStart ? 0 : Math.sin(Math.PI * Math.min(1, Math.max(0, glowT)));
    const particles = t < glowStart ? 0 : Math.round(12 * (1 - Math.min(1, Math.max(0, glowT))));
    return { shownAmount, illustrationAlpha, glow, particles, done: false };
}

/**
 * DomesticOutcomeRun — 內政成果演出的「時鐘」與文字（純邏輯，不依賴 cc）
 *
 * 畫面層 DomesticOutcomeView 每幀呼叫 advanceOutcomeRun(run, dt)，拿到 OutcomeFrame 後設 Label／Node。
 * 演出規則（插圖、數字跳動、光暈、略過、減少動態）沿用 DomesticOutcomePlayback，這裡只管時間與狀態。
 */
import {
    buildOutcomePlan,
    outcomeFrameAt,
    type OutcomeCue,
    type OutcomeFrame,
    type OutcomePlan,
} from './DomesticOutcomePlayback';

export interface OutcomeRun {
    plan: OutcomePlan;
    elapsedSec: number;
    skipped: boolean;
}

/** 每項內政的圖示字（一字，色塊佔位用） */
const KIND_GLYPH: Readonly<Record<OutcomeCue['taskId'], string>> = Object.freeze({
    farming: '耕',
    commerce: '商',
    diplomacy: '交',
    arms: '兵',
    scouting: '探',
});

export function outcomeGlyphFor(taskId: OutcomeCue['taskId']): string {
    return KIND_GLYPH[taskId];
}

export function startOutcomeRun(cue: OutcomeCue, reduceMotion: boolean): OutcomeRun {
    return { plan: buildOutcomePlan(cue, reduceMotion), elapsedSec: 0, skipped: false };
}

/** 推進時鐘並回傳這一幀要畫的內容；dt 為負數時當 0 */
export function advanceOutcomeRun(run: OutcomeRun, dt: number): OutcomeFrame {
    run.elapsedSec += Math.max(0, dt);
    return frameOfRun(run);
}

/** 點擊略過：之後的 frame 一律為終幀 */
export function skipOutcomeRun(run: OutcomeRun): void {
    run.skipped = true;
}

export function frameOfRun(run: OutcomeRun): OutcomeFrame {
    return outcomeFrameAt(run.plan, run.elapsedSec, run.skipped);
}

/** 數字飄字，例如「糧草 +138」；跳動中顯示目前數字 */
export function outcomeDisplayText(run: OutcomeRun, frame: OutcomeFrame): string {
    return `${run.plan.cue.resourceLabel} +${frame.shownAmount}`;
}

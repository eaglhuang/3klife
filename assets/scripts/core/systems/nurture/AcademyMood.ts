// @spec-source → 學府培育心情季事件與期中達標規格書（12/21 五段心情裁定，PROG-2-12602）
/**
 * AcademyMood — 學府五段心情（純邏輯，不依賴 cc）。
 *
 * - 存檔不變：心情仍是 0~100 數值；五段由 stageMinMood（10/30/60/80）映射，以『段』加減＝落到鄰段的中點（stageAnchorMood）。
 * - 影響：訓練成功率加減百分點（-20/-10/0/+10/+20）；扭傷機率倍率（極差 x2、差 x1.5，其餘 x1）。
 * - 變動：不做事（休息）往「普通」回 1 段；外出 +1、聽戲 +1、宴會 +2（宴會要花錢）；訓練失敗 -1。
 * - 開關：ACADEMY_MOOD_STAGES.enabled 預設 false；關閉時引擎行為與舊版完全相同。
 * 數值全在 assets/resources/data/academy-mood.json（provisional）。
 */
import moodJson from '../../../../resources/data/academy-mood.json';

export type AcademyMoodStage = 0 | 1 | 2 | 3 | 4;
export type AcademyMoodActivity = 'OUTING' | 'LISTEN_OPERA' | 'BANQUET';

export interface AcademyMoodStageRules {
    schemaVersion: number;
    stageIds: string[];
    stageLabels: string[];
    stageMinMood: number[];
    stageAnchorMood: number[];
    trainSuccessModPct: number[];
    /** 訓練收益倍率（百分比，五段專用；舊三段仍讀 academy-growth-rules.json 的 mood.tiers） */
    gainPct: number[];
    /** 五段專用整體訓練係數（百分比，108 = x1.08）；乘在 gainPct 上，只在五段開啟時使用 */
    trainCoefPct: number;
    injuryChanceMul: number[];
    normalStage: number;
    idleRecoverStages: number;
    activities: Record<AcademyMoodActivity, { stageDelta: number; cost: number }>;
    trainFailStageDelta: number;
    /** P1 對準占比專用區塊（五段開啟時才由引擎使用） */
    p1: AcademyMoodP1Rules;
}

export interface AcademyMoodP1Rules {
    trainSuccessDropPct: number;
    restHighHold: boolean;
    restNormalRisePct: number;
    turnUpPct: number;
    turnDownPct: number;
    turnEvents: AcademyMoodTurnEvent[];
}

export interface AcademyMoodTurnEvent {
    id: string;
    dir: 'up' | 'down';
    lineKey: string;
    zhTW: string;
}

export const ACADEMY_MOOD_STAGE_RULES: AcademyMoodStageRules = moodJson as unknown as AcademyMoodStageRules;

/** 功能開關：預設開啟（true）；關閉時整套五段心情、相遇候選、每回合起伏都不作用，行為與 v13 相同 */
export const ACADEMY_MOOD_STAGES: { enabled: boolean } = { enabled: true };

/**
 * 量測對照開關（預設關）：開啟時『以段加減』改為加減固定點數（每段 stepPoints 點，0～100），
 * 只在 shiftMoodStages 內生效；關閉時完全沿用五段，行為與舊版相同。數值不進存檔。
 */
export const ACADEMY_MOOD_POINTS: { enabled: boolean; stepPoints: number } = { enabled: false, stepPoints: 12 };

const TOP_STAGE = 4;

function clampStage(n: number): AcademyMoodStage {
    return Math.max(0, Math.min(TOP_STAGE, Math.round(n))) as AcademyMoodStage;
}

/** 心情數值（0~100）所在的段；非數字視為普通 */
export function moodStageOf(mood: number | undefined): AcademyMoodStage {
    const r = ACADEMY_MOOD_STAGE_RULES;
    if (typeof mood !== 'number' || !Number.isFinite(mood)) return clampStage(r.normalStage);
    for (let i = TOP_STAGE; i >= 0; i--) {
        if (mood >= r.stageMinMood[i]) return i as AcademyMoodStage;
    }
    return 0;
}

/** 段名顯示（五段統一：絕佳／良好／普通／低落／極低；內部 stage 編號不變） */
export function moodStageLabel(stage: AcademyMoodStage): string {
    return ACADEMY_MOOD_STAGE_RULES.stageLabels[stage];
}

/** 訓練成功率修正（百分點，加在成功率上） */
export function moodTrainSuccessModPct(mood: number | undefined): number {
    return ACADEMY_MOOD_STAGE_RULES.trainSuccessModPct[moodStageOf(mood)];
}

/** 五段專用的訓練收益倍率（120 = x1.20）；只在 ACADEMY_MOOD_STAGES.enabled 時由呼叫端使用 */
export function moodStageGainPct(mood: number | undefined): number {
    return ACADEMY_MOOD_STAGE_RULES.gainPct[moodStageOf(mood)] * ACADEMY_MOOD_STAGE_RULES.trainCoefPct / 100;
}

/** 扭傷機率倍率 */
export function moodInjuryChanceMul(mood: number | undefined): number {
    return ACADEMY_MOOD_STAGE_RULES.injuryChanceMul[moodStageOf(mood)];
}

/** 把失敗率（0~1）依心情修正：成功率加減百分點＝失敗率反向加減，夾在 0~1 */
export function applyMoodToFailRate(failRate: number, mood: number | undefined): number {
    return Math.max(0, Math.min(1, failRate - moodTrainSuccessModPct(mood) / 100));
}

/** 把扭傷擲骰值（[0,1)）依倍率縮放；回傳值仍在 [0,1)，與 rollSprain 門檻比較等同機率乘倍率 */
export function applyMoodToSprainRoll(roll: number, mood: number | undefined): number {
    return roll / moodInjuryChanceMul(mood);
}

/**
 * 以『段』加減心情：落到目標段的中點。已在頂／底段仍往外推時原值不變（不會因提振而降低）。
 * 結果在同向上保證單調：加段只會升、減段只會降。
 */
export function shiftMoodStages(mood: number | undefined, deltaStages: number): number {
    const r = ACADEMY_MOOD_STAGE_RULES;
    const cur = moodStageOf(mood);
    const base = typeof mood === 'number' && Number.isFinite(mood) ? mood : r.stageAnchorMood[cur];
    if (ACADEMY_MOOD_POINTS.enabled) return Math.max(0, Math.min(100, base + deltaStages * ACADEMY_MOOD_POINTS.stepPoints));
    const target = clampStage(cur + deltaStages);
    if (target === cur) return base;
    return r.stageAnchorMood[target];
}

/** 每回合不做事：往「普通」回 idleRecoverStages 段（不越過普通） */
export function recoverTowardNormal(mood: number | undefined): number {
    const r = ACADEMY_MOOD_STAGE_RULES;
    const cur = moodStageOf(mood);
    if (cur === r.normalStage) return shiftMoodStages(mood, 0);
    const step = Math.min(r.idleRecoverStages, Math.abs(r.normalStage - cur));
    return shiftMoodStages(mood, cur < r.normalStage ? step : -step);
}

/**
 * P1 休息：好／極好不再掉回普通；差／極差升 1 段；普通以 restNormalRisePct（百分比）機率升 1 段。
 * roll100 為 [0,100) 的擲骰值（由呼叫端以該局種子產生）。
 */
export function recoverOnRestP1(mood: number | undefined, roll100: number): number {
    const r = ACADEMY_MOOD_STAGE_RULES;
    const p = r.p1;
    const cur = moodStageOf(mood);
    if (cur > r.normalStage) return p.restHighHold ? shiftMoodStages(mood, 0) : recoverTowardNormal(mood);
    if (cur < r.normalStage) return recoverTowardNormal(mood);
    return roll100 < p.restNormalRisePct ? shiftMoodStages(mood, 1) : shiftMoodStages(mood, 0);
}

/** P1 訓練成功後：以 trainSuccessDropPct 機率額外掉 1 段 */
export function moodAfterTrainSuccessP1(mood: number | undefined, roll100: number): number {
    return roll100 < ACADEMY_MOOD_STAGE_RULES.p1.trainSuccessDropPct ? shiftMoodStages(mood, -1) : shiftMoodStages(mood, 0);
}

/** P1 每回合相遇或事件：turnUpPct 機率 +1 段、turnDownPct 機率 -1 段（同一擲骰，互斥） */
export function moodAfterTurnEventP1(mood: number | undefined, roll100: number): number {
    const p = ACADEMY_MOOD_STAGE_RULES.p1;
    if (roll100 < p.turnUpPct) return shiftMoodStages(mood, 1);
    if (roll100 < p.turnUpPct + p.turnDownPct) return shiftMoodStages(mood, -1);
    return shiftMoodStages(mood, 0);
}

/** P1 每回合事件的說明句：依方向挑一句（roll 為任意非負整數，取模） */
export function pickMoodTurnEvent(dir: 'up' | 'down', roll: number): AcademyMoodTurnEvent | null {
    const pool = ACADEMY_MOOD_STAGE_RULES.p1.turnEvents.filter((e) => e.dir === dir);
    return pool.length === 0 ? null : pool[Math.abs(Math.floor(roll)) % pool.length];
}

/** 由語系鍵找每回合事件的繁中退回字（紀事與浮字缺譯時用） */
export function moodTurnEventZhTw(lineKey: string): string | undefined {
    return ACADEMY_MOOD_STAGE_RULES.p1.turnEvents.find((e) => e.lineKey === lineKey)?.zhTW;
}

/** 訓練失敗：-1 段 */
export function moodAfterTrainFail(mood: number | undefined): number {
    return shiftMoodStages(mood, ACADEMY_MOOD_STAGE_RULES.trainFailStageDelta);
}

export interface MoodActivityResult {
    ok: boolean;
    mood: number;
    goldSpent: number;
    reason?: 'no-gold';
}

/** 外出／聽戲／宴會：提振 N 段；宴會要錢，金幣不足不執行。純函式，不扣呼叫端的錢（由 goldSpent 回報）。 */
export function applyMoodActivity(mood: number | undefined, activity: AcademyMoodActivity, gold: number): MoodActivityResult {
    const spec = ACADEMY_MOOD_STAGE_RULES.activities[activity];
    const cur = shiftMoodStages(mood, 0);
    if (gold < spec.cost) return { ok: false, mood: cur, goldSpent: 0, reason: 'no-gold' };
    return { ok: true, mood: shiftMoodStages(mood, spec.stageDelta), goldSpent: spec.cost };
}

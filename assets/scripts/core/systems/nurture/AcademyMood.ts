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
    injuryChanceMul: number[];
    normalStage: number;
    idleRecoverStages: number;
    activities: Record<AcademyMoodActivity, { stageDelta: number; cost: number }>;
    trainFailStageDelta: number;
}

export const ACADEMY_MOOD_STAGE_RULES: AcademyMoodStageRules = moodJson as unknown as AcademyMoodStageRules;

/** 功能開關：預設關閉，不改現有平衡 */
export const ACADEMY_MOOD_STAGES: { enabled: boolean } = { enabled: true };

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

export function moodStageLabel(stage: AcademyMoodStage): string {
    return ACADEMY_MOOD_STAGE_RULES.stageLabels[stage];
}

/** 訓練成功率修正（百分點，加在成功率上） */
export function moodTrainSuccessModPct(mood: number | undefined): number {
    return ACADEMY_MOOD_STAGE_RULES.trainSuccessModPct[moodStageOf(mood)];
}

/** 五段專用的訓練收益倍率（120 = x1.20）；只在 ACADEMY_MOOD_STAGES.enabled 時由呼叫端使用 */
export function moodStageGainPct(mood: number | undefined): number {
    return ACADEMY_MOOD_STAGE_RULES.gainPct[moodStageOf(mood)];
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

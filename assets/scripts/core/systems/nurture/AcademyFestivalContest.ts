/**
 * AcademyFestivalContest — 仲秋・桂月風華祭 8 人排名賽純邏輯（不依賴 cc）。
 *
 * - 心情以 60 為中心收攏（只算偏離量的 35%）：同實力時心情 100 對 60 一對一約 70%、20 對 60 約 30%。
 * - 8 人：學員（index 0）、3 位同團（1–3）、4 位對手（4–7）；共 4 回合（沿用 AcademyAutumnFestival）。
 * - 每回合分數 = (70% × 五維分 + 30% × 心情) × (1 + 今日手感) × (1 + 回合運氣)。
 *   · 五維分（0–100）= 魅力40、智力20、統率15、政治15、武力10 的加權平均；呼叫端須先把五維換算到 0–100。
 *   · 運氣：每回合整數 -8%～+8%，由種子決定（同種子可重播）。
 *   · 心情：存檔值向 60 收攏（60 + (心情−60)×35%）後計入，整場不變。
 *   · 今日手感：每人每場抽一次整數 -14%～+14%，整場不變（使用者定案：同心情、實力高一成時一對一勝率 70%±2）。
 * - 名次：總分高者先；同分者 index 小者先。只有前三名算得獎；第 1 名多一段勝利舞台旗標。
 * - 獎勵：第1名學識點 30＋好感 6；第2名 20／4；第3名 10／2；第 4～8 名為參加獎 5／1（不算得獎）。
 *
 * 種子由呼叫端給（deriveRngSeed 推導）；發獎與存檔欄位在 AcademyFestivalClaim，本檔不寫存檔。
 */
import { AcademyRng } from './AcademyDeterministicRng';
import { festivalRoundNarration } from './AcademyAutumnFestival';
import type { AcademyAutumnFestivalOutcome, AcademyAutumnFestivalRound } from './AcademyAutumnFestival';
import type { AcademyStatKey, AcademyStats } from './AcademyTypes';

export const ACADEMY_FESTIVAL_CONTEST_ROUNDS = 4;
export const ACADEMY_FESTIVAL_FIELD_SIZE = 8;
/** 五維合計佔分數的比例（%） */
export const ACADEMY_FESTIVAL_STAT_SHARE_PCT = 70;
/** 心情與運氣合計佔分數的比例（%） */
export const ACADEMY_FESTIVAL_MOOD_SHARE_PCT = 30;
/** 心情中心值：偏離這個值的部分才打折（心情 60 的人不受影響） */
export const ACADEMY_FESTIVAL_MOOD_NEUTRAL = 60;
/** 心情偏離中心值的部分只算這個比例（%） */
export const ACADEMY_FESTIVAL_MOOD_PULL_PCT = 35;
/** 五維權重（%，合計 100） */
export const ACADEMY_FESTIVAL_STAT_WEIGHT_PCT: Readonly<Record<AcademyStatKey, number>> = {
    cha: 40,
    int: 20,
    lea: 15,
    pol: 15,
    str: 10,
};
/** 運氣每回合上下限（%，整數均勻） */
export const ACADEMY_FESTIVAL_LUCK_PCT = 8;
/** 今日手感上下限（%，整數均勻，每人每場一個值） */
export const ACADEMY_FESTIVAL_FORM_PCT = 14;

export type AcademyFestivalFormTier = 'good' | 'even' | 'bad';

/** 手感分三檔給畫面：上下各三分之一多一點算好／差 */
export function festivalFormTier(formPct: number): AcademyFestivalFormTier {
    const edge = Math.ceil(ACADEMY_FESTIVAL_FORM_PCT / 3);
    return formPct >= edge ? 'good' : formPct <= -edge ? 'bad' : 'even';
}

export interface AcademyFestivalContestant {
    readonly id: string;
    /** 五維，每項 0–100 */
    readonly stats: Readonly<AcademyStats>;
    /** 存檔心情 0–100 */
    readonly mood: number;
}

export interface AcademyFestivalReward {
    readonly knowledgePoints: number;
    readonly affinityGain: number;
    /** 是否算得獎（前三名） */
    readonly awarded: boolean;
    /** 第 1 名勝利舞台旗標 */
    readonly winStage: boolean;
}

export interface AcademyFestivalContestResult {
    /** 學員每回合分數（畫面滾動用，順序即回合 1–4） */
    readonly roundScores: readonly number[];
    /** 學員每回合的文案鍵（ui.academy.festival.r<n>.<win|normal|lose>） */
    readonly roundNarrationKeys: readonly string[];
    /** 8 人總分，index 與傳入順序一致（0 = 學員） */
    readonly totals: readonly number[];
    readonly playerTotal: number;
    /** 學員名次 1–8 */
    readonly rank: number;
    /** 8 人的今日手感（%），index 同 totals */
    readonly forms: readonly number[];
    readonly reward: AcademyFestivalReward;
}

const AWARD_TIERS: readonly { knowledgePoints: number; affinityGain: number }[] = [
    { knowledgePoints: 30, affinityGain: 6 },
    { knowledgePoints: 20, affinityGain: 4 },
    { knowledgePoints: 10, affinityGain: 2 },
];
const PARTICIPATION = { knowledgePoints: 5, affinityGain: 1 };

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function assertFinite(value: number, label: string): void {
    if (!Number.isFinite(value)) throw new Error(`AcademyFestivalContest: ${label} 必須是有限數`);
}

/** 五維加權分（0–100）。各項先夾在 0–100。 */
export function festivalStatScore(stats: Readonly<AcademyStats>): number {
    let total = 0;
    for (const key of Object.keys(ACADEMY_FESTIVAL_STAT_WEIGHT_PCT) as AcademyStatKey[]) {
        const v = stats[key];
        assertFinite(v, `五維 ${key}`);
        total += ACADEMY_FESTIVAL_STAT_WEIGHT_PCT[key] * clamp(v, 0, 100);
    }
    return total / 100;
}

/** 單回合分數：(70% 五維 + 30% 心情) × (1 + 手感%) × (1 + 運氣%)。心情夾在 0–100 再向中心值收攏。 */
export function festivalTurnScore(statScore: number, mood: number, luckPct: number, formPct = 0): number {
    const felt = ACADEMY_FESTIVAL_MOOD_NEUTRAL + (clamp(mood, 0, 100) - ACADEMY_FESTIVAL_MOOD_NEUTRAL) * ACADEMY_FESTIVAL_MOOD_PULL_PCT / 100;
    const base = (ACADEMY_FESTIVAL_STAT_SHARE_PCT * statScore + ACADEMY_FESTIVAL_MOOD_SHARE_PCT * felt) / 100;
    return base * (100 + formPct) / 100 * (100 + luckPct) / 100;
}

/**
 * 依種子跑 N 人（N ≥ 2）的今日手感與各回合分數；不做名次與獎勵。
 * 抽樣順序固定：先每人手感（依 index），再回合 → 人員 index 的運氣，同種子必得同結果。
 */
export function playAcademyFestivalMatch(
    seedHex: string,
    field: readonly AcademyFestivalContestant[],
): { forms: number[]; scores: number[][] } {
    if (field.length < 2) throw new Error('AcademyFestivalContest: 至少需要 2 人');
    const rng = new AcademyRng(seedHex);
    const stat = field.map(c => festivalStatScore(c.stats));
    for (const c of field) assertFinite(c.mood, `心情 ${c.id}`);
    const roll = (pct: number, label: string): number => rng.nextInt(2 * pct + 1, label) - pct;
    const forms = field.map((_, i) => roll(ACADEMY_FESTIVAL_FORM_PCT, `festival-form-e${i}`));
    const scores: number[][] = field.map(() => []);
    for (let r = 0; r < ACADEMY_FESTIVAL_CONTEST_ROUNDS; r++) {
        for (let i = 0; i < field.length; i++) {
            scores[i].push(festivalTurnScore(stat[i], field[i].mood, roll(ACADEMY_FESTIVAL_LUCK_PCT, `festival-luck-r${r}-e${i}`), forms[i]));
        }
    }
    return { forms, scores };
}

/** 只要各回合分數時用 */
export function playAcademyFestivalRounds(
    seedHex: string,
    field: readonly AcademyFestivalContestant[],
): number[][] {
    return playAcademyFestivalMatch(seedHex, field).scores;
}

function totalOf(list: readonly number[]): number {
    let t = 0;
    for (const v of list) t += v;
    return t;
}

/** 名次（1 起）對應的獎勵 */
export function festivalRewardOfRank(rank: number): AcademyFestivalReward {
    const awarded = rank <= AWARD_TIERS.length;
    const tier = awarded ? AWARD_TIERS[rank - 1] : PARTICIPATION;
    return { knowledgePoints: tier.knowledgePoints, affinityGain: tier.affinityGain, awarded, winStage: rank === 1 };
}

/** 8 人排名賽（field[0] 為學員）。 */
export function runAcademyFestivalContest(
    seedHex: string,
    field: readonly AcademyFestivalContestant[],
): AcademyFestivalContestResult {
    if (field.length !== ACADEMY_FESTIVAL_FIELD_SIZE) {
        throw new Error(`AcademyFestivalContest: 必須正好 ${ACADEMY_FESTIVAL_FIELD_SIZE} 人，收到 ${field.length}`);
    }
    const { forms, scores } = playAcademyFestivalMatch(seedHex, field);
    const totals = scores.map(totalOf);
    const order = field.map((_, i) => i).sort((a, b) => totals[b] - totals[a] || a - b);
    const rank = order.indexOf(0) + 1;

    const roundScores = scores[0];
    const roundNarrationKeys: string[] = [];
    for (let r = 0; r < ACADEMY_FESTIVAL_CONTEST_ROUNDS; r++) {
        const mine = scores[0][r];
        let higher = 0;
        for (let i = 1; i < field.length; i++) if (scores[i][r] > mine) higher++;
        const roundRank = higher + 1;
        const outcome: AcademyAutumnFestivalOutcome = roundRank === 1
            ? 'win'
            : roundRank === field.length ? 'lose' : 'normal';
        const key = festivalRoundNarration((r + 1) as AcademyAutumnFestivalRound, outcome);
        roundNarrationKeys.push(key as string);
    }

    const reward = festivalRewardOfRank(rank);
    return {
        roundScores,
        roundNarrationKeys,
        totals,
        playerTotal: totals[0],
        rank,
        forms,
        reward,
    };
}

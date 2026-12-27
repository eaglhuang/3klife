// @spec-source → 學府「同窗勁敵」：每間學府一位勁敵，期中、期末與玩家比分數（PM 提案，數值待校準）
/**
 * AcademyRival — 同窗勁敵（純邏輯，不依賴 cc，不接畫面／Flow）。
 *
 * 勁敵五維 = 基礎值 + 每回合成長 × 回合數（上限：勁敵自己的 statCap，沒寫用共用值）；分數 = 五維總和 + 考試加成。
 * 玩家分數與勁敵分數相差在 drawMargin 內視為平手。數值全在 academy-rivals.json。
 */
import rivalsJson from '../../../../resources/data/academy-rivals.json';
import { ACADEMY_STAT_KEYS, ACADEMY_TOTAL_TURNS, type AcademyStateSnapshot, type AcademyStatKey, type AcademyStats } from './AcademyTypes';
import { ACADEMY_GROWTH_RULES } from './AcademyGrowthRules';
import { AcademyRng } from './AcademyDeterministicRng';
import { deriveRngSeed } from '../../../shared/foundation/DeterministicRng';

export type AcademyRivalExam = 'midterm' | 'final';
/** 勝負為玩家視角。 */
export type AcademyRivalOutcome = 'win' | 'lose' | 'draw';

export interface AcademyRivalCurve { base: number; perRound: number }
export interface AcademyRivalDef {
    id: string;
    nameKey: string;
    introKey: string;
    /** 這位勁敵自己的單項上限；沒寫就用共用的 statCap。 */
    statCap?: number;
    curve: Record<AcademyStatKey, AcademyRivalCurve>;
    lineKeys: Record<string, string>;
    /** 台詞池（勝利 4／落敗 4／平手 2 句，鍵為 i18n 鍵）；畫面未接，純資料。 */
    linePools?: Record<AcademyRivalOutcome, string[]>;
    /** 期末對決結果加料台詞（勝、落各 2 句，鍵為 i18n 鍵）；與 lineKeys 的 final_win／final_lose 合併抽選。 */
    finalLinePools?: Record<'win' | 'lose', string[]>;
}
/** 同代三種共用成長曲線（旗標關閉時不生效）：早熟＝期中強、期末緩；大器晚成＝期中弱、期末強；穩定＝現有曲線（不另列）。 */
export interface AcademyRivalShapeCurves {
    enabled: boolean;
    /** 早熟：對期中的分數偏移（正＝比現有曲線強） */
    early: { midtermDelta: number; finalDelta: number };
    /** 大器晚成：對期中的分數偏移（期末偏移必須 ≤ 0，否則期末兩位取高會變難） */
    late: { midtermDelta: number; finalDelta: number };
}
export interface AcademyRivalRules {
    schemaVersion: number;
    drawMargin: number;
    statCap: number;
    exams: Record<AcademyRivalExam, { scoreBonus: number }>;
    shapeCurves?: AcademyRivalShapeCurves;
    rivals: Record<string, AcademyRivalDef>;
}

export const ACADEMY_RIVAL_RULES: AcademyRivalRules = rivalsJson as unknown as AcademyRivalRules;

export interface AcademyRivalResult {
    schoolId: string;
    exam: AcademyRivalExam;
    round: number;
    rivalScore: number;
    playerScore: number;
    outcome: AcademyRivalOutcome;
    /** 台詞 i18n 鍵（勁敵對玩家說的話）。 */
    lineKey: string;
    rivalNameKey: string;
}

/** 取得學府的勁敵；未知學府回傳 null。 */
export function getAcademyRival(schoolId: string): AcademyRivalDef | null {
    return ACADEMY_RIVAL_RULES.rivals[schoolId] ?? null;
}

/** 勁敵在第 round 回合的五維（round 小於 0 以 0 計；超過上限截在 statCap）。 */
export function rivalStatsAtRound(schoolId: string, round: number): AcademyStats | null {
    const rival = getAcademyRival(schoolId);
    if (!rival) return null;
    const r = Math.max(0, Math.floor(Number.isFinite(round) ? round : 0));
    const cap = rival.statCap ?? ACADEMY_RIVAL_RULES.statCap;
    const out = {} as AcademyStats;
    for (const k of ACADEMY_STAT_KEYS) {
        const c = rival.curve[k];
        out[k] = Math.min(cap, Math.round(c.base + c.perRound * r));
    }
    return out;
}

/** 勁敵在第 round 回合、該場考試的分數；未知學府回傳 0。 */
export function rivalScoreAtRound(schoolId: string, round: number, exam: AcademyRivalExam): number {
    const stats = rivalStatsAtRound(schoolId, round);
    if (!stats) return 0;
    let sum = 0;
    for (const k of ACADEMY_STAT_KEYS) sum += stats[k];
    return sum + (ACADEMY_RIVAL_RULES.exams[exam]?.scoreBonus ?? 0);
}

/**
 * 台詞鍵：期中與平手直接取 lineKeys；期末勝負則把 lineKeys 的 final_win／final_lose
 * 與 finalLinePools 合併成候選，由 rng（0 以上、未滿 1）抽一句。
 * rng 必須由呼叫端注入（學府確定性 rng 衍生），不提供預設值，避免防 SL 失效（PROG-2-12564）。
 */
export function pickRivalLineKey(
    rival: AcademyRivalDef,
    exam: AcademyRivalExam,
    outcome: AcademyRivalOutcome,
    rng: () => number,
): string {
    const base = rival.lineKeys[`${exam}_${outcome}`];
    if (exam !== 'final' || outcome === 'draw') return base;
    const extra = rival.finalLinePools?.[outcome] ?? [];
    const candidates = [base, ...extra];
    const idx = Math.min(candidates.length - 1, Math.max(0, Math.floor(rng() * candidates.length)));
    return candidates[idx];
}

/** 每屆同代宿敵人數上限（12/20 定案：每屆 3 位）。 */
export const ACADEMY_RIVAL_ROSTER_SIZE = 3;
/** 同代篩選的年紀差上限（±2 歲）。 */
export const ACADEMY_RIVAL_AGE_WINDOW = 2;

/** 同代宿敵候選人：id 與年紀（人選資料由呼叫端提供；純邏輯不讀武將表）。 */
export interface AcademyRivalCandidate {
    id: string;
    age: number;
}

/**
 * 抽本屆同代宿敵：年紀差在 ±2 歲內、未遇過（usedRivalIds）、同 id 去重；打亂後取至多 3 位。
 * 候選不足 3 位就有幾位用幾位；0 位回空陣列（畫面不顯示）。childAge 缺值（舊檔）視為無法篩選，回空陣列。
 * rng 必須由呼叫端注入（防 SL；不提供預設值）。
 */
export function pickRivalRoster(
    candidates: readonly AcademyRivalCandidate[],
    childAge: number | undefined,
    usedRivalIds: readonly string[],
    rng: () => number,
): string[] {
    if (childAge === undefined || !Number.isFinite(childAge)) return [];
    const used = new Set(usedRivalIds);
    const seen = new Set<string>();
    const pool: string[] = [];
    for (const c of candidates) {
        if (!c || typeof c.id !== 'string' || c.id.length === 0 || !Number.isFinite(c.age)) continue;
        if (Math.abs(c.age - childAge) > ACADEMY_RIVAL_AGE_WINDOW) continue;
        if (used.has(c.id) || seen.has(c.id)) continue;
        seen.add(c.id);
        pool.push(c.id);
    }
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.min(i, Math.max(0, Math.floor(rng() * (i + 1))));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, ACADEMY_RIVAL_ROSTER_SIZE);
}

/**
 * 同代三種曲線的對手分數（旗標關閉＝現有單一對手，與 rivalScoreAtRound 逐位相同）。
 * 開啟後：期中對早熟曲線；期末對大器晚成與穩定兩位，取較高分（兩位都不高於穩定，期末不變難）。
 */
export function shapedRivalScore(schoolId: string, round: number, exam: AcademyRivalExam): number {
    const base = rivalScoreAtRound(schoolId, round, exam);
    const cfg = ACADEMY_RIVAL_RULES.shapeCurves;
    if (!cfg?.enabled) return base;
    if (exam === 'midterm') return base + cfg.early.midtermDelta;
    return Math.max(base + cfg.late.finalDelta, base);
}

/** 玩家分數對勁敵：回傳勝負與台詞鍵；未知學府回傳 null。 */
export function resolveRivalExam(
    schoolId: string,
    round: number,
    exam: AcademyRivalExam,
    playerScore: number,
    rng: () => number,
): AcademyRivalResult | null {
    const rival = getAcademyRival(schoolId);
    if (!rival) return null;
    const rivalScore = shapedRivalScore(schoolId, round, exam);
    const diff = playerScore - rivalScore;
    const margin = ACADEMY_RIVAL_RULES.drawMargin;
    const outcome: AcademyRivalOutcome = Math.abs(diff) <= margin ? 'draw' : diff > 0 ? 'win' : 'lose';
    return {
        schoolId,
        exam,
        round,
        rivalScore,
        playerScore,
        outcome,
        lineKey: pickRivalLineKey(rival, exam, outcome, rng),
        rivalNameKey: rival.nameKey,
    };
}

/** 勁敵這場贏了就把回合記進快照（同回合不重複記）；回新快照，非勝場或沒有結果原樣回傳。 */
export function withRivalWinRecorded(snapshot: Readonly<AcademyStateSnapshot>, result: Readonly<AcademyRivalResult> | null): AcademyStateSnapshot {
    if (!result || result.outcome !== 'win') return snapshot as AcademyStateSnapshot;
    const turns = snapshot.rivalWinTurns ?? [];
    if (turns.indexOf(result.round) >= 0) return snapshot as AcademyStateSnapshot;
    return { ...snapshot, rivalWinTurns: [...turns, result.round] };
}

/**
 * 期中、期末（最後一回合）的勁敵比分：只在「讓該回合結束的那一步」比一次；同回合的清談、相遇、打斷點等步驟為 null。
 * 回合結束＝回合號前進，或（末回合不前進）回合總分紀錄多一筆；不分是訓練、休息、外出或療養收尾。
 * 台詞抽選走學府確定性 rng（由 prngSeedHex 衍生，SL 重播結果一致；PROG-2-12564）。
 * 原在 AcademyFlowController，PROG-2-12700 搬進純規則，伺服器重演 academy.step 用同一份。
 */
export function rivalResultOf(prev: Readonly<AcademyStateSnapshot>, next: Readonly<AcademyStateSnapshot>): AcademyRivalResult | null {
    const exam: AcademyRivalExam | null = prev.currentTurn === ACADEMY_GROWTH_RULES.midtermGoal.turn ? 'midterm'
        : prev.currentTurn === ACADEMY_TOTAL_TURNS ? 'final' : null;
    if (!exam) return null;
    const turnEnded = next.currentTurn > prev.currentTurn
        || (next.turnTotalHistory?.length ?? 0) > (prev.turnTotalHistory?.length ?? 0);
    if (!turnEnded) return null;
    const total = ACADEMY_STAT_KEYS.reduce((sum, key) => sum + next.stats[key], 0);
    const session = new AcademyRng(deriveRngSeed(prev.prngSeedHex, 'academy-rival', prev.currentTurn, exam));
    const rng = (): number => session.nextUint32('rival-line') / 0x100000000;
    return resolveRivalExam(next.academyId, prev.currentTurn, exam, total, rng);
}

// @spec-source → 生活技能最小練習小遊戲細則（包 5）；資料 assets/resources/data/life-skill-practice-mini.json；PROG-2-10534
/**
 * LifeSkillPracticeEngine.ts — 生活技能 30 秒最小練習的成敗判定與經驗結算（純函式，不依賴 cc、不碰 UI）
 *
 * 輸入是「一次練習的表現摘要」（敲中幾次、斷線與否、失誤幾次…），由遊戲端的輸入層負責量測；
 * 本模組只依規則把表現換成 success / draw / fail，再結算經驗：
 *   exp = floor(baseExp × outcomeMul) + round(maxBonusExp × bonusRatio)
 *
 * bonusRatio（0～1）對應細則中的 comboBonus／aromaBonus 等加成；細則未定義其量測方式，
 * 呼叫端若已量測就直接傳入；未傳入時改由注入的 rng 抽取，確保同種子結果可重現。
 */

export type PracticeGameId = 'smithing' | 'fishing' | 'cooking' | 'medicine' | 'calligraphy' | 'tea' | 'pack' | 'timing';
export type PracticeOutcome = 'success' | 'draw' | 'fail';

export const PRACTICE_GAME_IDS: readonly PracticeGameId[] = ['smithing', 'fishing', 'cooking', 'medicine', 'calligraphy', 'tea', 'pack', 'timing'];

interface PracticeRuleBase {
    baseExp: number;
    maxBonusExp: number;
}

export interface SmithingRule extends PracticeRuleBase {
    input: string;
    targetHits: number;
    successHitsMin: number;
    drawHitsMin: number;
}

export interface FishingRule extends PracticeRuleBase {
    input: string;
    targetProgress: number;
    drawProgressMin: number;
}

export interface CookingRule extends PracticeRuleBase {
    input: string;
    rounds: number;
    reactionWindowSec: number;
    maxMistakesForDraw: number;
}

export interface MedicineRule extends PracticeRuleBase {
    input: string;
    choicesCount: number;
    pickCount: number;
}

export interface CalligraphyRule extends PracticeRuleBase {
    input: string;
    strokes: number;
    drawStrokesMin: number;
}

/** 斟茶（重用商店茶館 mkt_teahouse 的倒茶玩法）；水位分級由呼叫端依商店資料算好後傳入。 */
export interface TeaRule extends PracticeRuleBase {
    input: string;
}

export type TeaTier = 'good' | 'ok' | 'bad';

/** 採買裝籃（重用商店市井大街 mkt_grocery 的 pack 玩法）；容量與門檻由呼叫端依商店資料傳入。 */
export interface PackRule extends PracticeRuleBase {
    input: string;
}

/** 通用按時機練習：所有沒有專屬小遊戲的生活技能共用；節奏與紅區參數由資料檔提供 */
export interface TimingRule extends PracticeRuleBase {
    input: string;
    taps: number;
    periodSec: number;
    hotMin: number;
    hotMax: number;
    successHitsMin: number;
    drawHitsMin: number;
}

export interface LifeSkillPracticeConfig {
    schema: string;
    id: string;
    provisional: boolean;
    durationSecMax: number;
    outcomeMultipliers: Record<PracticeOutcome, number>;
    games: {
        smithing: SmithingRule;
        fishing: FishingRule;
        cooking: CookingRule;
        medicine: MedicineRule;
        calligraphy: CalligraphyRule;
        tea: TeaRule;
        pack: PackRule;
        timing: TimingRule;
    };
}

/** 一次練習的表現摘要；bonusRatio 省略時由 rng 抽取。 */
export type PracticePerformance =
    | { game: 'smithing'; hits: number; bonusRatio?: number }
    | { game: 'fishing'; progress: number; snapped: boolean; bonusRatio?: number }
    | { game: 'cooking'; roundsCleared: number; mistakes: number; bonusRatio?: number }
    | { game: 'medicine'; picked: number; correct: number; harmful: number; bonusRatio?: number }
    | { game: 'calligraphy'; strokesDone: number; strokesClean: number; inkBroken: boolean; bonusRatio?: number }
    | { game: 'tea'; tier: TeaTier; spilled: boolean; bonusRatio?: number }
    | { game: 'pack'; tier: TeaTier; overweight: boolean; bonusRatio?: number }
    | { game: 'timing'; hits: number; bonusRatio?: number };

/** 技能經驗的來源：練習小遊戲，或大街上的打工、聽書 */
export type PracticeExpSource = PracticeGameId | 'workshop' | 'storytelling';

export interface PracticeResult {
    game: PracticeExpSource;
    outcome: PracticeOutcome;
    bonusRatio: number;
    exp: number;
}

const SCHEMA = 'life-skill-practice-mini.v1';

function fail(msg: string): never {
    throw new Error(`[LifeSkillPracticeEngine] ${msg}`);
}

function isFiniteNumber(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v);
}

function requireNumber(obj: Record<string, unknown>, key: string, where: string, min = 0): number {
    const v = obj[key];
    if (!isFiniteNumber(v) || v < min) fail(`${where}.${key} 必須為 ≥${min} 的數字`);
    return v;
}

function requireRecord(v: unknown, where: string): Record<string, unknown> {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(`${where} 必須為物件`);
    return v as Record<string, unknown>;
}

/** 驗證並收斂 JSON 資料；欄位缺漏或型別錯誤即丟出例外，不默默補值。 */
export function parseLifeSkillPracticeConfig(raw: unknown): LifeSkillPracticeConfig {
    const root = requireRecord(raw, 'config');
    if (root.schema !== SCHEMA) fail(`schema 必須為 ${SCHEMA}`);
    if (typeof root.id !== 'string' || root.id.length === 0) fail('id 必須為非空字串');
    const multipliers = requireRecord(root.outcomeMultipliers, 'outcomeMultipliers');
    for (const k of ['success', 'draw', 'fail'] as const) requireNumber(multipliers, k, 'outcomeMultipliers');
    const games = requireRecord(root.games, 'games');

    const readBase = (g: Record<string, unknown>, where: string): PracticeRuleBase => ({
        baseExp: requireNumber(g, 'baseExp', where),
        maxBonusExp: requireNumber(g, 'maxBonusExp', where),
    });
    const sm = requireRecord(games.smithing, 'games.smithing');
    const fi = requireRecord(games.fishing, 'games.fishing');
    const co = requireRecord(games.cooking, 'games.cooking');
    const me = requireRecord(games.medicine, 'games.medicine');
    const ca = requireRecord(games.calligraphy, 'games.calligraphy');
    const te = requireRecord(games.tea, 'games.tea');
    const pk = requireRecord(games.pack, 'games.pack');
    const tm = requireRecord(games.timing, 'games.timing');

    return {
        schema: SCHEMA,
        id: root.id,
        provisional: root.provisional === true,
        durationSecMax: requireNumber(root, 'durationSecMax', 'config'),
        outcomeMultipliers: {
            success: multipliers.success as number,
            draw: multipliers.draw as number,
            fail: multipliers.fail as number,
        },
        games: {
            smithing: {
                input: String(sm.input),
                ...readBase(sm, 'games.smithing'),
                targetHits: requireNumber(sm, 'targetHits', 'games.smithing'),
                successHitsMin: requireNumber(sm, 'successHitsMin', 'games.smithing'),
                drawHitsMin: requireNumber(sm, 'drawHitsMin', 'games.smithing'),
            },
            fishing: {
                input: String(fi.input),
                ...readBase(fi, 'games.fishing'),
                targetProgress: requireNumber(fi, 'targetProgress', 'games.fishing'),
                drawProgressMin: requireNumber(fi, 'drawProgressMin', 'games.fishing'),
            },
            cooking: {
                input: String(co.input),
                ...readBase(co, 'games.cooking'),
                rounds: requireNumber(co, 'rounds', 'games.cooking'),
                reactionWindowSec: requireNumber(co, 'reactionWindowSec', 'games.cooking'),
                maxMistakesForDraw: requireNumber(co, 'maxMistakesForDraw', 'games.cooking'),
            },
            medicine: {
                input: String(me.input),
                ...readBase(me, 'games.medicine'),
                choicesCount: requireNumber(me, 'choicesCount', 'games.medicine'),
                pickCount: requireNumber(me, 'pickCount', 'games.medicine'),
            },
            calligraphy: {
                input: String(ca.input),
                ...readBase(ca, 'games.calligraphy'),
                strokes: requireNumber(ca, 'strokes', 'games.calligraphy'),
                drawStrokesMin: requireNumber(ca, 'drawStrokesMin', 'games.calligraphy'),
            },
            tea: {
                input: String(te.input),
                ...readBase(te, 'games.tea'),
            },
            pack: {
                input: String(pk.input),
                ...readBase(pk, 'games.pack'),
            },
            timing: {
                input: String(tm.input),
                ...readBase(tm, 'games.timing'),
                taps: requireNumber(tm, 'taps', 'games.timing', 1),
                periodSec: requireNumber(tm, 'periodSec', 'games.timing', 0.1),
                hotMin: requireNumber(tm, 'hotMin', 'games.timing'),
                hotMax: requireNumber(tm, 'hotMax', 'games.timing'),
                successHitsMin: requireNumber(tm, 'successHitsMin', 'games.timing'),
                drawHitsMin: requireNumber(tm, 'drawHitsMin', 'games.timing'),
            },
        },
    };
}

/** 依細則判定成敗（不含經驗）。 */
export function judgePractice(config: LifeSkillPracticeConfig, perf: PracticePerformance): PracticeOutcome {
    switch (perf.game) {
        case 'smithing': {
            const r = config.games.smithing;
            if (perf.hits >= r.successHitsMin) return 'success';
            if (perf.hits >= r.drawHitsMin) return 'draw';
            return 'fail';
        }
        case 'fishing': {
            const r = config.games.fishing;
            if (perf.snapped) return 'fail';
            if (perf.progress >= r.targetProgress) return 'success';
            if (perf.progress >= r.drawProgressMin) return 'draw';
            return 'fail';
        }
        case 'cooking': {
            const r = config.games.cooking;
            if (perf.roundsCleared < r.rounds) return 'fail';
            if (perf.mistakes === 0) return 'success';
            if (perf.mistakes <= r.maxMistakesForDraw) return 'draw';
            return 'fail';
        }
        case 'medicine': {
            const r = config.games.medicine;
            if (perf.correct === r.pickCount) return 'success';
            if (perf.picked === r.pickCount && perf.correct === 1 && perf.harmful === 0) return 'draw';
            return 'fail';
        }
        case 'timing': {
            const r = config.games.timing;
            if (perf.hits >= r.successHitsMin) return 'success';
            if (perf.hits >= r.drawHitsMin) return 'draw';
            return 'fail';
        }
        case 'calligraphy': {
            const r = config.games.calligraphy;
            if (perf.inkBroken) return 'fail';
            if (perf.strokesDone === r.strokes && perf.strokesClean === r.strokes) return 'success';
            if (perf.strokesDone >= r.drawStrokesMin) return 'draw';
            return 'fail';
        }
        case 'pack': {
            if (perf.overweight) return 'fail';
            if (perf.tier === 'good') return 'success';
            if (perf.tier === 'ok') return 'draw';
            return 'fail';
        }
        case 'tea': {
            if (perf.spilled) return 'fail';
            if (perf.tier === 'good') return 'success';
            if (perf.tier === 'ok') return 'draw';
            return 'fail';
        }
    }
}

/** 經驗結算：exp = floor(baseExp × outcomeMul) + round(maxBonusExp × bonusRatio)。bonusRatio 會被夾在 0～1。 */
export function computePracticeExp(
    config: LifeSkillPracticeConfig,
    game: PracticeGameId,
    outcome: PracticeOutcome,
    bonusRatio: number,
): number {
    const rule = config.games[game];
    const ratio = Math.min(1, Math.max(0, Number.isFinite(bonusRatio) ? bonusRatio : 0));
    const base = Math.floor(rule.baseExp * config.outcomeMultipliers[outcome]);
    // 失敗不給加成：否則表現分高的失敗會拿得比平手多
    const bonus = outcome === 'fail' ? 0 : Math.round(rule.maxBonusExp * ratio);
    return base + bonus;
}

/**
 * 完整結算一次練習。rng 為注入的亂數來源（0 ≤ x < 1），僅在 perf.bonusRatio 未給時使用；
 * 同一 rng 狀態與同一輸入必得同一結果。
 */
export function resolvePractice(
    config: LifeSkillPracticeConfig,
    perf: PracticePerformance,
    rng: () => number,
): PracticeResult {
    const outcome = judgePractice(config, perf);
    const bonusRatio = perf.bonusRatio !== undefined ? perf.bonusRatio : rng();
    const ratio = Math.min(1, Math.max(0, bonusRatio));
    return {
        game: perf.game,
        outcome,
        bonusRatio: ratio,
        exp: computePracticeExp(config, perf.game, outcome, ratio),
    };
}

/**
 * LineageNextRunGoals — 二周目傳承目標推薦（純函式，不依賴 cc，本檔尚未接畫面）。
 *
 * 輸入：道場已有的因子與師恩（即 LineageAcademyBridge 的輸出 LineageAcademyInput）。
 * 輸出：下一局最值得追的 3 個目標，每個附一個文案鍵（理由），文案在
 * assets/resources/data/lineage-next-run-goals.json 內提供四語系。
 *
 * 評分規則（分數越高越優先，同分依固定順序）：
 * - gratitude：尚未結下師恩 3 分；師恩等級低於門檻 2 分；已足夠 0 分。
 * - pool-breadth：傳承池每缺一種可進池的顏色 2 分。
 * - top-star：傳承池最高星數離目標星數的差距（最多 4 分）。
 * - title：尚未取得學府結業稱號 1 分。
 *
 * 數值在 lineage-next-run-goals.json（建議值，待 PM 校準）。
 */
import rawGoals from '../../../resources/data/lineage-next-run-goals.json';
import { LINEAGE_ACADEMY_BRIDGE_CONFIG, EMPTY_LINEAGE_ACADEMY_INPUT, type LineageAcademyInput } from './LineageAcademyBridge';

export type LineageNextRunGoalId = 'gratitude' | 'pool-breadth' | 'top-star' | 'title';

export type LineageGoalLanguage = 'zh-TW' | 'zh-CN' | 'en' | 'ja';

export interface LineageNextRunGoalsConfig {
    readonly schemaVersion: number;
    /** 師恩等級低於此值視為「偏低」 */
    readonly gratitudeLowLevel: number;
    /** 傳承池因子的目標星數 */
    readonly topStarTarget: number;
    /** 理由文案鍵 → 四語系文字 */
    readonly reasons: Readonly<Record<string, Readonly<Record<LineageGoalLanguage, string>>>>;
}

export const LINEAGE_NEXT_RUN_GOALS_CONFIG = rawGoals as unknown as LineageNextRunGoalsConfig;

/** 推薦結果：一個目標、它的分數與一句理由（文案鍵，參數見 params） */
export interface LineageNextRunGoal {
    readonly goalId: LineageNextRunGoalId;
    readonly score: number;
    readonly reasonKey: string;
    /** 文案內可替換的數值，目前只有 count（缺幾種顏色） */
    readonly params: Readonly<Record<string, number>>;
}

/** 推薦數量 */
export const LINEAGE_NEXT_RUN_GOAL_COUNT = 3;

function nonNegInt(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function gratitudeGoal(input: LineageAcademyInput, cfg: LineageNextRunGoalsConfig): LineageNextRunGoal {
    const level = nonNegInt(input.gratitudeLevel);
    if (level === 0) {
        return { goalId: 'gratitude', score: 3, reasonKey: 'gratitude.none', params: {} };
    }
    if (level < cfg.gratitudeLowLevel) {
        return { goalId: 'gratitude', score: 2, reasonKey: 'gratitude.low', params: { level } };
    }
    return { goalId: 'gratitude', score: 0, reasonKey: 'gratitude.ok', params: { level } };
}

function breadthGoal(input: LineageAcademyInput, poolColors: readonly string[]): LineageNextRunGoal {
    const have = new Set(input.poolFactors.map(f => f.color));
    const count = poolColors.filter(c => !have.has(c)).length;
    return {
        goalId: 'pool-breadth',
        score: count * 2,
        reasonKey: count > 0 ? 'breadth.missing' : 'breadth.full',
        params: { count },
    };
}

function topStarGoal(input: LineageAcademyInput, cfg: LineageNextRunGoalsConfig): LineageNextRunGoal {
    const top = input.poolFactors.reduce((max, f) => Math.max(max, nonNegInt(f.stars)), 0);
    const gap = Math.max(0, cfg.topStarTarget - top);
    return {
        goalId: 'top-star',
        score: gap,
        reasonKey: gap > 0 ? 'star.low' : 'star.ok',
        params: { stars: cfg.topStarTarget },
    };
}

function titleGoal(input: LineageAcademyInput): LineageNextRunGoal {
    const has = typeof input.graduationTitleId === 'string' && input.graduationTitleId.trim() !== '';
    return {
        goalId: 'title',
        score: has ? 0 : 1,
        reasonKey: has ? 'title.have' : 'title.missing',
        params: {},
    };
}

/**
 * 推薦下一局的傳承目標：回傳分數最高的 3 個（同分依 gratitude → pool-breadth → top-star → title）。
 * 純函式：不改輸入、不寫存檔、同一輸入永遠得到同一結果。
 */
export function recommendLineageNextRunGoals(
    input: LineageAcademyInput | null | undefined,
    bridgeColors: readonly string[] = LINEAGE_ACADEMY_BRIDGE_CONFIG.poolColors,
    config: LineageNextRunGoalsConfig = LINEAGE_NEXT_RUN_GOALS_CONFIG,
): LineageNextRunGoal[] {
    const safe: LineageAcademyInput = input
        ? { ...EMPTY_LINEAGE_ACADEMY_INPUT, ...input, poolFactors: Array.isArray(input.poolFactors) ? input.poolFactors : [] }
        : EMPTY_LINEAGE_ACADEMY_INPUT;
    const candidates = [
        gratitudeGoal(safe, config),
        breadthGoal(safe, bridgeColors),
        topStarGoal(safe, config),
        titleGoal(safe),
    ];
    return candidates
        .map((goal, order) => ({ goal, order }))
        .sort((a, b) => b.goal.score - a.goal.score || a.order - b.order)
        .slice(0, LINEAGE_NEXT_RUN_GOAL_COUNT)
        .map(x => x.goal);
}

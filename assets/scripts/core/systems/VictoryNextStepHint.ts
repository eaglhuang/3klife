// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605)；實作卡 PROG-2-11580
/**
 * VictoryNextStepHint — 首戰結算畫面的「下一步建議」（純邏輯，不依賴 cc）
 *
 * 只在首戰回傳一句建議的 i18n 鍵；非首戰回 null。判定只讀結算既有事實（勝負、撤退、星數、升級、新道具），
 * 不新增戰場規則。判定優先序與門檻在 data/victory-next-step-hint.json（資料驅動），文字在 i18n 四語系。
 *
 * 畫面接線（ResultPopup／VictoryResult）不在本模組內，待勝利彩帶卡合併後另開。
 */
import hintJson from '../../../resources/data/victory-next-step-hint.json';
import type { VictoryOutcome, VictoryRewards } from './BattleVictoryRewards';

/** 首戰結算事實；全部來自既有結算資料，缺值一律視為未達成 */
export interface NextStepFacts {
    /** 是否為首戰（呼叫端在寫入 firstBattleCleared 之前判定） */
    isFirstBattle: boolean;
    outcome: VictoryOutcome;
    /** 是否選擇撤退（撤退判定為戰敗） */
    retreated: boolean;
    stars: 0 | 1 | 2 | 3;
    /** 任一出戰武將升級 */
    leveledUp: boolean;
    /** 獲得任一道具或寶物（貨幣不算） */
    gainedNewItem: boolean;
}

export interface NextStepRuleWhen {
    outcome?: VictoryOutcome[];
    retreated?: boolean;
    leveledUp?: boolean;
    gainedNewItem?: boolean;
    /** 星數嚴格小於此值才成立 */
    starsBelow?: number;
}

export interface NextStepRule {
    id: string;
    when: NextStepRuleWhen;
    key: string;
}

export interface NextStepHintConfig {
    version: number;
    firstBattleOnly: boolean;
    rules: NextStepRule[];
}

export const NEXT_STEP_HINT_CONFIG = hintJson as unknown as NextStepHintConfig;

function ruleMatches(when: NextStepRuleWhen, facts: NextStepFacts): boolean {
    if (when.outcome && !when.outcome.includes(facts.outcome)) return false;
    if (when.retreated !== undefined && when.retreated !== facts.retreated) return false;
    if (when.leveledUp !== undefined && when.leveledUp !== facts.leveledUp) return false;
    if (when.gainedNewItem !== undefined && when.gainedNewItem !== facts.gainedNewItem) return false;
    if (when.starsBelow !== undefined && !(facts.stars < when.starsBelow)) return false;
    return true;
}

/**
 * 回傳首戰結算的「下一步建議」i18n 鍵；非首戰或無規則命中回 null。
 * 規則依 JSON 陣列順序判定，第一條命中者勝出。
 */
export function resolveNextStepHint(facts: NextStepFacts, config: NextStepHintConfig = NEXT_STEP_HINT_CONFIG): string | null {
    if (!facts.isFirstBattle) return null;
    if (config.firstBattleOnly === false) return null;
    for (const rule of config.rules) {
        if (ruleMatches(rule.when, facts)) return rule.key;
    }
    return null;
}

/**
 * 從既有結算結果組出 NextStepFacts（純函式）。
 * leveledUp 取自各出戰武將的 exp.levelUp；gainedNewItem 取自戰利品中的道具與寶物。
 */
export function nextStepFactsFromRewards(
    rewards: Pick<VictoryRewards, 'outcome' | 'stars' | 'exp' | 'loot'>,
    context: { isFirstBattle: boolean; retreated: boolean },
): NextStepFacts {
    return {
        isFirstBattle: context.isFirstBattle,
        outcome: rewards.outcome,
        retreated: context.retreated,
        stars: rewards.stars,
        leveledUp: rewards.exp.some(e => e.levelUp),
        gainedNewItem: rewards.loot.some(l => l.kind === 'item' || l.kind === 'treasure'),
    };
}

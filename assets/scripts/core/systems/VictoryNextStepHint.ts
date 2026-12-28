// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605)；實作卡 PROG-2-11580、PROG-2-11603
/**
 * VictoryNextStepHint — 結算畫面的「下一步建議」（純邏輯，不依賴 cc）
 *
 * 勝利、戰敗共用同一套規則與同一份 JSON：
 * - 勝利／平手：只在首戰回傳一句建議的 i18n 鍵（規則預設限首戰）；撤退專用句也只限首戰；
 * - 沒有敗因的戰敗（主動撤退、極速決戰）：每場都給通用戰敗句；
 * - 戰敗「怎麼贏」（PROG-2-11603）：依軍師診斷的第一敗因挑建議，規則標 scope=any，每場戰敗都給。
 * 判定只讀結算既有事實（勝負、撤退、星數、升級、新道具、敗因），不新增戰場規則。
 * 判定優先序與門檻在 data/victory-next-step-hint.json（資料驅動），文字在 i18n 四語系。
 *
 * 畫面顯示由 ui/core/ResultNextStepLine 負責（勝利版面與戰敗版面共用）。
 */
import hintJson from '../../../resources/data/victory-next-step-hint.json';
import type { VictoryOutcome, VictoryRewards } from './BattleVictoryRewards';
import type { DefeatReason } from './DefeatDiagnosis';

/** 敗因 id：與軍師診斷同一份（DefeatDiagnosis），不另造一套 */
export type DefeatCauseId = DefeatReason['id'];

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
    /** 戰敗的第一敗因（軍師診斷）；沒有診斷（撤退、極速決戰、勝利）就不填 */
    defeatCause?: DefeatCauseId | null;
}

export interface NextStepRuleWhen {
    outcome?: VictoryOutcome[];
    retreated?: boolean;
    leveledUp?: boolean;
    gainedNewItem?: boolean;
    /** 星數嚴格小於此值才成立 */
    starsBelow?: number;
    /** 第一敗因是其中之一才成立 */
    defeatCause?: DefeatCauseId[];
}

export interface NextStepRule {
    id: string;
    /** first-battle（預設）＝只限首戰；any＝每場都判定 */
    scope?: 'first-battle' | 'any';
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
    if (when.defeatCause && !(facts.defeatCause && when.defeatCause.includes(facts.defeatCause))) return false;
    return true;
}

/**
 * 回傳結算的「下一步建議」i18n 鍵；無規則命中回 null。
 * 規則依 JSON 陣列順序判定，第一條命中者勝出；非首戰只判定 scope=any 的規則（戰敗敗因建議）。
 */
export function resolveNextStepHint(facts: NextStepFacts, config: NextStepHintConfig = NEXT_STEP_HINT_CONFIG): string | null {
    if (config.firstBattleOnly === false) return null;
    for (const rule of config.rules) {
        if (!facts.isFirstBattle && rule.scope !== 'any') continue;
        if (ruleMatches(rule.when, facts)) return rule.key;
    }
    return null;
}

/**
 * 戰敗結算事實（PROG-2-11603）：勝負固定為 loss，星數 0；敗因取軍師診斷第一條（沒有診斷就是 null）。
 */
export function nextStepFactsFromDefeat(
    diagnosis: readonly Pick<DefeatReason, 'id'>[],
    context: { isFirstBattle: boolean; retreated: boolean },
): NextStepFacts {
    return {
        isFirstBattle: context.isFirstBattle,
        outcome: 'loss',
        retreated: context.retreated,
        stars: 0,
        leveledUp: false,
        gainedNewItem: false,
        defeatCause: diagnosis[0]?.id ?? null,
    };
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

// @spec-source → 學府缺口稽核 G11（機遇習得季初判定）；PM 裁決 12/07：機遇每季季初判定一次
/**
 * AcademyOpportunityTrigger — 季初機遇習得的觸發判定（純邏輯，不依賴 cc，不接畫面）。
 *
 * - 呼叫 AcademyOpportunitySkill.pickOpportunitySkill 做實際抽選（每季上限、奧義排除、已學排除、加權都在那裡）。
 * - 候選池取自 academy-tactic-tiers.json 的 tiers（扣掉奧義與已學會）；稀有度由
 *   academy-opportunity-skill-config.json 的 rarityByTier 對照（不用戰法庫的 rarityAccess）。
 * - 決定性：種子 = deriveRngSeed(rootSeedHex, 'academy-opportunity', seasonIndex)，同輸入同結果。
 * - 戰法已滿格（預設 ACADEMY_TACTIC_SLOTS）時不給、不消耗本季機遇次數、狀態不變，只回紀事鍵，不丟錯。
 * - 不寫存檔、不寫紀事、不接畫面：呼叫端依 journalKey 寫紀事，依 learnedTactics 更新戰法。
 */
import { deriveRngSeed } from '../../../shared/foundation/DeterministicRng';
import { ACADEMY_TACTIC_SLOTS } from './AcademyTypes';
import {
    pickOpportunitySkill,
    type AcademyOpportunityCandidate,
    type AcademyOpportunitySkillState,
} from './AcademyOpportunitySkill';
import { tacticBlockReason } from './AcademySkillPointLedger';
import { academyChronicleDescKey, academyChronicleTitleKey, type AcademyChronicle } from './AcademyTypes';
import tierJson from '../../../../resources/data/academy-tactic-tiers.json';
import opportunityJson from '../../../../resources/data/academy-opportunity-skill-config.json';

/** 紀事鍵：呼叫端依此寫入學府紀事（本檔不寫）。 */
export const ACADEMY_OPPORTUNITY_JOURNAL = {
    GRANTED: 'academy.opportunity.granted',
    SLOT_FULL: 'academy.opportunity.slotFull',
    SEASON_LIMIT: 'academy.opportunity.seasonLimit',
    NO_CANDIDATE: 'academy.opportunity.noCandidate',
} as const;

export type AcademyOpportunityTriggerOutcome = 'GRANTED' | 'SLOT_FULL' | 'SEASON_LIMIT_REACHED' | 'NO_CANDIDATE';

/** 候選池來源：戰法檔位表（id → small／medium／large）與奧義清單。 */
export interface AcademyOpportunityTierPool {
    readonly tiers: Readonly<Record<string, string>>;
    readonly secretTacticIds: readonly string[];
}

export interface AcademyOpportunityTriggerInput {
    /** 機遇狀態（已記錄各季習得季序號） */
    readonly state: AcademyOpportunitySkillState;
    /** 當前季序號（非負整數） */
    readonly seasonIndex: number;
    /** 目前已學會的戰法 id（依學會順序） */
    readonly learnedTactics: readonly string[];
    /** 根種子（任意字串，建議為學府根種子 hex）；同根種子同季同結果 */
    readonly rootSeedHex: string;
    /** 候選池；省略時使用 academy-tactic-tiers.json */
    readonly pool?: AcademyOpportunityTierPool;
    /** 檔位 → 稀有度；省略時使用 academy-opportunity-skill-config.json 的 rarityByTier */
    readonly rarityByTier?: Readonly<Record<string, string>>;
    /** 戰法格上限；省略時使用 ACADEMY_TACTIC_SLOTS */
    readonly slotCap?: number;
}

export interface AcademyOpportunityTriggerResult {
    readonly outcome: AcademyOpportunityTriggerOutcome;
    /** 本次習得的戰法 id；未習得為 null */
    readonly tacticId: string | null;
    /** 判定後的已學戰法（新陣列，不改傳入值） */
    readonly learnedTactics: string[];
    /** 判定後的機遇狀態（未消耗時與傳入相同內容） */
    readonly state: AcademyOpportunitySkillState;
    /** 紀事鍵，每種結果都有 */
    readonly journalKey: string;
}

const ROLL_TAG = 'academy-opportunity';

const DEFAULT_POOL: AcademyOpportunityTierPool = {
    tiers: tierJson.tiers as Record<string, string>,
    secretTacticIds: tierJson.secretTacticIds as string[],
};

const DEFAULT_RARITY_BY_TIER: Readonly<Record<string, string>> =
    (opportunityJson as { rarityByTier: Record<string, string> }).rarityByTier;

/** 由檔位池組裝候選；檔位無對照稀有度即丟錯（壞資料必須明確失敗）。 */
function buildCandidates(
    pool: AcademyOpportunityTierPool,
    rarityByTier: Readonly<Record<string, string>>,
    learned: ReadonlySet<string>,
): AcademyOpportunityCandidate[] {
    // 奧義／已學身分沿用戰法購買的同一判定（tacticBlockReason），不依呼叫端漏傳的名單
    const learnedIds = [...learned];
    const secretIds = pool.secretTacticIds;
    // 排序使候選順序與 JSON 書寫順序無關，讓同種子結果只依 id 決定
    return Object.keys(pool.tiers).sort().map((id) => {
        const tier = pool.tiers[id];
        if (!Object.prototype.hasOwnProperty.call(rarityByTier, tier)) {
            throw new Error(`AcademyOpportunityTrigger: 檔位 "${tier}"（戰法 ${id}）沒有稀有度對照`);
        }
        const block = tacticBlockReason(id, { learnedIds, secretIds });
        return {
            id,
            rarity: rarityByTier[tier],
            learned: block === 'learned',
            secret: block === 'secret',
        };
    });
}

/**
 * 季初判定一次機遇習得。
 * 順序：戰法已滿格 → SLOT_FULL（不消耗本季次數）；否則組候選並交給 pickOpportunitySkill。
 */
export function triggerSeasonOpportunity(input: AcademyOpportunityTriggerInput): AcademyOpportunityTriggerResult {
    const learnedTactics = [...input.learnedTactics];
    const cap = input.slotCap ?? ACADEMY_TACTIC_SLOTS;
    if (learnedTactics.length >= cap) {
        return {
            outcome: 'SLOT_FULL',
            tacticId: null,
            learnedTactics,
            state: input.state,
            journalKey: ACADEMY_OPPORTUNITY_JOURNAL.SLOT_FULL,
        };
    }

    const pool = input.pool ?? DEFAULT_POOL;
    const rarityByTier = input.rarityByTier ?? DEFAULT_RARITY_BY_TIER;
    const candidates = buildCandidates(pool, rarityByTier, new Set(learnedTactics));
    const seed = deriveRngSeed(input.rootSeedHex, ROLL_TAG, input.seasonIndex);

    const picked = pickOpportunitySkill(input.state, {
        seasonIndex: input.seasonIndex,
        candidates,
        seed,
    });

    if (picked.reason === 'GRANTED' && picked.granted !== null) {
        return {
            outcome: 'GRANTED',
            tacticId: picked.granted,
            learnedTactics: [...learnedTactics, picked.granted],
            state: picked.state,
            journalKey: ACADEMY_OPPORTUNITY_JOURNAL.GRANTED,
        };
    }
    if (picked.reason === 'SEASON_LIMIT_REACHED') {
        return {
            outcome: 'SEASON_LIMIT_REACHED',
            tacticId: null,
            learnedTactics,
            state: picked.state,
            journalKey: ACADEMY_OPPORTUNITY_JOURNAL.SEASON_LIMIT,
        };
    }
    return {
        outcome: 'NO_CANDIDATE',
        tacticId: null,
        learnedTactics,
        state: picked.state,
        journalKey: ACADEMY_OPPORTUNITY_JOURNAL.NO_CANDIDATE,
    };
}

/**
 * 季初習得的編年紀錄（只有 GRANTED 寫；滿格、每季已用、無候選都不寫）。
 * kind 穩定為 OPPORTUNITY_GRANTED；title／description 為 i18n 鍵，descArgs 帶戰法 id 由顯示端組字。
 */
export function buildOpportunityChronicle(result: AcademyOpportunityTriggerResult, turn: number): AcademyChronicle | null {
    if (result.outcome !== 'GRANTED' || result.tacticId === null) return null;
    return {
        turn,
        kind: 'OPPORTUNITY_GRANTED',
        title: academyChronicleTitleKey('OPPORTUNITY_GRANTED'),
        description: academyChronicleDescKey('opportunity_granted'),
        descArgs: [result.tacticId],
        highlightScore: 2,
    };
}

// @spec-source → 學府缺口稽核 G11（機遇習得季初判定）；PM 裁決 12/07：機遇每季季初判定一次；12/11 使用者裁定：戰法格滿時由玩家選擇替換或放棄（C 方案）
/**
 * AcademyOpportunityTrigger — 季初機遇習得的觸發判定（純邏輯，不依賴 cc，不接畫面）。
 *
 * - 呼叫 AcademyOpportunitySkill.pickOpportunitySkill 做實際抽選（每季上限、奧義排除、已學排除、加權都在那裡）。
 * - 候選池取自 academy-tactic-tiers.json 的 tiers（扣掉奧義與已學會）；稀有度由
 *   academy-opportunity-skill-config.json 的 rarityByTier 對照（不用戰法庫的 rarityAccess）。
 * - 決定性：種子 = deriveRngSeed(rootSeedHex, 'academy-opportunity', seasonIndex)，同輸入同結果。
 * - 戰法格滿時：照常抽選並消耗本季次數，但不自動寫入；抽到的候選放進 pendingReplace，
 *   等玩家呼叫 resolveOpportunityReplace 選擇要換掉的戰法（傳 id），或放棄（傳 null，編年記「錯過」）。
 * - 不寫存檔、不接畫面：呼叫端依 journalKey 寫紀事，依 learnedTactics 更新戰法。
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

/** 戰法格滿時抽到的候選，等玩家決定換掉哪一門（或放棄）；不自動寫入。 */
export interface AcademyOpportunityPendingReplace {
    /** 抽到的候選戰法 id */
    readonly candidateId: string;
    /** 判定當下的已學戰法（依學會順序），供玩家選擇要換掉哪一門 */
    readonly currentTactics: string[];
}

export interface AcademyOpportunityTriggerResult {
    readonly outcome: AcademyOpportunityTriggerOutcome;
    /** 本次習得的戰法 id；未習得（含待決定替換）為 null */
    readonly tacticId: string | null;
    /** 戰法格滿且抽到候選時才有值（outcome 為 SLOT_FULL）；否則為 null */
    readonly pendingReplace: AcademyOpportunityPendingReplace | null;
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
    const learnedIds = Array.from(learned);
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
 * 順序：組候選並交給 pickOpportunitySkill（消耗本季次數）。
 * 戰法格滿：抽到候選則回 SLOT_FULL＋pendingReplace（learnedTactics 不變，等玩家決定）；沒抽到回 SLOT_FULL、pendingReplace 為 null。
 */
export function triggerSeasonOpportunity(input: AcademyOpportunityTriggerInput): AcademyOpportunityTriggerResult {
    const learnedTactics = [...input.learnedTactics];
    const cap = input.slotCap ?? ACADEMY_TACTIC_SLOTS;
    const full = learnedTactics.length >= cap;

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
        if (full) {
            return {
                outcome: 'SLOT_FULL',
                tacticId: null,
                pendingReplace: { candidateId: picked.granted, currentTactics: learnedTactics },
                learnedTactics,
                state: picked.state,
                journalKey: ACADEMY_OPPORTUNITY_JOURNAL.SLOT_FULL,
            };
        }
        return {
            outcome: 'GRANTED',
            tacticId: picked.granted,
            pendingReplace: null,
            learnedTactics: [...learnedTactics, picked.granted],
            state: picked.state,
            journalKey: ACADEMY_OPPORTUNITY_JOURNAL.GRANTED,
        };
    }
    if (full) {
        return {
            outcome: 'SLOT_FULL',
            tacticId: null,
            pendingReplace: null,
            learnedTactics,
            state: picked.state,
            journalKey: ACADEMY_OPPORTUNITY_JOURNAL.SLOT_FULL,
        };
    }
    if (picked.reason === 'SEASON_LIMIT_REACHED') {
        return {
            outcome: 'SEASON_LIMIT_REACHED',
            tacticId: null,
            pendingReplace: null,
            learnedTactics,
            state: picked.state,
            journalKey: ACADEMY_OPPORTUNITY_JOURNAL.SEASON_LIMIT,
        };
    }
    return {
        outcome: 'NO_CANDIDATE',
        tacticId: null,
        pendingReplace: null,
        learnedTactics,
        state: picked.state,
        journalKey: ACADEMY_OPPORTUNITY_JOURNAL.NO_CANDIDATE,
    };
}

/**
 * 替換決定所需的最小狀態形狀（快照符合此形狀即可；本檔不依賴快照型別）。
 */
export interface AcademyOpportunityReplaceTarget {
    readonly currentTurn: number;
    readonly learnedTactics: string[];
    readonly chronicles: AcademyChronicle[];
    readonly opportunityPending?: AcademyOpportunityPendingReplace;
}

/** 待決的候選是不是弱冠禮選的：有「尚待取捨」紀事、之後還沒寫結果（不另加存檔欄位） */
function isRiteCandidate(chronicles: readonly AcademyChronicle[], candidateId: string): boolean {
    for (let i = chronicles.length - 1; i >= 0; i--) {
        const c = chronicles[i];
        if (c.kind !== 'COMING_OF_AGE' || !c.descArgs || c.descArgs[0] !== candidateId) continue;
        return c.description === academyChronicleDescKey('coming_of_age_tactic_full');
    }
    return false;
}

function riteChronicle(turn: number, desc: 'coming_of_age_tactic_swapped' | 'coming_of_age_tactic_kept', descArgs: string[], highlightScore: number): AcademyChronicle {
    return { turn, kind: 'COMING_OF_AGE', title: academyChronicleTitleKey('COMING_OF_AGE'), description: academyChronicleDescKey(desc), descArgs, highlightScore };
}

/**
 * 玩家對待決定的機遇候選做決定（C 方案，12/11 使用者裁定）。
 * - replaceTacticId 為已學戰法 id：以候選替換該戰法（原位置），編年記一筆機遇習得。
 * - replaceTacticId 為 null：放棄候選，編年記一筆「錯過」。
 * 沒有待決定候選、或替換對象不在已學清單內，丟錯（不靜默略過）。回傳新狀態，不改傳入值。
 */
export function resolveOpportunityReplace<T extends AcademyOpportunityReplaceTarget>(
    state: T,
    replaceTacticId: string | null,
): T {
    const pending = state.opportunityPending;
    if (!pending) {
        throw new Error('resolveOpportunityReplace: 目前沒有待決定的機遇替換');
    }
    const learned = [...state.learnedTactics];
    const rite = isRiteCandidate(state.chronicles, pending.candidateId);
    let entry: AcademyChronicle;
    if (replaceTacticId === null) {
        entry = rite
            ? riteChronicle(state.currentTurn, 'coming_of_age_tactic_kept', [pending.candidateId], 1)
            : {
                turn: state.currentTurn,
                kind: 'OPPORTUNITY_MISSED',
                title: academyChronicleTitleKey('OPPORTUNITY_MISSED'),
                description: academyChronicleDescKey('opportunity_missed'),
                descArgs: [pending.candidateId],
                highlightScore: 0,
            };
    } else {
        const index = learned.indexOf(replaceTacticId);
        if (index < 0) {
            throw new Error(`resolveOpportunityReplace: 戰法 ${replaceTacticId} 不在已學清單內`);
        }
        learned[index] = pending.candidateId;
        entry = rite
            ? riteChronicle(state.currentTurn, 'coming_of_age_tactic_swapped', [pending.candidateId, replaceTacticId], 2)
            : {
                turn: state.currentTurn,
                kind: 'OPPORTUNITY_GRANTED',
                title: academyChronicleTitleKey('OPPORTUNITY_GRANTED'),
                description: academyChronicleDescKey('opportunity_granted'),
                descArgs: [pending.candidateId],
                highlightScore: 2,
            };
    }
    return {
        ...state,
        learnedTactics: learned,
        chronicles: [...state.chronicles, entry],
        opportunityPending: undefined,
    };
}

/**
 * 存檔讀回：不是合法物件（candidateId 非字串、currentTactics 非字串陣列）回 undefined。
 */
export function readOpportunityPending(raw: unknown): AcademyOpportunityPendingReplace | undefined {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
    const r = raw as { candidateId?: unknown; currentTactics?: unknown };
    if (typeof r.candidateId !== 'string' || !Array.isArray(r.currentTactics)) return undefined;
    if (!r.currentTactics.every((t) => typeof t === 'string')) return undefined;
    return { candidateId: r.candidateId, currentTactics: [...(r.currentTactics as string[])] };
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

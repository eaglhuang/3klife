// @spec-source → 學府培育機制拆解_賽馬娘對照.md §4 P0「事件技能（機會）與點數（錢）並重」（提案數字，PM 暫定 12/07）
/**
 * AcademyOpportunitySkill — 機遇習得：季事件可讓孩子直接習得一個技能，不花學識點（純邏輯，不依賴 cc）。
 *
 * - 每季最多 maxPerSeason 次（預設 1），以季序號計；只記成功習得的季。
 * - 候選只抽「非奧義」且「尚未學會」的技能；依稀有度權重加權擲骰。
 * - 擲骰走 DeterministicRngSession（與學府其他抽選同一套確定性亂數）：同 seed 同結果，不用 Math.random。
 * - 數值全部在 assets/resources/data/academy-opportunity-skill-config.json，這裡只做判定與讀檔。
 * - 只給技能、不扣點數；點數帳本不在此檔處理。
 */
import { DeterministicRngSession } from '../../../shared/foundation/DeterministicRng';
import opportunityJson from '../../../../resources/data/academy-opportunity-skill-config.json';

export interface AcademyOpportunitySkillConfig {
    schemaVersion: number;
    /** 每季最多機遇習得次數 */
    maxPerSeason: number;
    /** 稀有度 → 抽選權重（正整數）；候選稀有度不在表內即丟錯 */
    candidateWeight: Readonly<Record<string, number>>;
}

/** 機遇習得數值，來自 academy-opportunity-skill-config.json。 */
export const ACADEMY_OPPORTUNITY_SKILL_CONFIG: AcademyOpportunitySkillConfig = opportunityJson;

export interface AcademyOpportunitySkillState {
    /** 每次成功習得時記下當時的季序號（同一季可能多筆，受 maxPerSeason 限制） */
    readonly grantedSeasons: readonly number[];
}

export interface AcademyOpportunityCandidate {
    id: string;
    rarity: string;
    learned: boolean;
    secret: boolean;
}

export interface AcademyOpportunityPickInput {
    seasonIndex: number;
    candidates: readonly AcademyOpportunityCandidate[];
    /** 64 字元小寫 hex 的種子；同 seed 同結果 */
    seed: string;
}

export type AcademyOpportunityReason = 'GRANTED' | 'SEASON_LIMIT_REACHED' | 'NO_CANDIDATE';

export interface AcademyOpportunityPickResult {
    /** 習得的技能 id；未習得為 null */
    granted: string | null;
    reason: AcademyOpportunityReason;
    /** 判定後的新狀態（不改動傳入物件） */
    state: AcademyOpportunitySkillState;
}

const ROLL_SALT = 'academy-opportunity-skill';

/** 建立初始狀態（尚未在任何季習得過）。 */
export function createOpportunityState(): AcademyOpportunitySkillState {
    return { grantedSeasons: [] };
}

function weightOf(rarity: string): number {
    const table = ACADEMY_OPPORTUNITY_SKILL_CONFIG.candidateWeight;
    if (!Object.prototype.hasOwnProperty.call(table, rarity)) {
        throw new Error(`AcademyOpportunitySkill: 候選稀有度 "${rarity}" 不在權重表內`);
    }
    const weight = table[rarity];
    if (!Number.isInteger(weight) || weight <= 0) {
        throw new Error(`AcademyOpportunitySkill: 稀有度 "${rarity}" 的權重必須是正整數，收到 ${weight}`);
    }
    return weight;
}

/**
 * 在指定季嘗試機遇習得。判定順序：
 * 1. 候選稀有度先全部驗證（壞資料不論是否被篩掉都丟錯）；
 * 2. 本季已用滿 maxPerSeason → SEASON_LIMIT_REACHED；
 * 3. 篩掉已學會與奧義後無候選 → NO_CANDIDATE；
 * 4. 依權重與 seed 擲骰選一個 → GRANTED，並把本季序號寫入 grantedSeasons。
 */
export function pickOpportunitySkill(
    state: AcademyOpportunitySkillState,
    input: AcademyOpportunityPickInput,
): AcademyOpportunityPickResult {
    const { seasonIndex, candidates, seed } = input;
    if (!Number.isInteger(seasonIndex) || seasonIndex < 0) {
        throw new Error(`AcademyOpportunitySkill: seasonIndex 必須是非負整數，收到 ${seasonIndex}`);
    }
    const weights = candidates.map((candidate) => weightOf(candidate.rarity));

    const usedThisSeason = state.grantedSeasons.filter((s) => s === seasonIndex).length;
    if (usedThisSeason >= ACADEMY_OPPORTUNITY_SKILL_CONFIG.maxPerSeason) {
        return { granted: null, reason: 'SEASON_LIMIT_REACHED', state };
    }

    const eligibleIndex: number[] = [];
    candidates.forEach((candidate, index) => {
        // 失敗即關閉：secret 必須明確為 false 才可抽，缺欄或型別錯誤一律視為奧義排除
        if (!candidate.learned && candidate.secret === false) eligibleIndex.push(index);
    });
    if (eligibleIndex.length === 0) {
        return { granted: null, reason: 'NO_CANDIDATE', state };
    }

    const rng = new DeterministicRngSession(seed);
    const pick = rng.pickWeighted(eligibleIndex.map((index) => weights[index]), ROLL_SALT);
    const granted = candidates[eligibleIndex[pick]].id;
    return {
        granted,
        reason: 'GRANTED',
        state: { grantedSeasons: [...state.grantedSeasons, seasonIndex] },
    };
}

/**
 * 存檔讀回：不是物件或 grantedSeasons 不是陣列 → 初始狀態；陣列內非非負整數的項目略過。
 */
export function readOpportunityState(raw: unknown): AcademyOpportunitySkillState {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        return createOpportunityState();
    }
    const list = (raw as { grantedSeasons?: unknown }).grantedSeasons;
    if (!Array.isArray(list)) {
        return createOpportunityState();
    }
    const grantedSeasons = list.filter(
        (s): s is number => typeof s === 'number' && Number.isInteger(s) && s >= 0,
    );
    return { grantedSeasons };
}

/**
 * AcademyP2Flow 端到端流程測試：串接 P2 純邏輯模組，模擬「一季」——
 * 連續訓練 5 回合 → 季末結算疲勞 → 速學點數累計 → 季事件機遇抽取 → 天賦季末擲骰。
 * 每一步的輸出作為下一步的輸入。本檔只做串接與驗證，不改動任何模組。
 *
 * 驗證重點：可重現、奧義不被機遇抽中、天賦覺醒上限生效、速學只計達標提示、各步驟不改動輸入物件。
 */
import { assert, TestSuite } from './TestRunner';
import { deriveRngSeed } from '../assets/scripts/shared/foundation/DeterministicRng';
import {
    createFatigue,
    recordTurn,
    settleSeasonFatigue,
    type AcademyFatigueState,
    type AcademySeasonFatigueSettlement,
} from '../assets/scripts/core/systems/nurture/AcademyFatigue';
import {
    ACADEMY_QUICKLEARN_RULES,
    createQuickLearnTrait,
    recordSkillLearned,
    resetSeason,
    type AcademyQuickLearnTraitState,
} from '../assets/scripts/core/systems/nurture/AcademyQuickLearnTrait';
import {
    ACADEMY_TALENT_AWAKEN_RULES,
    createTalentAwakenState,
    rollTalentAwaken,
    type TalentAwakenRollResult,
    type TalentAwakenState,
} from '../assets/scripts/core/systems/nurture/AcademyTalentAwaken';
import {
    createOpportunityState,
    pickOpportunitySkill,
    type AcademyOpportunityCandidate,
    type AcademyOpportunityPickResult,
    type AcademyOpportunitySkillState,
} from '../assets/scripts/core/systems/nurture/AcademyOpportunitySkill';
import { isSecretTactic } from '../assets/scripts/core/systems/nurture/AcademySecretEventGrant';
import { facilityBonusForTraining } from '../assets/scripts/core/systems/nurture/AcademyFacilityBonus';

const WORLD_SEED = 'academy-p2-flow-world';
const TRAINING_TURNS = 5;
const FACILITY_LEVEL = 3;
const BASE_TRAINING_GAIN = 10;

/** 奧義清單（測試用）。學府奧義只會以 secret 欄標記進入候選池。 */
const SECRET_IDS: readonly string[] = ['SK_SECRET_COMMON'];

function cand(id: string, rarity: string, learned = false): AcademyOpportunityCandidate {
    return { id, rarity, learned, secret: isSecretTactic(id, SECRET_IDS) };
}

/**
 * 機遇候選池。奧義刻意設為 common（權重最高），若排除邏輯失效，奧義會被大量抽中而被測試抓到。
 */
const CANDIDATES: readonly AcademyOpportunityCandidate[] = [
    cand('SK_COMMON_A', 'common'),
    cand('SK_COMMON_B', 'common'),
    cand('SK_RARE_A', 'rare'),
    cand('SK_EPIC_A', 'epic'),
    cand('SK_LEARNED', 'common', true),
    cand('SK_SECRET_COMMON', 'common'),
];

/** 由世界種子與標籤推導確定性種子（64 字元小寫 hex）。 */
function seedFor(label: string, ...parts: (string | number)[]): string {
    return deriveRngSeed(WORLD_SEED, 'p2-flow', label, ...parts);
}

/** 取種子前 8 位十六進位轉整數後對 mod 取餘，得到 0 ~ mod-1 的確定性整數。 */
function bucket(seedHex: string, mod: number): number {
    return Number.parseInt(seedHex.slice(0, 8), 16) % mod;
}

/** 跨季攜帶的狀態：每一季的輸出即下一季的輸入。 */
interface AcademyCarry {
    readonly fatigue: AcademyFatigueState;
    readonly quick: AcademyQuickLearnTraitState;
    readonly opportunity: AcademyOpportunitySkillState;
    readonly talent: TalentAwakenState;
}

/** 單季各步驟的輸出，全部可 JSON 化，供重現性比對。 */
interface AcademySeasonTrace {
    readonly seasonIndex: number;
    readonly hintLevels: readonly number[];
    readonly trainingGain: number;
    readonly settlement: AcademySeasonFatigueSettlement;
    readonly quickPoints: number;
    readonly quickTier: string;
    readonly opportunity: AcademyOpportunityPickResult;
    readonly talent: TalentAwakenRollResult;
}

function freshCarry(): AcademyCarry {
    return {
        fatigue: createFatigue(),
        quick: createQuickLearnTrait(),
        opportunity: createOpportunityState(),
        talent: createTalentAwakenState(),
    };
}

/** 模擬一季的五個步驟，每一步吃上一步的輸出。 */
function runSeason(
    carry: AcademyCarry,
    rootSeed: number,
    seasonIndex: number,
): { carry: AcademyCarry; trace: AcademySeasonTrace } {
    // 1. 連續訓練 5 回合：每回合記一次 TRAIN；每回合的提示級數（0 ~ 2）由種子確定性導出。
    let fatigue = carry.fatigue;
    const hintLevels: number[] = [];
    for (let turn = 1; turn <= TRAINING_TURNS; turn++) {
        fatigue = recordTurn(fatigue, 'TRAIN');
        hintLevels.push(bucket(seedFor('hint', rootSeed, seasonIndex, turn), 3));
    }
    const trainingGain = facilityBonusForTraining(FACILITY_LEVEL, BASE_TRAINING_GAIN);

    // 2. 季末結算疲勞：判定等級寫入 settledLevel，下一季起才生效。
    const settlement = settleSeasonFatigue(fatigue);

    // 3. 速學點數累計：換季點數歸零（等級保留），再依每回合的提示級數累計。
    let quick = resetSeason(carry.quick);
    for (const hintLevel of hintLevels) {
        quick = recordSkillLearned(quick, { hintLevel });
    }

    // 4. 季事件機遇抽取：奧義已由候選的 secret 欄排除，只在非奧義且未學會的候選中加權抽一個。
    const opportunity = pickOpportunitySkill(carry.opportunity, {
        seasonIndex,
        candidates: CANDIDATES,
        seed: seedFor('opportunity', rootSeed, seasonIndex),
    });

    // 5. 天賦季末擲骰：訓練回合數取自本季實際訓練回合，種子為十進位安全整數。
    const talent = rollTalentAwaken(carry.talent, {
        trainingTurnsThisSeason: TRAINING_TURNS,
        seed: Number.parseInt(seedFor('talent', rootSeed, seasonIndex).slice(0, 12), 16),
    });

    return {
        carry: {
            fatigue: settlement.state,
            quick,
            opportunity: opportunity.state,
            talent: talent.state,
        },
        trace: {
            seasonIndex,
            hintLevels,
            trainingGain,
            settlement,
            quickPoints: quick.points,
            quickTier: quick.tier,
            opportunity,
            talent,
        },
    };
}

/** 連跑多季，回傳每季的步驟輸出。 */
function runFlow(rootSeed: number, seasons: number): AcademySeasonTrace[] {
    let carry = freshCarry();
    const traces: AcademySeasonTrace[] = [];
    for (let s = 0; s < seasons; s++) {
        const out = runSeason(carry, rootSeed, s);
        carry = out.carry;
        traces.push(out.trace);
    }
    return traces;
}

/** 找出第一季就覺醒的 seed（用於覺醒後的再次覺醒測試）。 */
function findFirstSeasonAwakening(maxRoot: number): { root: number; carry: AcademyCarry } | null {
    for (let root = 1; root <= maxRoot; root++) {
        const out = runSeason(freshCarry(), root, 0);
        if (out.trace.talent.awakened) {
            return { root, carry: out.carry };
        }
    }
    return null;
}

export function createAcademyP2FlowSuite(): TestSuite {
    const suite = new TestSuite('AcademyP2Flow');

    suite.test('同一組 seed 跑兩次，每一步輸出完全相同（可重現）', () => {
        const first = JSON.stringify(runFlow(7, 3));
        const second = JSON.stringify(runFlow(7, 3));
        assert.equals(first, second, '同種子兩次跑出的流程輸出應逐位元相同');
        assert.notEquals(first, JSON.stringify(runFlow(8, 3)), '不同種子應產生不同輸出（避免流程退化成常數）');
    });

    suite.test('跑 50 個不同 seed 的季：奧義從未被季事件機遇抽中', () => {
        const grantedIds = new Set<string>();
        for (let root = 1; root <= 50; root++) {
            const { trace } = runSeason(freshCarry(), root, 0);
            assert.equals('GRANTED', trace.opportunity.reason, `seed ${root} 第一次機遇應習得`);
            const granted = trace.opportunity.granted ?? '';
            assert.isTrue(granted !== '', `seed ${root} 習得結果不應為 null`);
            assert.isFalse(isSecretTactic(granted, SECRET_IDS), `seed ${root} 奧義 ${granted} 被機遇抽中`);
            grantedIds.add(granted);
        }
        assert.isTrue(grantedIds.size >= 2, `50 季只抽到 ${grantedIds.size} 種技能，抽選疑似退化`);
    });

    suite.test('天賦覺醒後同一孩子不會再次覺醒（maxAwakenings 生效）', () => {
        const found = findFirstSeasonAwakening(200);
        assert.isTrue(found !== null, '200 個 seed 內至少應出現一次覺醒（10% 機率，結果為確定性）');
        const { root, carry: awakenedCarry } = found!;
        assert.equals(1, awakenedCarry.talent.awakenings, '覺醒一次後 awakenings 為 1');

        let carry = awakenedCarry;
        for (let s = 1; s <= 20; s++) {
            const out = runSeason(carry, root, s);
            assert.isFalse(out.trace.talent.awakened, `第 ${s} 季不應再次覺醒`);
            assert.equals(0, out.trace.talent.chancePct, `第 ${s} 季覺醒機率應為 0（已用滿 ${ACADEMY_TALENT_AWAKEN_RULES.maxAwakenings} 次）`);
            carry = out.carry;
        }
        assert.equals(1, carry.talent.awakenings, '20 季後覺醒次數仍為 1');
    });

    suite.test('速學點數只在提示級數達標時增加（不合條件的學會不計點）', () => {
        const minHint = ACADEMY_QUICKLEARN_RULES.requireHintLevelAtLeast;
        const base = createQuickLearnTrait();

        const below = recordSkillLearned(base, { hintLevel: minHint - 1 });
        assert.equals(0, below.points, `提示級數 ${minHint - 1} 未達標，不應計點`);
        assert.equals('NONE', below.tier, '未達標不影響等級');

        const reached = recordSkillLearned(base, { hintLevel: minHint });
        assert.equals(1, reached.points, `提示級數 ${minHint} 達標，應計 1 點`);

        let qualifyingTotal = 0;
        for (let root = 1; root <= 20; root++) {
            const { trace } = runSeason(freshCarry(), root, 0);
            const qualifying = trace.hintLevels.filter((h) => h >= minHint).length;
            qualifyingTotal += qualifying;
            assert.equals(qualifying, trace.quickPoints, `seed ${root} 速學點數應等於達標回合數`);
        }
        assert.isTrue(qualifyingTotal > 0, `20 個 seed 合計達標回合數應大於 0，否則比對迴圈空轉`);
    });

    suite.test('各步驟輸入物件在呼叫前後 JSON 一致（未被改動）', () => {
        // 1. 單回合訓練
        const fatigue = createFatigue();
        const fatigueBefore = JSON.stringify(fatigue);
        recordTurn(fatigue, 'TRAIN');
        assert.equals(fatigueBefore, JSON.stringify(fatigue), 'recordTurn 改動了輸入的疲勞狀態');

        // 2. 季末結算（連續 5 回合後的狀態）
        let trained = createFatigue();
        for (let i = 0; i < TRAINING_TURNS; i++) {
            trained = recordTurn(trained, 'TRAIN');
        }
        const trainedBefore = JSON.stringify(trained);
        settleSeasonFatigue(trained);
        assert.equals(trainedBefore, JSON.stringify(trained), 'settleSeasonFatigue 改動了輸入的疲勞狀態');

        // 3. 速學累計與換季
        const quick = createQuickLearnTrait();
        const quickBefore = JSON.stringify(quick);
        recordSkillLearned(quick, { hintLevel: ACADEMY_QUICKLEARN_RULES.requireHintLevelAtLeast });
        assert.equals(quickBefore, JSON.stringify(quick), 'recordSkillLearned 改動了輸入的速學狀態');
        resetSeason(quick);
        assert.equals(quickBefore, JSON.stringify(quick), 'resetSeason 改動了輸入的速學狀態');

        // 4. 季事件機遇抽取（狀態與輸入事件都要不變）
        const opp = createOpportunityState();
        const oppEvent = { seasonIndex: 0, candidates: CANDIDATES, seed: seedFor('opportunity', 3, 0) };
        const oppBefore = JSON.stringify([opp, oppEvent]);
        pickOpportunitySkill(opp, oppEvent);
        assert.equals(oppBefore, JSON.stringify([opp, oppEvent]), 'pickOpportunitySkill 改動了輸入');

        // 5. 天賦季末擲骰（未覺醒與已覺醒兩種狀態都要不變）
        const talentIn = createTalentAwakenState();
        const rollIn = { trainingTurnsThisSeason: TRAINING_TURNS, seed: 12345 };
        const talentBefore = JSON.stringify([talentIn, rollIn]);
        rollTalentAwaken(talentIn, rollIn);
        assert.equals(talentBefore, JSON.stringify([talentIn, rollIn]), 'rollTalentAwaken 改動了輸入（未覺醒狀態）');

        const awakenedIn: TalentAwakenState = { awakened: true, awakenings: ACADEMY_TALENT_AWAKEN_RULES.maxAwakenings };
        const awakenedBefore = JSON.stringify([awakenedIn, rollIn]);
        rollTalentAwaken(awakenedIn, rollIn);
        assert.equals(awakenedBefore, JSON.stringify([awakenedIn, rollIn]), 'rollTalentAwaken 改動了輸入（已用滿狀態）');

        // 整條流程：跨季攜帶的狀態與候選池都不應被改動
        const carry = freshCarry();
        const carryBefore = JSON.stringify(carry);
        const poolBefore = JSON.stringify(CANDIDATES);
        runSeason(carry, 3, 0);
        assert.equals(carryBefore, JSON.stringify(carry), 'runSeason 改動了跨季攜帶的狀態');
        assert.equals(poolBefore, JSON.stringify(CANDIDATES), 'runSeason 改動了機遇候選池');
    });

    return suite;
}

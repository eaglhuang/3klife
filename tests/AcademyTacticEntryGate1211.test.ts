/**
 * AcademyTacticEntryGate1211.test.ts — A12：學府取得戰法的入口全數過守門。
 *
 * 規則：奧義（secretTacticIds）只能由事件取得；學識點購買、季初機遇、結業、傳承、夏訓一律擋下，
 * 擋下時 tacticBlockReason 回傳 'secret'。事件來源另見 AcademySecretEventGrant.test.ts。
 * 入口清單以 git grep 為準：learnedTactics 寫入點、purchase*／triggerSeasonOpportunity／planGraduationTactics／
 * extractLegendaryMentor。夏訓純邏輯不寫戰法。
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { MentorCard } from '../assets/scripts/core/models/MentorCard';
import {
    ACADEMY_TACTIC_TIER_TABLE,
    planGraduationTactics,
    purchaseTacticFromKnowledge,
    tacticBlockReason,
} from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';
import {
    createKnowledgeLedger,
    earnKnowledge,
    purchaseTacticWithKnowledge,
    type AcademyKnowledgeLedger,
} from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { createOpportunityState } from '../assets/scripts/core/systems/nurture/AcademyOpportunitySkill';
import {
    triggerSeasonOpportunity,
    type AcademyOpportunityTierPool,
} from '../assets/scripts/core/systems/nurture/AcademyOpportunityTrigger';
import { extractLegendaryMentor } from '../assets/scripts/core/systems/GenerationalLegacy';
import * as SummerCampModule from '../assets/scripts/core/systems/nurture/AcademySummerCamp';
import { deriveRngSeed } from '../assets/scripts/shared/foundation/DeterministicRng';
import opportunityJson from '../assets/resources/data/academy-opportunity-skill-config.json';

const SECRET_ID = ACADEMY_TACTIC_TIER_TABLE.secretTacticIds[0];
const FREE_ID = 'tactic-spear-phalanx';
const CTX = { purchasesThisSeason: 0, spentThisSeason: 0 };

function fundedLedger(points: number): AcademyKnowledgeLedger {
    const r = earnKnowledge(createKnowledgeLedger(), 'course', points);
    if (!r.ok) throw new Error('earn failed');
    return r.ledger;
}

function legendCardWithTactics(learnedTactics: string[]): MentorCard {
    const g = {
        id: 'ancestor', name: '先祖', str: 90, int: 80, lea: 70, pol: 60, cha: 50,
        generalRank: 4, learnedTactics, coreFactorTag: 'TRT_TEST',
    } as unknown as GeneralConfig;
    return {
        uid: 'mentor-ancestor', sourceGeneralId: 'ancestor', name: '先祖', faction: 'shu',
        retiredAge: 65, retiredSeason: 0, retiredYear: 0, ep_snapshot: 90, gene_refs: [], parentUids: ['', ''],
        generalSnapshot: g,
    } as unknown as MentorCard;
}

export function createAcademyTacticEntryGate1211Suite(): TestSuite {
    const suite = new TestSuite('AcademyTacticEntryGate1211 (A12 奧義只能事件取得，各入口擋奧義)');

    suite.test('共用守門：奧義回 secret（靜態表），學會回 learned，其餘回 null', () => {
        assert.equals('secret', tacticBlockReason(SECRET_ID, {}) ?? '');
        assert.equals('learned', tacticBlockReason(FREE_ID, { learnedIds: [FREE_ID] }) ?? '');
        assert.equals(null, tacticBlockReason(FREE_ID, {}));
    });

    suite.test('入口一 學識點購買 purchaseTacticWithKnowledge：奧義擋下，reason 為 secret，不扣點', () => {
        const ledger = fundedLedger(999);
        const r = purchaseTacticWithKnowledge(ledger, SECRET_ID, 'small', { ...CTX });
        assert.isTrue(!r.ok && r.reason === 'secret', '學識點購買應擋奧義');
        assert.isTrue(r.ledger === ledger, '帳本原物件不變');
    });

    suite.test('入口一 結業版 purchaseTacticFromKnowledge：奧義擋下，reason 為 secret，不扣點', () => {
        const ledger = fundedLedger(999);
        const r = purchaseTacticFromKnowledge(ledger, SECRET_ID, 'small', { ...CTX });
        assert.isTrue(!r.ok && r.reason === 'secret', '結業版購買應擋奧義');
        assert.isTrue(r.ledger === ledger, '帳本原物件不變');
    });

    suite.test('入口二 季初機遇：候選池含奧義，連跑 200 個種子都不給奧義', () => {
        const realTiers: Record<string, string> = ACADEMY_TACTIC_TIER_TABLE.tiers;
        const pool: AcademyOpportunityTierPool = {
            tiers: { ...realTiers, [SECRET_ID]: 'large' },
            secretTacticIds: ACADEMY_TACTIC_TIER_TABLE.secretTacticIds,
        };
        const rarityByTier = (opportunityJson as { rarityByTier: Record<string, string> }).rarityByTier;
        for (let i = 0; i < 200; i++) {
            const r = triggerSeasonOpportunity({
                state: createOpportunityState(),
                seasonIndex: 0,
                learnedTactics: [],
                rootSeedHex: deriveRngSeed('gate-1211-world', 'root', i),
                pool,
                rarityByTier,
            });
            assert.isTrue(r.tacticId !== SECRET_ID, `種子 ${i} 不可給奧義`);
        }
    });

    suite.test('入口二 季初機遇：池子只有奧義時不給（NO_CANDIDATE），tacticId 為 null', () => {
        const rarityByTier = (opportunityJson as { rarityByTier: Record<string, string> }).rarityByTier;
        const pool: AcademyOpportunityTierPool = {
            tiers: { [SECRET_ID]: 'medium' },
            secretTacticIds: ACADEMY_TACTIC_TIER_TABLE.secretTacticIds,
        };
        const r = triggerSeasonOpportunity({
            state: createOpportunityState(), seasonIndex: 0, learnedTactics: [],
            rootSeedHex: deriveRngSeed('gate-1211-world', 'only-secret', 0), pool, rarityByTier,
        });
        assert.equals(null, r.tacticId);
        assert.equals('NO_CANDIDATE', r.outcome);
    });

    suite.test('入口三 結業規劃 planGraduationTactics：奧義不進自動學、不進可購買，列入 excludedSecret', () => {
        const plan = planGraduationTactics([SECRET_ID, FREE_ID], new Set());
        assert.isTrue(plan.autoLearned !== SECRET_ID, '奧義不可自動學');
        assert.isTrue(plan.purchasable.every((o) => o.id !== SECRET_ID), '奧義不可列為可購買');
        assert.isTrue(plan.excludedSecret.indexOf(SECRET_ID) >= 0, '奧義應列入 excludedSecret');
    });

    suite.test('入口四 傳承 extractLegendaryMentor：先祖學過奧義，傳承師不可帶入奧義戰法', () => {
        const mentor = extractLegendaryMentor(legendCardWithTactics([SECRET_ID]), { isBloodline: true });
        assert.isTrue(mentor.inherentTacticId !== SECRET_ID, '傳承來源不可取得奧義（只能事件取得）');
    });

    suite.test('入口四 傳承：先祖只學一般戰法時，正常帶入該戰法', () => {
        const mentor = extractLegendaryMentor(legendCardWithTactics([FREE_ID]), { isBloodline: true });
        assert.equals(FREE_ID, mentor.inherentTacticId);
    });

    suite.test('入口五 夏訓：純邏輯模組沒有戰法寫入出口（匯出名不含 tactic／secret）', () => {
        const names = Object.keys(SummerCampModule);
        assert.isTrue(names.every((n) => !/tactic|secret/i.test(n)), `夏訓匯出不應含戰法寫入：${names.join(',')}`);
    });

    return suite;
}

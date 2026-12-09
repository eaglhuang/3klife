/**
 * AcademyOpportunityTrigger.test.ts — 季初機遇習得觸發判定：稀有度對照完整、同種子可重現、
 * 每季一次、戰法滿格不給且不消耗次數、奧義與已學排除、無候選、壞檔位丟錯、不改傳入值。
 */
import { assert, TestSuite } from './TestRunner';
import { deriveRngSeed } from '../assets/scripts/shared/foundation/DeterministicRng';
import { createOpportunityState, type AcademyOpportunitySkillState } from '../assets/scripts/core/systems/nurture/AcademyOpportunitySkill';
import {
    ACADEMY_OPPORTUNITY_JOURNAL,
    triggerSeasonOpportunity,
    type AcademyOpportunityTierPool,
} from '../assets/scripts/core/systems/nurture/AcademyOpportunityTrigger';
import tierJson from '../assets/resources/data/academy-tactic-tiers.json';
import opportunityJson from '../assets/resources/data/academy-opportunity-skill-config.json';

export function createAcademyOpportunityTriggerSuite(): TestSuite {
    const suite = new TestSuite('AcademyOpportunityTrigger');

    const realTiers: Record<string, string> = tierJson.tiers;
    const realSecret: string[] = tierJson.secretTacticIds;
    const rarityByTier: Record<string, string> = (opportunityJson as { rarityByTier: Record<string, string> }).rarityByTier;
    const weightTable: Record<string, number> = opportunityJson.candidateWeight;

    function rootOf(i: number): string {
        return deriveRngSeed('trigger-test-world', 'root', i);
    }

    suite.test('稀有度對照：涵蓋 academy-tactic-tiers.json 出現的每個檔位，且映射值都在權重表內', () => {
        const tiersInUse = [...new Set(Object.values(realTiers))];
        const uncovered = tiersInUse.filter((tier) => !Object.prototype.hasOwnProperty.call(rarityByTier, tier));
        assert.equals('', uncovered.join(','), `沒有稀有度對照的檔位：${uncovered.join(',')}`);
        const unweighted = Object.values(rarityByTier).filter((rarity) => !Object.prototype.hasOwnProperty.call(weightTable, rarity));
        assert.equals('', unweighted.join(','), `權重表沒有的稀有度：${unweighted.join(',')}`);
    });

    suite.test('決定性：同根種子、同季、同已學清單 → 結果完全一致（連跑多次）', () => {
        const run = () => triggerSeasonOpportunity({
            state: createOpportunityState(), seasonIndex: 4, learnedTactics: ['tactic-spear-phalanx'], rootSeedHex: rootOf(1),
        });
        const first = run();
        for (let i = 0; i < 3; i++) {
            const again = run();
            assert.equals(first.tacticId, again.tacticId, '同輸入同習得');
            assert.equals(first.outcome, again.outcome, '同輸入同結果');
        }
        assert.equals('GRANTED', first.outcome, '首次應習得');
    });

    suite.test('每季一次：同季第二次 SEASON_LIMIT_REACHED 且狀態不變；下一季可再習得', () => {
        const first = triggerSeasonOpportunity({
            state: createOpportunityState(), seasonIndex: 2, learnedTactics: [], rootSeedHex: rootOf(2),
        });
        assert.equals('GRANTED', first.outcome, '第一次應習得');
        const second = triggerSeasonOpportunity({
            state: first.state, seasonIndex: 2, learnedTactics: first.learnedTactics, rootSeedHex: rootOf(2),
        });
        assert.equals('SEASON_LIMIT_REACHED', second.outcome, '同季第二次不給');
        assert.equals(null, second.tacticId, '同季不給戰法');
        assert.equals(ACADEMY_OPPORTUNITY_JOURNAL.SEASON_LIMIT, second.journalKey, '寫季上限紀事');
        assert.equals(JSON.stringify(first.state), JSON.stringify(second.state), '季上限時狀態不變');
        const nextSeason = triggerSeasonOpportunity({
            state: first.state, seasonIndex: 3, learnedTactics: first.learnedTactics, rootSeedHex: rootOf(2),
        });
        assert.equals('GRANTED', nextSeason.outcome, '下一季可再習得');
    });

    suite.test('戰法滿格：不給、不消耗本季次數、學會清單不變、不丟錯，並寫滿格紀事', () => {
        const full = ['tactic-spear-phalanx', 'tactic-archer-volley', 'tactic-morale-rally'];
        const blocked = triggerSeasonOpportunity({
            state: createOpportunityState(), seasonIndex: 1, learnedTactics: full, rootSeedHex: rootOf(3),
        });
        assert.equals('SLOT_FULL', blocked.outcome, '滿三格不給');
        assert.equals(null, blocked.tacticId, '不給戰法');
        assert.equals(ACADEMY_OPPORTUNITY_JOURNAL.SLOT_FULL, blocked.journalKey, '寫滿格紀事');
        assert.equals(JSON.stringify(full), JSON.stringify(blocked.learnedTactics), '學會清單不變');
        assert.lengthEquals(0, blocked.state.grantedSeasons, '未消耗本季次數');
        const room = triggerSeasonOpportunity({
            state: blocked.state, seasonIndex: 1, learnedTactics: full.slice(0, 2), rootSeedHex: rootOf(3),
        });
        assert.equals('GRANTED', room.outcome, '空出一格後同季仍可習得（證明未被消耗）');
    });

    suite.test('奧義與已學戰法不進候選：多組種子下結果皆非奧義、非已學', () => {
        const learned = ['tactic-spear-phalanx', 'tactic-archer-volley'];
        const granted: string[] = [];
        for (let i = 0; i < 60; i++) {
            const r = triggerSeasonOpportunity({
                state: createOpportunityState(), seasonIndex: 0, learnedTactics: learned, rootSeedHex: rootOf(100 + i),
            });
            if (r.tacticId !== null) granted.push(r.tacticId);
        }
        assert.isTrue(granted.length > 0, '應有習得結果');
        const secretHit = granted.filter((id) => realSecret.includes(id));
        assert.equals('', secretHit.join(','), `不得抽到奧義：${secretHit.join(',')}`);
        const learnedHit = granted.filter((id) => learned.includes(id));
        assert.equals('', learnedHit.join(','), `不得抽到已學：${learnedHit.join(',')}`);
    });

    suite.test('結果分散：不同根種子會抽到不同戰法（確定性不等於固定輸出）', () => {
        const seen = new Set<string>();
        for (let i = 0; i < 30; i++) {
            const r = triggerSeasonOpportunity({
                state: createOpportunityState(), seasonIndex: 0, learnedTactics: [], rootSeedHex: rootOf(200 + i),
            });
            if (r.tacticId !== null) seen.add(r.tacticId);
        }
        assert.isTrue(seen.size >= 2, `應至少抽到兩種戰法，實際 ${seen.size}`);
    });

    suite.test('無候選：候選池只剩奧義時回 NO_CANDIDATE，寫無候選紀事，狀態不變', () => {
        const pool: AcademyOpportunityTierPool = { tiers: { 'S-SECRET': 'small' }, secretTacticIds: ['S-SECRET'] };
        const result = triggerSeasonOpportunity({
            state: createOpportunityState(), seasonIndex: 0, learnedTactics: [], rootSeedHex: rootOf(300), pool,
        });
        assert.equals('NO_CANDIDATE', result.outcome, '只有奧義應無候選');
        assert.equals(ACADEMY_OPPORTUNITY_JOURNAL.NO_CANDIDATE, result.journalKey, '寫無候選紀事');
        assert.lengthEquals(0, result.state.grantedSeasons, '未消耗本季次數');
    });

    suite.test('無候選：候選全部已學（未滿格，以 slotCap 放寬）→ NO_CANDIDATE', () => {
        const pool: AcademyOpportunityTierPool = { tiers: { A: 'small', B: 'medium' }, secretTacticIds: [] };
        const result = triggerSeasonOpportunity({
            state: createOpportunityState(), seasonIndex: 0, learnedTactics: ['A', 'B'], rootSeedHex: rootOf(301), pool, slotCap: 9,
        });
        assert.equals('NO_CANDIDATE', result.outcome, '全部已學應無候選');
    });

    suite.test('檔位無稀有度對照：丟錯而非靜默略過', () => {
        const pool: AcademyOpportunityTierPool = { tiers: { X: 'huge' }, secretTacticIds: [] };
        assert.throws(() => triggerSeasonOpportunity({
            state: createOpportunityState(), seasonIndex: 0, learnedTactics: [], rootSeedHex: rootOf(400), pool,
        }), '未知檔位必須丟錯');
    });

    suite.test('不改傳入值：習得後原 learnedTactics 陣列長度不變，回傳為新陣列', () => {
        const input = ['tactic-spear-phalanx'];
        const result = triggerSeasonOpportunity({
            state: createOpportunityState(), seasonIndex: 0, learnedTactics: input, rootSeedHex: rootOf(500),
        });
        assert.equals('GRANTED', result.outcome, '應習得');
        assert.lengthEquals(1, input, '傳入陣列不被改動');
        assert.lengthEquals(2, result.learnedTactics, '回傳陣列多一筆');
        assert.isFalse(result.learnedTactics === input, '回傳為新陣列');
        const before: AcademyOpportunitySkillState = createOpportunityState();
        assert.lengthEquals(0, before.grantedSeasons, '初始狀態不被改動');
    });

    return suite;
}

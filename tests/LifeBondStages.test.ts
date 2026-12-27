/**
 * LifeBondStages.test.ts - bond stage evaluation: thresholds, routes, romance restrictions, line exclusivity
 */
import { BOND_STAGES_CONFIG, evaluateBondStage, type BondStageFacts } from '../assets/scripts/core/life/LifeBondStages';
import { LIFE_BONDS_CONFIG } from '../assets/scripts/core/life/LifeBonds';
import { TestSuite, assert } from './TestRunner';

const base: BondStageFacts = {
    line: 'sworn',
    a: { id: 'g_a', age: 25, female: false },
    b: { id: 'g_b', age: 20, female: true },
    currentStage: 0, otherLineStage: 0, friendship: 100, deeds: {},
};
const run = (patch: Partial<BondStageFacts>) => evaluateBondStage({ ...base, ...patch });

export function createLifeBondStagesSuite(): TestSuite {
    const suite = new TestSuite('LifeBondStages');

    suite.test('five stages per line and the age gate matches the marriage gate', () => {
        for (const line of ['sworn', 'romance'] as const) {
            assert.equals('1,2,3,4,5', BOND_STAGES_CONFIG[line].map((r) => r.stage).join(','));
        }
        assert.equals(LIFE_BONDS_CONFIG.marriageMinAge, BOND_STAGES_CONFIG.romanceMinAge);
    });

    suite.test('friendship alone never advances; missing keys and numbers are reported', () => {
        const out = run({ currentStage: 1, friendship: 29, deeds: { banquet: 1 } });
        assert.isFalse(out.ready);
        assert.equals(2, out.nextStage);
        assert.equals(1, out.missingFriendship);
        assert.equals('spar_or_minigame', out.routes[0][1].key);
        assert.equals(1, out.routes[0][1].missing);
        assert.isFalse(run({ currentStage: 1 }).ready);
        assert.isTrue(run({ currentStage: 1, friendship: 30, deeds: { banquet: 1, life_minigame: 1 } }).ready);
    });

    suite.test('sworn stage 4 has a backup route', () => {
        assert.isTrue(run({ currentStage: 3, deeds: { rescue: 1 } }).ready);
        assert.isTrue(run({ currentStage: 3, deeds: { team_battle_survived: 8 } }).ready);
        assert.equals(1, run({ currentStage: 3, deeds: { team_battle_survived: 7 } }).routes[1][0].missing);
    });

    suite.test('sworn stage 4 has civil routes for people who rarely fight', () => {
        assert.isTrue(run({ currentStage: 3, deeds: { crisis_solved_together: 2 } }).ready);
        assert.isFalse(run({ currentStage: 3, deeds: { crisis_solved_together: 1 } }).ready);
        assert.isTrue(run({ currentStage: 3, deeds: { civil_duty_together: 8 } }).ready);
        assert.isFalse(run({ currentStage: 3, deeds: { civil_duty_together: 7 } }).ready);
    });

    suite.test('a sworn trio names who still has to take part', () => {
        const members = [{ id: 'g_a', joined: true }, { id: 'g_b', joined: true }, { id: 'g_c', joined: false }];
        const out = run({ currentStage: 3, deeds: { rescue: 1 }, members });
        assert.isFalse(out.ready);
        assert.equals('g_c', out.missingMembers.join(','));
        assert.isTrue(run({ currentStage: 3, deeds: { rescue: 1 }, members: members.map((m) => ({ ...m, joined: true })) }).ready);
        assert.equals(0, run({ currentStage: 3, members: members.slice(1) }).missingMembers.length);
    });

    suite.test('sworn oath: heirloom wine and one pact', () => {
        const deeds = { sworn_hall: 1, wine: 1 };
        assert.isTrue(run({ currentStage: 4, deeds }).ready);
        assert.isFalse(run({ currentStage: 4, deeds, needsHeirloomWine: true }).ready);
        assert.isTrue(run({ currentStage: 4, deeds: { sworn_hall: 1, heirloom_wine: 1 }, needsHeirloomWine: true }).ready);
        assert.equals('inOtherPact', run({ currentStage: 4, deeds, inOtherPact: true }).blocked);
        assert.equals(null, run({ currentStage: 3, inOtherPact: true }).blocked);
    });

    suite.test('romance restrictions', () => {
        const r = (patch: Partial<BondStageFacts>) => run({ line: 'romance', deeds: { street_meet: 1 }, ...patch });
        assert.isTrue(r({}).ready);
        assert.equals('underage', r({ b: { ...base.b, age: 17 } }).blocked);
        assert.equals('underage', r({ b: { ...base.b, age: undefined } }).blocked);
        assert.isTrue(r({ b: { ...base.b, age: 18 } }).ready);
        assert.equals('mentor', r({ mentorPair: true }).blocked);
        assert.equals('mentor', run({ mentorPair: true }).blocked);
        assert.equals('kin', r({ kin: true }).blocked);
        assert.equals('kin', r({ b: { ...base.b, fatherId: 'g_a' } }).blocked);
        assert.equals('sameGender', r({ b: { ...base.b, female: false } }).blocked);
        assert.equals('alreadyMarried', r({ marriedToOther: true }).blocked);
        assert.equals('mourning', r({ mourning: true }).blocked);
        assert.equals('unavailable', r({ unavailable: true }).blocked);
        assert.equals(null, run({ b: { ...base.b, age: 10 } }).blocked);
    });

    suite.test('one line per pair; a complete line has no next stage', () => {
        assert.equals(null, run({ otherLineStage: 1 }).blocked);
        assert.equals('otherLine', run({ otherLineStage: 2 }).blocked);
        assert.equals('otherLine', run({ line: 'romance', otherLineStage: 5 }).blocked);
        const done = run({ currentStage: 5 });
        assert.equals(null, done.nextStage);
        assert.equals(5, done.stage);
        assert.isFalse(done.ready);
    });

    return suite;
}

import { TestSuite, assert } from './TestRunner';
import { bondingRuntimeFor, courtshipStatus, isMarriageBlocked, proposalChance } from '../assets/scripts/core/life/LifeMarriage';

export function createLifeMarriageSuite(): TestSuite {
    const suite = new TestSuite('LifeMarriage');

    suite.test('大喬、甄姬、黃月英先不能成親，其他人可以', () => {
        for (const id of ['da-qiao', 'zhen-ji', 'huang-yue-ying']) assert.isTrue(isMarriageBlocked(id));
        assert.isFalse(isMarriageBlocked('sun-shang-xiang'));
    });

    suite.test('王異（趙昂之妻）不可提親', () => {
        assert.isTrue(isMarriageBlocked('wang-yi'));
    });

    suite.test('交情不到門檻寫還差多少，到了才能提親', () => {
        const base = { eligible: true, married: false, threshold: 70 };
        assert.equals(8, courtshipStatus({ ...base, bond: 62 }).missing);
        assert.equals('ready', courtshipStatus({ ...base, bond: 70 }).status);
        assert.equals('married', courtshipStatus({ ...base, bond: 90, married: true }).status);
        assert.equals('none', courtshipStatus({ ...base, bond: 90, eligible: false }).status);
    });

    suite.test('答應機會用結緣公式；紅娘保底那一季顯示固定值', () => {
        const state = { favorF: 72, rejectCount: 0, cooldownSeasons: 0, matchmakerFallbackUsed: false, hasPartner: false };
        const normal = proposalChance(state, { year: 2, season: 1 }, 0, 0);
        assert.isTrue(normal >= 15 && normal <= 95);
        assert.isTrue(proposalChance({ ...state, rejectCount: 1 }, { year: 2, season: 1 }, 0, 0) > normal);
        assert.equals(80, proposalChance(state, { year: 1, season: 3 }, 0, 0));
    });

    suite.test('同一份進度共用被拒紀錄', () => {
        const owner = {};
        bondingRuntimeFor(owner).commitProposal('x', { favorF: 0, rejectCount: 2, cooldownSeasons: 0, matchmakerFallbackUsed: false, hasPartner: false });
        assert.equals(2, bondingRuntimeFor(owner).proposalStateFor('x', 70, false).rejectCount);
    });

    return suite;
}

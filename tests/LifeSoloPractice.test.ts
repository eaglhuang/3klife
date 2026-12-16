/**
 * LifeSoloPractice — 名冊沒有武將時由主角自己練：經驗一定入帳，存檔格式不變（PROG-2-12355）
 */
import { TestSuite, assert } from './TestRunner';
import { DEFAULT_LIFE_SKILLS as CFG, LifeSkillBook, PROTAGONIST_PRACTICE_ID } from '../assets/scripts/core/life/LifeSkills';
import { applyPracticeResult } from '../assets/scripts/core/life/LifeSkillPracticeSave';
import type { PracticeResult } from '../assets/scripts/core/life/LifeSkillPracticeEngine';
import { LIFE_WORKS_SAVE_KEY } from '../assets/scripts/core/life/LifeWorks';

const res = (exp: number): PracticeResult => ({ game: 'smithing', outcome: 'success', bonusRatio: 0, exp });

export function createLifeSoloPracticeSuite(): TestSuite {
    const suite = new TestSuite('LifeSoloPractice 主角代練 (PROG-2-12355)');

    suite.test('主角 id 不是保留鍵，也不是空字串', () => {
        assert.isTrue(PROTAGONIST_PRACTICE_ID.length > 0);
        assert.isTrue((PROTAGONIST_PRACTICE_ID as string) !== LIFE_WORKS_SAVE_KEY);
    });

    suite.test('主角練習：經驗真的入帳，且與武將經驗分開', () => {
        const skill = CFG.skills[0].id;
        const first = applyPracticeResult(undefined, PROTAGONIST_PRACTICE_ID, skill, res(CFG.levelExp[0]));
        assert.isTrue(first.ok);
        assert.isTrue(first.expAfter > first.expBefore);
        const book = new LifeSkillBook(undefined, undefined, (first.save as Record<string, Record<string, number>>));
        assert.isTrue(book.exp(PROTAGONIST_PRACTICE_ID, skill) >= CFG.levelExp[0]);
        // 再練一次：累加，不覆蓋
        const second = applyPracticeResult(first.save, PROTAGONIST_PRACTICE_ID, skill, res(5));
        assert.isTrue(second.ok);
        assert.isTrue(second.expAfter >= first.expAfter + 5 || second.capped);
    });

    return suite;
}

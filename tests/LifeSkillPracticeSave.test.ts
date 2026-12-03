/**
 * LifeSkillPracticeSave.test.ts — 練習結算寫入 lifeSkills 存檔（PROG-2-10546）
 * 覆蓋：經驗寫入、升級回報、經驗上限、非法 skillId／武將／經驗防呆、不修改原存檔、保留 lifeWorks 與他人經驗、舊檔缺欄位。
 */
import { TestSuite, assert } from './TestRunner';
import {
    DEFAULT_LIFE_SKILLS as CFG,
    DEFAULT_LIFE_SKILLS_PROFILE as PROF,
    LifeSkillBook,
    levelOfExp,
} from '../assets/scripts/core/life/LifeSkills';
import { applyPracticeResult } from '../assets/scripts/core/life/LifeSkillPracticeSave';
import type { PracticeResult } from '../assets/scripts/core/life/LifeSkillPracticeEngine';
import { LIFE_WORKS_SAVE_KEY } from '../assets/scripts/core/life/LifeWorks';
import type { LifeSkillsSave } from '../assets/scripts/core/life/LifeWorks';

const GEN = Object.keys(PROF.generals)[0];
const SKILL = CFG.skills[0].id;
const OTHER_SKILL = CFG.skills[1].id;
const CAP = CFG.levelExp[CFG.maxLevel - 1];

function res(exp: number): PracticeResult {
    return { game: 'smithing', outcome: 'success', bonusRatio: 0, exp };
}

export function createLifeSkillPracticeSaveSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillPracticeSave (PROG-2-10546)');

    suite.test('舊檔 undefined：以起始種子為底新增經驗並回報升級', () => {
        const seed = new LifeSkillBook(CFG, PROF).exp(GEN, SKILL);
        const out = applyPracticeResult(undefined, GEN, SKILL, res(CFG.levelExp[0]));
        assert.isTrue(out.ok);
        assert.equals(seed + CFG.levelExp[0], (out.save![GEN] as Record<string, number>)[SKILL]);
        assert.equals(levelOfExp(CFG, seed), out.levelBefore);
        assert.equals(levelOfExp(CFG, seed + CFG.levelExp[0]), out.levelAfter);
        assert.equals(out.levelAfter > out.levelBefore, out.leveledUp);
        assert.isFalse(out.capped);
    });

    suite.test('未觸及的技能保留起始等級種子（與 LifeSkillBook 一致）', () => {
        const out = applyPracticeResult(undefined, GEN, SKILL, res(1));
        const book = new LifeSkillBook(CFG, PROF);
        assert.equals(book.exp(GEN, OTHER_SKILL), (out.save![GEN] as Record<string, number>)[OTHER_SKILL]);
    });

    suite.test('既有經驗累加，升級前後等級正確', () => {
        const base: LifeSkillsSave = { [GEN]: { [SKILL]: CFG.levelExp[0] - 5 } as Record<string, number> };
        const out = applyPracticeResult(base, GEN, SKILL, res(10));
        assert.equals(CFG.levelExp[0] + 5, (out.save![GEN] as Record<string, number>)[SKILL]);
        assert.equals(0, out.levelBefore);
        assert.equals(1, out.levelAfter);
        assert.isTrue(out.leveledUp);
    });

    suite.test('未升級時 leveledUp 為 false', () => {
        const base: LifeSkillsSave = { [GEN]: { [SKILL]: 0 } as Record<string, number> };
        const out = applyPracticeResult(base, GEN, SKILL, res(1));
        assert.isFalse(out.leveledUp);
        assert.equals(0, out.levelAfter);
    });

    suite.test('經驗上限截斷並標記 capped', () => {
        const base: LifeSkillsSave = { [GEN]: { [SKILL]: CAP - 3 } as Record<string, number> };
        const out = applyPracticeResult(base, GEN, SKILL, res(50));
        assert.equals(CAP, (out.save![GEN] as Record<string, number>)[SKILL]);
        assert.isTrue(out.capped);
        assert.equals(CFG.maxLevel, out.levelAfter);
        assert.equals(3, out.gained);
    });

    suite.test('非法 skillId 拒絕且回傳原存檔', () => {
        const base: LifeSkillsSave = { [GEN]: { [SKILL]: 7 } as Record<string, number> };
        const out = applyPracticeResult(base, GEN, 'no_such_skill', res(10));
        assert.isFalse(out.ok);
        assert.equals('invalidSkill', out.reason!);
        assert.equals(base, out.save!);
    });

    suite.test('非法武將 id（含 lifeWorks 保留鍵、空字串）拒絕', () => {
        assert.equals('invalidGeneral', applyPracticeResult(undefined, '', SKILL, res(1)).reason!);
        assert.equals('invalidGeneral', applyPracticeResult(undefined, LIFE_WORKS_SAVE_KEY, SKILL, res(1)).reason!);
    });

    suite.test('非法經驗（負數、NaN、Infinity）拒絕', () => {
        assert.equals('invalidExp', applyPracticeResult(undefined, GEN, SKILL, res(-1)).reason!);
        assert.equals('invalidExp', applyPracticeResult(undefined, GEN, SKILL, res(NaN)).reason!);
        assert.equals('invalidExp', applyPracticeResult(undefined, GEN, SKILL, res(Infinity)).reason!);
    });

    suite.test('不修改傳入的存檔物件（不可變更新）', () => {
        const base: LifeSkillsSave = { [GEN]: { [SKILL]: 10 } as Record<string, number> };
        const snapshot = JSON.stringify(base);
        const out = applyPracticeResult(base, GEN, SKILL, res(100));
        assert.equals(snapshot, JSON.stringify(base));
        assert.isTrue(out.save !== base);
    });

    suite.test('保留 lifeWorks 帳本與其他武將經驗', () => {
        const works = { entries: [] } as unknown as LifeSkillsSave[string];
        const base: LifeSkillsSave = {
            'other-general': { [SKILL]: 42 } as Record<string, number>,
            [LIFE_WORKS_SAVE_KEY]: works,
        };
        const out = applyPracticeResult(base, GEN, SKILL, res(5));
        assert.equals(42, (out.save!['other-general'] as Record<string, number>)[SKILL]);
        assert.equals(works, out.save![LIFE_WORKS_SAVE_KEY]!);
    });

    suite.test('舊檔缺該技能欄位視為 0 經驗（不崩潰）', () => {
        const base: LifeSkillsSave = { [GEN]: { [OTHER_SKILL]: 1 } as Record<string, number> };
        const out = applyPracticeResult(base, GEN, SKILL, res(0));
        assert.isTrue(out.ok);
        assert.equals(0, out.gained);
        assert.isFalse(out.leveledUp);
    });

    suite.test('結算回傳寫入前後的熟練度總量（供結算畫面進度條）', () => {
        const seed = new LifeSkillBook(CFG, PROF).exp(GEN, SKILL);
        const out = applyPracticeResult(undefined, GEN, SKILL, res(12));
        assert.isTrue(out.ok);
        assert.equals(seed, out.expBefore);
        assert.equals(seed + 12, out.expAfter);
        assert.equals(levelOfExp(CFG, seed), out.levelBefore);
    });

    return suite;
}

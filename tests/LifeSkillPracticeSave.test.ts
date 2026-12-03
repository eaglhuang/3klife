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
import { LifeWorksLedger, mergeLifeSkillsSave, splitLifeSkillsSave } from '../assets/scripts/core/life/LifeWorks';
import { consumePracticeQuota, emptyPracticeQuota, parsePracticeQuotaConfig, practiceRemaining, seasonKeyOf } from '../assets/scripts/core/life/LifeSkillPracticeQuota';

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

    suite.test('舊版生活層 id 存檔（zhang_fei）載入時併回正式 id，經驗與次數相加不丟', () => {
        const S = seasonKeyOf(1200, 1);
        const old = {
            zhang_fei: { [SKILL]: 5 },
            'zhang-fei': { [SKILL]: 7, [OTHER_SKILL]: 2 },
            __practiceQuota: { season: S, counts: { zhang_fei: 2, 'zhang-fei': 1 } },
        } as unknown as LifeSkillsSave;
        const got = splitLifeSkillsSave(old);
        assert.isTrue(got.exp['zhang_fei'] === undefined);
        assert.equals(12, got.exp['zhang-fei'][SKILL]);
        assert.equals(2, got.exp['zhang-fei'][OTHER_SKILL]);
        assert.equals(3, got.quota.counts['zhang-fei']);
        assert.isTrue(got.quota.counts['zhang_fei'] === undefined);
    });

    suite.test('共用 3 次上限、共用一筆經驗、重開後保存', () => {
        const cfg = parsePracticeQuotaConfig({ perGeneralPerSeason: 3 });
        const S = seasonKeyOf(1200, 1);
        const id = 'zhang-fei';
        const works = new LifeWorksLedger();
        let quota = emptyPracticeQuota();
        let exp: Record<string, Record<string, number>> = {};
        let expAfter = 0;
        for (let i = 0; i < 3; i++) {
            const c = consumePracticeQuota(quota, S, id, cfg);
            assert.isTrue(c.ok);
            quota = c.state;
            const out = applyPracticeResult(mergeLifeSkillsSave(exp, works, quota), id, SKILL, res(4));
            assert.isTrue(out.ok);
            expAfter = out.expAfter;
            exp = splitLifeSkillsSave(out.save).exp;
        }
        assert.isFalse(consumePracticeQuota(quota, S, id, cfg).ok);
        // 重開：存檔 → 讀回，次數仍用盡，經驗只有一筆且等於三次合計
        const reloaded = splitLifeSkillsSave(mergeLifeSkillsSave(exp, works, quota));
        assert.equals(0, practiceRemaining(reloaded.quota, S, id, cfg));
        assert.equals(1, Object.keys(reloaded.exp).length);
        assert.equals(expAfter, reloaded.exp[id][SKILL]);
        assert.equals(new LifeSkillBook(CFG, PROF).exp(id, SKILL) + 12, reloaded.exp[id][SKILL]);
    });

    suite.test('只存在舊 ID（zhang_fei）的存檔：併入正式 id 後仍補齊起始種子（重現小豆複驗）', () => {
        const legacy = 'zhang_fei';
        const formal = 'zhang-fei';
        const save = { [legacy]: { smithing: 10 }, [LIFE_WORKS_SAVE_KEY]: undefined } as unknown as LifeSkillsSave;
        const split = splitLifeSkillsSave(save);
        const merged = mergeLifeSkillsSave(split.exp, new LifeWorksLedger(), split.quota);
        const out = applyPracticeResult(merged, formal, 'smithing', res(0));
        const seed = new LifeSkillBook(CFG, PROF).exp(formal, 'smithing');
        const seedCooking = new LifeSkillBook(CFG, PROF).exp(formal, 'cooking_brew');
        const row = out.save![formal] as Record<string, number>;
        // 期望：舊 ID 的 10 點是額外練習，併入起始種子（鍛造 seed+10），料理仍為起始值
        assert.equals(seed + 10, row['smithing']);
        assert.equals(seedCooking, row['cooking_brew']);
    });

    return suite;
}

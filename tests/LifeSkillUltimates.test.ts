/**
 * LifeSkillUltimates.test.ts — 生活技能終極絕招資料與學習判定（PROG-2-12211）
 */
import { TestSuite, assert } from './TestRunner';
import catalog from '../assets/resources/data/life-skill-catalog.json';
import {
    DEFAULT_ULTIMATES as D, validateUltimates, getUltimate, revealLevel, rollNeedExp, describeNeed, onMentorTalk,
    addStudyExp, learnChance, tryLearn, newProgress, hiddenUnlocked, hiddenHintKeys,
} from '../assets/scripts/core/life/LifeSkillUltimates';

export function createLifeSkillUltimatesSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillUltimates (PROG-2-12211)');
    const ids = (catalog as unknown as { skills: Array<{ id: string }> }).skills.map((s) => s.id).concat('buddhist_mind');
    const u = getUltimate('trading')!;

    suite.test('資料通過驗證：52 項既有技能加念佛修心共 53 招，一技一招', () => {
        assert.lengthEquals(0, validateUltimates(D, ids));
        assert.equals(53, D.ultimates.length);
    });

    suite.test('指定絕招已收錄：買賣＝討價還價、釀酒＝義結金蘭（一次兩格）', () => {
        assert.equals('討價還價', u.name);
        const brew = getUltimate('cooking_brew')!;
        assert.equals('義結金蘭', brew.name);
        assert.equals(2, brew.effect.params.slotsPerStep as number);
    });

    suite.test('友好度分級：<60 不說、60 說範圍、80 說精確', () => {
        assert.equals('none', revealLevel(59));
        assert.equals('hint', revealLevel(60));
        assert.equals('exact', revealLevel(80));
        assert.equals('none', describeNeed(u, 30, 0).level);
        assert.equals(undefined, describeNeed(u, 70, 700).exact);
        assert.equals(700, describeNeed(u, 85, 700).exact as number);
    });

    suite.test('rollNeedExp 落在範圍內且可重現', () => {
        assert.equals(u.learn.expNeed[0], rollNeedExp(u, 0));
        assert.equals(u.learn.expNeed[1], rollNeedExp(u, 0.999999));
    });

    suite.test('友好度不夠不會標記聽過；聽過後才累積研習經驗，且需 Lv5', () => {
        let p = onMentorTalk(newProgress(), u, 40, 0.5);
        assert.equals(false, p.hinted);
        p = onMentorTalk(p, u, 65, 0.5);
        assert.isTrue(p.needExp >= u.learn.expNeed[0]);
        const fixed = p.needExp;
        assert.equals(fixed, onMentorTalk(p, u, 90, 0.99).needExp);
        assert.equals(0, addStudyExp(p, u, 4, 10).studyExp);
        assert.equals(10, addStudyExp(p, u, 5, 10).studyExp);
        assert.equals(0, addStudyExp(newProgress(), u, 5, 10).studyExp);
    });

    suite.test('學會機率隨友好度線性；經驗未達不擲；保底次數必得', () => {
        assert.equals(u.learn.chance[0], learnChance(u, 60));
        assert.equals(u.learn.chance[1], learnChance(u, 100));
        let p = onMentorTalk(newProgress(), u, 70, 0);
        p = addStudyExp(p, u, 5, p.needExp - 1);
        assert.equals(false, tryLearn(p, u, 5, 100, 0).rolled);
        p = addStudyExp(p, u, 5, 1);
        for (let i = 0; i < u.learn.pityTries - 1; i++) {
            const r = tryLearn(p, u, 5, 100, 0.9999);
            assert.equals(false, r.learned);
            p = r.progress;
        }
        const last = tryLearn(p, u, 5, 100, 0.9999);
        assert.isTrue(last.learned && last.byPity);
        assert.isTrue(tryLearn(p, u, 5, 100, 0).learned);
    });

    suite.test('隱藏技能般若清心：條件缺一不可，提示句要住持友好度夠', () => {
        const h = D.hiddenSkills[0];
        const ok = { learnedUltimateIds: ['ult_buddhist_mind'], skillLevels: { buddhist_mind: 5 }, mentorFriend: 90, doneEncounters: ['enc_temple_rainy_night'] };
        assert.isTrue(hiddenUnlocked(h, ok));
        assert.equals(false, hiddenUnlocked(h, { ...ok, mentorFriend: 89 }));
        assert.equals(false, hiddenUnlocked(h, { ...ok, doneEncounters: [] }));
        assert.equals(false, hiddenUnlocked(h, { ...ok, learnedUltimateIds: [] }));
        assert.equals(0, hiddenHintKeys(h, 70).length);
        assert.equals(2, hiddenHintKeys(h, 80).length);
    });

    return suite;
}

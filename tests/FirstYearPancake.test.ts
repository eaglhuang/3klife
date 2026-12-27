// 第一年春-1：餅攤吃一次、回小院一次；只在第一年改造流程的春季；記在既有次數表
import { TestSuite, assert } from './TestRunner';
import { markPancakeStep, pancakeStep } from '../assets/scripts/core/life/FirstYearPancake';
import { emptyPracticeQuota, normalizePracticeQuota } from '../assets/scripts/core/life/LifeSkillPracticeQuota';

export function createFirstYearPancakeSuite(): TestSuite {
    const suite = new TestSuite('FirstYearPancake');

    suite.test('吃→回小院→完成；存讀後仍記得，換季不沿用', () => {
        let quota = emptyPracticeQuota();
        assert.equals('eat', pancakeStep(true, 1, quota, '1-1'));
        quota = markPancakeStep('eat', quota, '1-1');
        assert.equals('rest', pancakeStep(true, 1, quota, '1-1'));
        quota = markPancakeStep('rest', quota, '1-1');
        assert.equals('done', pancakeStep(true, 1, normalizePracticeQuota(JSON.parse(JSON.stringify(quota))), '1-1'));
        assert.equals('eat', pancakeStep(true, 1, quota, '2-1'));
    });

    suite.test('其他季、第二年、改造關著都沒有', () => {
        const q = emptyPracticeQuota();
        assert.equals(null, pancakeStep(true, 2, q, '1-2'));
        assert.equals(null, pancakeStep(false, 1, q, '1-1'));
    });

    return suite;
}

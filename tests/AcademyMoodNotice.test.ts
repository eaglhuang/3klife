/**
 * AcademyMoodNotice.test.ts — 學府心情低落提示單元測試：分段邊界、缺值、建議歇息門檻。
 */
import { assert, TestSuite } from './TestRunner';
import { isMoodLowTier, MOOD_NOTICE_LOW_TIER_ID, moodNotice } from '../assets/scripts/core/systems/nurture/AcademyMoodNotice';
import { ACADEMY_FATIGUE_RULES } from '../assets/scripts/core/systems/nurture/AcademyFatigue';
import { moodStageGainPct } from '../assets/scripts/core/systems/nurture/AcademyMood';

export function createAcademyMoodNoticeSuite(): TestSuite {
    const suite = new TestSuite('AcademyMoodNotice');

    suite.test('最低分段才顯示提示；門檻以上不顯示', () => {
        assert.equals('LOW', MOOD_NOTICE_LOW_TIER_ID, '低落分段 id');
        assert.isTrue(moodNotice(29, 0).show, '29 仍為低落');
        assert.isFalse(moodNotice(30, 0).show, '30 為普通分段，不顯示');
        assert.isTrue(moodNotice(0, 0).show, '心情 0 為低落');
    });

    suite.test('心情缺值視為初始值 60（良好分段，不顯示）', () => {
        const n = moodNotice(undefined, 0);
        assert.isFalse(n.show, '缺值不顯示');
        assert.equals(moodStageGainPct(60), n.gainPct, '良好分段收益＝五段表 110 x 整體係數');
    });

    suite.test('連練達 warnAfterTrainingTurns 建議歇息；未達不建議', () => {
        const warn = ACADEMY_FATIGUE_RULES.warnAfterTrainingTurns;
        assert.isTrue(moodNotice(50, warn).suggestRest, '達門檻建議歇息');
        assert.isFalse(moodNotice(50, warn - 1).suggestRest, '未達不建議');
        assert.equals(0, moodNotice(50, -3).consecutiveTraining, '負數連練視為 0');
    });

    suite.test('待機台詞：心情落在低落分段（LOW，大寫 id）時回 true；普通以上與缺值回 false', () => {
        assert.isTrue(isMoodLowTier(10), '低落分段下界 10 取低落台詞');
        assert.isTrue(isMoodLowTier(29), '低落分段上界 29 取低落台詞');
        assert.isFalse(isMoodLowTier(30), '30 為普通分段，不取低落台詞');
        assert.isFalse(isMoodLowTier(undefined), '缺值視為初始值 60，不取低落台詞');
    });

    suite.test('極低（VERY_LOW，0～9）沒有專屬台詞，取低落台詞', () => {
        assert.isTrue(isMoodLowTier(0), '極低下界 0 取低落台詞');
        assert.isTrue(isMoodLowTier(9), '極低上界 9 取低落台詞');
    });

    suite.test('低落時收益倍率讀取分段值', () => {
        const n = moodNotice(0, 5);
        assert.isTrue(n.show, '低落顯示');
        assert.equals(moodStageGainPct(0), n.gainPct, '低落分段收益＝五段表 85 x 整體係數');
        assert.equals(5, n.consecutiveTraining, '連練數帶出');
    });

    return suite;
}

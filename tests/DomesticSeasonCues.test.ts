/**
 * DomesticSeasonCues.test.ts — 換季結算內政產出的成果演出 cue（headless，不開 Cocos）
 *
 * 驗證：每個有正產出的資源各產一則 cue（項目、資源名、數值）；金額 0 或負數不產生；
 * 播放順序固定為 糧草→黃金→名聲→城市兵源。
 */
import { assert, TestSuite } from './TestRunner';
import { buildDomesticSeasonCues } from '../assets/scripts/core/systems/DomesticPresenter';

export function createDomesticSeasonCuesSuite(): TestSuite {
    const suite = new TestSuite('DomesticSeasonCues');

    suite.test('每個有正產出的資源各產一則 cue，項目對應農耕／商業／軍備', () => {
        const cues = buildDomesticSeasonCues({ food: 138, gold: 60, cityTroops: 80 });
        assert.equals(3, cues.length);
        assert.equals('farming', cues[0].taskId);
        assert.equals('糧草', cues[0].resourceLabel);
        assert.equals(138, cues[0].amount);
        assert.equals('commerce', cues[1].taskId);
        assert.equals(60, cues[1].amount);
        assert.equals('arms', cues[2].taskId);
        assert.equals('城市兵源', cues[2].resourceLabel);
    });

    suite.test('金額為 0、負數或缺項的資源不產生 cue', () => {
        assert.equals(0, buildDomesticSeasonCues({}).length);
        assert.equals(0, buildDomesticSeasonCues({ food: 0, gold: -5 }).length);
        const cues = buildDomesticSeasonCues({ food: -3, fame: 40 });
        assert.equals(1, cues.length);
        assert.equals('diplomacy', cues[0].taskId);
        assert.equals(40, cues[0].amount);
    });

    suite.test('金額取整數，播放順序固定為糧草、黃金、名聲、城市兵源', () => {
        const cues = buildDomesticSeasonCues({ cityTroops: 12.7, fame: 9, gold: 3.2, food: 7 });
        assert.equals(['farming', 'commerce', 'diplomacy', 'arms'].join(','), cues.map((c) => c.taskId).join(','));
        assert.equals(12, cues[3].amount);
        assert.equals(3, cues[1].amount);
    });

    return suite;
}

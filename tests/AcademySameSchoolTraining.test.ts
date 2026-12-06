import mentorTrainingJson from '../assets/resources/data/academy-mentor-training-config.json';
import {
    SAME_SCHOOL_BOND_MIN,
    SAME_SCHOOL_BONUS_PCT,
    applySameSchoolBonus,
    isSameSchoolReady,
    parseSameSchoolConfig,
    sameSchoolBonusPct,
} from '../assets/scripts/core/systems/nurture/AcademySameSchoolTraining';
import { TestSuite, assert } from './TestRunner';

/**
 * 同門特訓（羈絆橘條，規格 §4 P1「教官羈絆 80」）的純函式檢查。
 * 門檻與加成皆取自 academy-mentor-training-config.json 的 resonance 區塊（PROG-2-10496）。
 */
export function createAcademySameSchoolTrainingSuite(): TestSuite {
    const suite = new TestSuite('AcademySameSchoolTraining');

    suite.test('門檻邊界：bondMin - 1 未達標，bondMin 達標（數值取自 JSON）', () => {
        assert.isFalse(isSameSchoolReady(SAME_SCHOOL_BOND_MIN - 1), '門檻前一點不應達標');
        assert.isTrue(isSameSchoolReady(SAME_SCHOOL_BOND_MIN), '門檻本身應達標');
        assert.isTrue(isSameSchoolReady(100), '滿好感應達標');
    });

    suite.test('門檻與加成確實來自 JSON，不另立一套數值', () => {
        assert.equals(mentorTrainingJson.resonance.bondMin, SAME_SCHOOL_BOND_MIN, 'bondMin 應與 JSON 相同');
        assert.equals(mentorTrainingJson.resonance.bonusPct, SAME_SCHOOL_BONUS_PCT, 'bonusPct 應與 JSON 相同');
    });

    suite.test('非有限數好感（NaN、Infinity、-Infinity）一律不達標', () => {
        assert.isFalse(isSameSchoolReady(NaN), 'NaN 不應達標');
        assert.isFalse(isSameSchoolReady(Infinity), 'Infinity 不應達標');
        assert.isFalse(isSameSchoolReady(-Infinity), '-Infinity 不應達標');
        assert.equals(0, sameSchoolBonusPct(NaN), 'NaN 好感加成應為 0');
        assert.equals(100, applySameSchoolBonus(100, NaN), 'NaN 好感應回傳原值');
    });

    suite.test('sameSchoolBonusPct：達標回傳 JSON 的 bonusPct，未達標回 0', () => {
        assert.equals(SAME_SCHOOL_BONUS_PCT, sameSchoolBonusPct(SAME_SCHOOL_BOND_MIN), '達標應回 bonusPct');
        assert.equals(0, sameSchoolBonusPct(SAME_SCHOOL_BOND_MIN - 1), '未達標應回 0');
    });

    suite.test('加成計算：達標時 baseGain × bonusPct / 100（JSON 165 = ×1.65）', () => {
        assert.equals(Math.round((100 * SAME_SCHOOL_BONUS_PCT) / 100), applySameSchoolBonus(100, SAME_SCHOOL_BOND_MIN), '達標加成結果');
        assert.equals(165, applySameSchoolBonus(100, SAME_SCHOOL_BOND_MIN), '以目前 JSON 數值，100 應變 165');
    });

    suite.test('加成結果四捨五入到整數：7 × 1.65 = 11.55 → 12', () => {
        assert.equals(Math.round((7 * SAME_SCHOOL_BONUS_PCT) / 100), applySameSchoolBonus(7, SAME_SCHOOL_BOND_MIN), '四捨五入結果');
        assert.equals(Number.isInteger(applySameSchoolBonus(7, SAME_SCHOOL_BOND_MIN)), true, '結果應為整數');
    });

    suite.test('未達標時回傳原值，不套用加成', () => {
        assert.equals(100, applySameSchoolBonus(100, SAME_SCHOOL_BOND_MIN - 1), '未達標應回原值 100');
        assert.equals(7, applySameSchoolBonus(7, 0), '好感 0 應回原值 7');
    });

    suite.test('設定讀不到或型別錯誤時丟錯，不回退預設值', () => {
        assert.throws(() => parseSameSchoolConfig({}), '缺 resonance 應丟錯');
        assert.throws(() => parseSameSchoolConfig({ resonance: { bondMin: 'x', bonusPct: 165 } }), 'bondMin 非數字應丟錯');
        assert.throws(() => parseSameSchoolConfig({ resonance: { bondMin: 80, bonusPct: 50 } }), 'bonusPct 小於 100 應丟錯');
        assert.throws(() => parseSameSchoolConfig(null), 'null 應丟錯');
    });

    return suite;
}

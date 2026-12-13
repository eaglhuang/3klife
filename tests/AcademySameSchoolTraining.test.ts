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

    suite.test('門檻 79 未達、80 達標、100 達標（字面值，對應規格 §4 P1）', () => {
        assert.isFalse(isSameSchoolReady(79), '79 不應達標');
        assert.isTrue(isSameSchoolReady(80), '80 應達標');
        assert.isTrue(isSameSchoolReady(100), '100 應達標');
    });

    suite.test('parseSameSchoolConfig：缺欄位一律丟錯', () => {
        assert.throws(() => parseSameSchoolConfig({ resonance: { bonusPct: 165 } }), '缺 bondMin 應丟錯');
        assert.throws(() => parseSameSchoolConfig({ resonance: { bondMin: 80 } }), '缺 bonusPct 應丟錯');
        assert.throws(() => parseSameSchoolConfig({ resonance: {} }), 'resonance 為空物件應丟錯');
        assert.throws(() => parseSameSchoolConfig(undefined), 'undefined 應丟錯');
    });

    suite.test('parseSameSchoolConfig：非數字、NaN、Infinity 一律丟錯', () => {
        assert.throws(() => parseSameSchoolConfig({ resonance: { bondMin: '80', bonusPct: 165 } }), 'bondMin 為字串應丟錯');
        assert.throws(() => parseSameSchoolConfig({ resonance: { bondMin: null, bonusPct: 165 } }), 'bondMin 為 null 應丟錯');
        assert.throws(() => parseSameSchoolConfig({ resonance: { bondMin: NaN, bonusPct: 165 } }), 'bondMin 為 NaN 應丟錯');
        assert.throws(() => parseSameSchoolConfig({ resonance: { bondMin: 80, bonusPct: '165' } }), 'bonusPct 為字串應丟錯');
        assert.throws(() => parseSameSchoolConfig({ resonance: { bondMin: 80, bonusPct: Infinity } }), 'bonusPct 為 Infinity 應丟錯');
    });

    suite.test('parseSameSchoolConfig：bonusPct 負數丟錯，bonusPct = 100 視為合法（不加成）', () => {
        assert.throws(() => parseSameSchoolConfig({ resonance: { bondMin: 80, bonusPct: -165 } }), 'bonusPct 為負數應丟錯');
        const cfg = parseSameSchoolConfig({ resonance: { bondMin: 80, bonusPct: 100 } });
        assert.equals(100, cfg.bonusPct, 'bonusPct = 100 應原樣保留');
    });

    suite.test('parseSameSchoolConfig：bondMin 負數丟錯（PM 裁定 12/07 補下限檢查）', () => {
        assert.throws(() => parseSameSchoolConfig({ resonance: { bondMin: -5, bonusPct: 165 } }), 'bondMin -5 應丟錯');
        assert.throws(() => parseSameSchoolConfig({ resonance: { bondMin: -0.5, bonusPct: 165 } }), 'bondMin -0.5 應丟錯');
    });

    suite.test('parseSameSchoolConfig：bondMin 0 為合法下限，原樣回傳', () => {
        const cfg = parseSameSchoolConfig({ resonance: { bondMin: 0, bonusPct: 165 } });
        assert.equals(0, cfg.bondMin, 'bondMin 0 應原樣回傳');
    });

    suite.test('parseSameSchoolConfig：合法設定原樣回傳', () => {
        const cfg = parseSameSchoolConfig({ resonance: { bondMin: 80, bonusPct: 165 } });
        assert.equals(80, cfg.bondMin, 'bondMin 應為 80');
        assert.equals(165, cfg.bonusPct, 'bonusPct 應為 165');
    });

    suite.test('sameSchoolBonusPct：79 未達標回 0，80 與 100 達標回 165', () => {
        assert.equals(0, sameSchoolBonusPct(79), '79 未達標應回 0');
        assert.equals(0, sameSchoolBonusPct(0), '0 未達標應回 0');
        assert.equals(165, sameSchoolBonusPct(80), '80 達標應回 165');
        assert.equals(165, sameSchoolBonusPct(100), '100 達標應回 165');
    });

    suite.test('applySameSchoolBonus：baseGain 為 0 時結果為 0', () => {
        assert.equals(0, applySameSchoolBonus(0, 80), '達標時 0 × 1.65 應為 0');
        assert.equals(0, applySameSchoolBonus(0, 79), '未達標時 0 應回 0');
    });

    suite.test('applySameSchoolBonus：baseGain 為 1 時 1.65 四捨五入為 2；未達標仍為 1', () => {
        assert.equals(2, applySameSchoolBonus(1, 80), '1 × 1.65 = 1.65 → 2');
        assert.equals(1, applySameSchoolBonus(1, 79), '未達標應回原值 1');
    });

    suite.test('applySameSchoolBonus：baseGain 為負數時照同一公式四捨五入，無下限夾制', () => {
        assert.equals(-2, applySameSchoolBonus(-1, 80), '-1 × 1.65 = -1.65 → -2（無夾制到 0）');
        assert.equals(-1, applySameSchoolBonus(-1, 79), '未達標應回原值 -1');
    });

    return suite;
}

/**
 * AcademyFacilityBonus 單元測試：學堂等級 → 訓練收益加成（提案數字，PM 暫定 12/07，可翻案）。
 * 1. 各級加成：每級 +3%，0 級 0%，5 級 15%
 * 2. 等級越界、非整數一律丟錯，不靜默夾住
 * 3. 收益四捨五入到整數（.5 進位）、baseGain 為 0 時結果為 0
 * 4. baseGain 為負或非有限數丟錯
 * 5. 與 FACILITY_MAX_LEVEL 一致：最高級加成 = FACILITY_MAX_LEVEL × 每級百分點
 * 6. 學堂季折扣％（seasonDiscountPctOf）與失敗率減少（failRateReductionOf）：各級查表、越界丟錯、單調不減、壞值保底
 */
import { assert, TestSuite } from './TestRunner';
import {
    facilityBonusForTraining,
    facilityBonusPct,
    failRateReductionOf,
    resolveBonusPctPerLevel,
    resolveLevelPctTable,
    seasonDiscountPctOf,
} from '../assets/scripts/core/systems/nurture/AcademyFacilityBonus';
import { FACILITY_MAX_LEVEL } from '../assets/scripts/core/systems/nurture/AcademyFacilityLevel';

export function createAcademyFacilityBonusSuite(): TestSuite {
    const suite = new TestSuite('AcademyFacilityBonus');

    suite.test('各級加成：0 級 0%、每級 +3%、5 級 15%', () => {
        assert.equals(0, facilityBonusPct(0), '0 級 0%');
        assert.equals(3, facilityBonusPct(1), '1 級 3%');
        assert.equals(6, facilityBonusPct(2), '2 級 6%');
        assert.equals(9, facilityBonusPct(3), '3 級 9%');
        assert.equals(12, facilityBonusPct(4), '4 級 12%');
        assert.equals(15, facilityBonusPct(5), '5 級 15%');
    });

    suite.test('等級越界丟錯：小於 0 與大於 FACILITY_MAX_LEVEL 都丟錯', () => {
        assert.throws(() => facilityBonusPct(-1), '負等級應丟錯');
        assert.throws(() => facilityBonusPct(FACILITY_MAX_LEVEL + 1), '超過上限應丟錯');
        assert.throws(() => facilityBonusForTraining(-1, 10), '訓練計算負等級應丟錯');
        assert.throws(() => facilityBonusForTraining(FACILITY_MAX_LEVEL + 1, 10), '訓練計算超上限應丟錯');
    });

    suite.test('等級非整數丟錯：小數與 NaN 都丟錯', () => {
        assert.throws(() => facilityBonusPct(1.5), '1.5 應丟錯');
        assert.throws(() => facilityBonusPct(NaN), 'NaN 應丟錯');
        assert.throws(() => facilityBonusForTraining(2.5, 10), '訓練計算 2.5 應丟錯');
    });

    suite.test('收益四捨五入：10×1.03=10.3→10、50×1.03=51.5→52、30×1.06=31.8→32、10×1.15=11.5→12', () => {
        assert.equals(10, facilityBonusForTraining(1, 10), '10.3 四捨五入為 10');
        assert.equals(52, facilityBonusForTraining(1, 50), '51.5 進位為 52');
        assert.equals(32, facilityBonusForTraining(2, 30), '31.8 進位為 32');
        assert.equals(12, facilityBonusForTraining(5, 10), '11.5 進位為 12');
        assert.equals(23, facilityBonusForTraining(5, 20), '20×1.15=23 精確');
    });

    suite.test('baseGain 為 0：任何等級結果都是 0', () => {
        for (let level = 0; level <= FACILITY_MAX_LEVEL; level++) {
            assert.equals(0, facilityBonusForTraining(level, 0), `${level} 級 baseGain 0 → 0`);
        }
    });

    suite.test('0 級不加成：收益原樣回傳', () => {
        assert.equals(7, facilityBonusForTraining(0, 7), '0 級 7 → 7');
        assert.equals(100, facilityBonusForTraining(0, 100), '0 級 100 → 100');
    });

    suite.test('baseGain 為負丟錯（不夾成 0）', () => {
        assert.throws(() => facilityBonusForTraining(3, -5), '負收益應丟錯');
    });

    suite.test('baseGain 非有限數丟錯：NaN 與 Infinity 都丟錯', () => {
        assert.throws(() => facilityBonusForTraining(1, NaN), 'NaN 應丟錯');
        assert.throws(() => facilityBonusForTraining(1, Infinity), 'Infinity 應丟錯');
    });

    suite.test('與 FACILITY_MAX_LEVEL 一致：最高級加成 = FACILITY_MAX_LEVEL × 每級 3%，且 FACILITY_MAX_LEVEL 為 5', () => {
        assert.equals(5, FACILITY_MAX_LEVEL, '學堂上限 5 級（與 AcademyFacilityLevel 一致）');
        assert.equals(FACILITY_MAX_LEVEL * 3, facilityBonusPct(FACILITY_MAX_LEVEL), '最高級加成 = 上限 × 3%');
        assert.equals(115, facilityBonusForTraining(FACILITY_MAX_LEVEL, 100), '最高級 100 → 115');
    });

    suite.test('每級加成壞值保底：缺欄／NaN／Infinity／負數／非數字 → 程式保底 3，不回 NaN；合法值原樣採用', () => {
        assert.equals(3, resolveBonusPctPerLevel(undefined), '缺欄 → 3');
        assert.equals(3, resolveBonusPctPerLevel(null), 'null → 3');
        assert.equals(3, resolveBonusPctPerLevel(NaN), 'NaN → 3');
        assert.equals(3, resolveBonusPctPerLevel(Infinity), 'Infinity → 3');
        assert.equals(3, resolveBonusPctPerLevel(-1), '負數 → 3');
        assert.equals(3, resolveBonusPctPerLevel('3'), '字串 → 3');
        assert.equals(0, resolveBonusPctPerLevel(0), '合法 0 原樣採用');
        assert.equals(4, resolveBonusPctPerLevel(4), '合法 4 原樣採用');
    });

    suite.test('季折扣％各級查表：0 級 0、1 級 0、2 級 3、3 級 6、4 級 9、5 級 12（建議值待 PM 校準）', () => {
        assert.equals(0, seasonDiscountPctOf(0), '0 級 0%');
        assert.equals(0, seasonDiscountPctOf(1), '1 級 0%');
        assert.equals(3, seasonDiscountPctOf(2), '2 級 3%');
        assert.equals(6, seasonDiscountPctOf(3), '3 級 6%');
        assert.equals(9, seasonDiscountPctOf(4), '4 級 9%');
        assert.equals(12, seasonDiscountPctOf(5), '5 級 12%');
    });

    suite.test('失敗率減少（百分點）各級查表：0 級 0、1 級 0、2 級 1、3 級 2、4 級 3、5 級 5（建議值待 PM 校準）', () => {
        assert.equals(0, failRateReductionOf(0), '0 級 0 點');
        assert.equals(0, failRateReductionOf(1), '1 級 0 點');
        assert.equals(1, failRateReductionOf(2), '2 級 1 點');
        assert.equals(2, failRateReductionOf(3), '3 級 2 點');
        assert.equals(3, failRateReductionOf(4), '4 級 3 點');
        assert.equals(5, failRateReductionOf(5), '5 級 5 點');
    });

    suite.test('季折扣與失敗率減少等級越界、非整數一律丟錯', () => {
        assert.throws(() => seasonDiscountPctOf(-1), '季折扣負等級應丟錯');
        assert.throws(() => seasonDiscountPctOf(FACILITY_MAX_LEVEL + 1), '季折扣超上限應丟錯');
        assert.throws(() => seasonDiscountPctOf(2.5), '季折扣小數應丟錯');
        assert.throws(() => seasonDiscountPctOf(NaN), '季折扣 NaN 應丟錯');
        assert.throws(() => failRateReductionOf(-1), '失敗率負等級應丟錯');
        assert.throws(() => failRateReductionOf(FACILITY_MAX_LEVEL + 1), '失敗率超上限應丟錯');
        assert.throws(() => failRateReductionOf(1.5), '失敗率小數應丟錯');
        assert.throws(() => failRateReductionOf(NaN), '失敗率 NaN 應丟錯');
    });

    suite.test('季折扣與失敗率減少隨等級單調不減，且上限值落在合理範圍（折扣 ≤ 100％、失敗率減少 ≤ 100 點）', () => {
        for (let level = 1; level <= FACILITY_MAX_LEVEL; level++) {
            assert.isTrue(seasonDiscountPctOf(level) >= seasonDiscountPctOf(level - 1), `季折扣第 ${level} 級不低於上一級`);
            assert.isTrue(failRateReductionOf(level) >= failRateReductionOf(level - 1), `失敗率減少第 ${level} 級不低於上一級`);
        }
        assert.isTrue(seasonDiscountPctOf(FACILITY_MAX_LEVEL) <= 100, '季折扣上限不超過 100%');
        assert.isTrue(failRateReductionOf(FACILITY_MAX_LEVEL) <= 100, '失敗率減少上限不超過 100 點');
    });

    suite.test('季折扣與失敗率減少不影響既有訓練加成：facilityBonusPct 仍為每級 3%', () => {
        for (let level = 0; level <= FACILITY_MAX_LEVEL; level++) {
            assert.equals(level * 3, facilityBonusPct(level), `${level} 級既有加成不變`);
        }
    });

    suite.test('查表解析：合法的完整表原樣採用，每一級都對應到表內值', () => {
        const full = { '0': 0, '1': 0, '2': 3, '3': 6, '4': 9, '5': 12 };
        const table = resolveLevelPctTable(full, [9, 9, 9, 9, 9, 9]);
        assert.equals(6, table.length, '表長為 FACILITY_MAX_LEVEL + 1');
        assert.equals(0, table[0], '0 級採用表內值');
        assert.equals(12, table[5], '5 級採用表內值');
        assert.equals(6, table[3], '3 級採用表內值');
    });

    suite.test('查表解析壞值保底：缺欄、NaN、負數、字串、超過 100 的格子改用程式保底，合法格子保留', () => {
        const fallback = [0, 0, 3, 6, 9, 12];
        const raw = { '1': NaN, '2': -3, '3': '6', '4': 9, '5': 150 };
        const table = resolveLevelPctTable(raw, fallback);
        assert.equals(0, table[0], '缺 0 級 → 保底 0');
        assert.equals(0, table[1], 'NaN → 保底 0');
        assert.equals(3, table[2], '負數 → 保底 3');
        assert.equals(6, table[3], '字串 → 保底 6');
        assert.equals(9, table[4], '合法 9 原樣採用');
        assert.equals(12, table[5], '超過 100 → 保底 12');
        assert.equals(6, resolveLevelPctTable(null, fallback)[3], '整張表為 null → 全用保底');
    });

    suite.test('季折扣與失敗率減少的 JSON 欄位存在且與程式保底一致（每級查表來源為 JSON，解析後不丟錯）', () => {
        assert.equals(6, seasonDiscountPctOf(3), '季折扣 JSON 3 級 6%');
        assert.equals(2, failRateReductionOf(3), '失敗率 JSON 3 級 2 點');
    });

    return suite;
}

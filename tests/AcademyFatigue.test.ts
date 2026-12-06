/**
 * AcademyFatigue.test.ts — 學府疲勞（焦慮）單元測試：門檻邊界、休息歸零、非法行動、加成條件、不改原物件。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_FATIGUE_RULES,
    createFatigue,
    fatigueFailBonusPct,
    fatigueLevel,
    readAcademyFatigue,
    recordTurn,
    seasonFatigueFailBonusPct,
    settleSeasonFatigue,
    type AcademyFatigueAction,
    type AcademyFatigueState,
} from '../assets/scripts/core/systems/nurture/AcademyFatigue';

export function createAcademyFatigueSuite(): TestSuite {
    const suite = new TestSuite('AcademyFatigue');

    /** 連續記錄 n 回合同一行動。 */
    function playN(state: AcademyFatigueState, action: AcademyFatigueAction, n: number): AcademyFatigueState {
        let s = state;
        for (let i = 0; i < n; i++) {
            s = recordTurn(s, action);
        }
        return s;
    }

    suite.test('初始狀態為 0 回合、NONE、無加成', () => {
        const s = createFatigue();
        assert.equals(0, s.consecutiveTraining, '初始連續訓練數');
        assert.equals('NONE', fatigueLevel(s), '初始等級');
        assert.equals(0, fatigueFailBonusPct(s), '初始加成');
    });

    suite.test('academy-fatigue.json 門檻與提案數值同步（3／5／10，schemaVersion 1）', () => {
        assert.equals(1, ACADEMY_FATIGUE_RULES.schemaVersion, 'schemaVersion');
        assert.equals(3, ACADEMY_FATIGUE_RULES.warnAfterTrainingTurns, 'warnAfterTrainingTurns');
        assert.equals(5, ACADEMY_FATIGUE_RULES.exhaustedAfterTrainingTurns, 'exhaustedAfterTrainingTurns');
        assert.equals(10, ACADEMY_FATIGUE_RULES.exhaustedFailBonusPct, 'exhaustedFailBonusPct');
    });

    suite.test('門檻邊界：2 回合 NONE、3 回合進 WARN、4 回合仍 WARN、5 回合進 EXHAUSTED', () => {
        assert.equals('NONE', fatigueLevel(playN(createFatigue(), 'TRAIN', 2)), '2 回合應為 NONE');
        assert.equals('WARN', fatigueLevel(playN(createFatigue(), 'TRAIN', 3)), '3 回合應為 WARN');
        assert.equals('WARN', fatigueLevel(playN(createFatigue(), 'TRAIN', 4)), '4 回合應為 WARN');
        assert.equals('EXHAUSTED', fatigueLevel(playN(createFatigue(), 'TRAIN', 5)), '5 回合應為 EXHAUSTED');
        assert.equals('EXHAUSTED', fatigueLevel(playN(createFatigue(), 'TRAIN', 6)), '6 回合應為 EXHAUSTED');
    });

    suite.test('REST 歸零：連續 5 回合後休息，回到 0、NONE；再訓練一回合從 1 重新累計', () => {
        const exhausted = playN(createFatigue(), 'TRAIN', 5);
        const rested = recordTurn(exhausted, 'REST');
        assert.equals(0, rested.consecutiveTraining, '休息後連續數');
        assert.equals('NONE', fatigueLevel(rested), '休息後等級');
        assert.equals(0, fatigueFailBonusPct(rested), '休息後加成');
        assert.equals(1, recordTurn(rested, 'TRAIN').consecutiveTraining, '休息後再訓練');
    });

    suite.test('在 WARN 階段休息也會歸零（不必累積到 EXHAUSTED）', () => {
        const warned = playN(createFatigue(), 'TRAIN', 3);
        assert.equals('WARN', fatigueLevel(warned), '前置：應為 WARN');
        assert.equals('NONE', fatigueLevel(recordTurn(warned, 'REST')), '休息後應為 NONE');
    });

    suite.test('連續休息維持 0（REST 冪等）', () => {
        const s = playN(createFatigue(), 'REST', 3);
        assert.equals(0, s.consecutiveTraining, '連續休息後連續數');
    });

    suite.test('非法行動丟錯（SLEEP、空字串、小寫 train）', () => {
        const s = playN(createFatigue(), 'TRAIN', 2);
        assert.throws(() => recordTurn(s, 'SLEEP' as unknown as AcademyFatigueAction), '非法 SLEEP 應丟錯');
        assert.throws(() => recordTurn(s, '' as unknown as AcademyFatigueAction), '空字串應丟錯');
        assert.throws(() => recordTurn(s, 'train' as unknown as AcademyFatigueAction), '小寫 train 應丟錯');
    });

    suite.test('加成只在 EXHAUSTED 出現；NONE 與 WARN 皆為 0', () => {
        assert.equals(0, fatigueFailBonusPct(playN(createFatigue(), 'TRAIN', 2)), 'NONE 加成應為 0');
        assert.equals(0, fatigueFailBonusPct(playN(createFatigue(), 'TRAIN', 3)), 'WARN 只提示，加成應為 0');
        assert.equals(0, fatigueFailBonusPct(playN(createFatigue(), 'TRAIN', 4)), 'WARN 末段加成應為 0');
        assert.equals(10, fatigueFailBonusPct(playN(createFatigue(), 'TRAIN', 5)), 'EXHAUSTED 加成應為 10');
    });

    suite.test('recordTurn 不改動原物件，回傳新物件', () => {
        const before = { consecutiveTraining: 4 };
        const after = recordTurn(before, 'TRAIN');
        assert.equals(4, before.consecutiveTraining, '原物件連續數不應變');
        assert.equals(5, after.consecutiveTraining, '新物件連續數');
        assert.isFalse(before === after, '應回傳新物件');

        const rested = recordTurn(before, 'REST');
        assert.equals(4, before.consecutiveTraining, 'REST 後原物件也不應變');
        assert.equals(0, rested.consecutiveTraining, 'REST 新物件歸零');
    });

    suite.test('逐回合 TRAIN 累積序列：1～6 回合依序為 NONE、NONE、WARN、WARN、EXHAUSTED、EXHAUSTED', () => {
        let s = createFatigue();
        const expected: Array<'NONE' | 'WARN' | 'EXHAUSTED'> = ['NONE', 'NONE', 'WARN', 'WARN', 'EXHAUSTED', 'EXHAUSTED'];
        for (let turn = 1; turn <= expected.length; turn++) {
            s = recordTurn(s, 'TRAIN');
            assert.equals(turn, s.consecutiveTraining, `第 ${turn} 回合連續訓練數`);
            assert.equals(expected[turn - 1], fatigueLevel(s), `第 ${turn} 回合等級`);
        }
    });

    suite.test('6 回合連續訓練：仍為 EXHAUSTED，加成維持 exhaustedFailBonusPct', () => {
        const s = playN(createFatigue(), 'TRAIN', 6);
        assert.equals('EXHAUSTED', fatigueLevel(s), '6 回合等級');
        assert.equals(ACADEMY_FATIGUE_RULES.exhaustedFailBonusPct, fatigueFailBonusPct(s), '6 回合加成');
    });

    suite.test('REST 後重新累計：TRAIN×2、REST、TRAIN×3 → 3 回合 WARN、加成 0（不接續休息前的計數）', () => {
        let s = playN(createFatigue(), 'TRAIN', 2);
        s = recordTurn(s, 'REST');
        s = playN(s, 'TRAIN', 3);
        assert.equals(3, s.consecutiveTraining, '休息後重新累計的連續數');
        assert.equals('WARN', fatigueLevel(s), '重新累計 3 回合應為 WARN');
        assert.equals(0, fatigueFailBonusPct(s), 'WARN 加成應為 0');
    });

    suite.test('REST 夾在 EXHAUSTED 之後：5 回合 EXHAUSTED → REST → 1 回合 TRAIN 不再有加成', () => {
        let s = playN(createFatigue(), 'TRAIN', 5);
        assert.equals(ACADEMY_FATIGUE_RULES.exhaustedFailBonusPct, fatigueFailBonusPct(s), '前置：EXHAUSTED 加成');
        s = recordTurn(s, 'REST');
        s = recordTurn(s, 'TRAIN');
        assert.equals(1, s.consecutiveTraining, '休息後訓練一回合');
        assert.equals('NONE', fatigueLevel(s), '一回合後應為 NONE');
        assert.equals(0, fatigueFailBonusPct(s), '一回合後加成應為 0');
    });

    suite.test('季末結算（PM 裁定 12/07）：依季末連續訓練數判定一次，寫入 settledLevel，不改傳入物件', () => {
        const before = playN(createFatigue(), 'TRAIN', 5);
        const settled = settleSeasonFatigue(before);
        assert.equals('EXHAUSTED', settled.level, '5 回合季末判 EXHAUSTED');
        assert.equals(ACADEMY_FATIGUE_RULES.exhaustedFailBonusPct, settled.failBonusPct, '結算加成 10');
        assert.equals('EXHAUSTED', settled.state.settledLevel, '寫入 settledLevel');
        assert.equals(undefined, before.settledLevel, '傳入物件不被改動');
    });

    suite.test('季內加成只看 settledLevel：結算後即時等級變動不改變季內加成', () => {
        const endOfSeason = settleSeasonFatigue(playN(createFatigue(), 'TRAIN', 5)).state;
        // 再休息一回合，即時等級回 NONE；季內加成仍依結算值 EXHAUSTED
        const midSeason = recordTurn(endOfSeason, 'REST');
        assert.equals('NONE', fatigueLevel(midSeason), '即時等級已歸零');
        assert.equals(ACADEMY_FATIGUE_RULES.exhaustedFailBonusPct, seasonFatigueFailBonusPct(midSeason), '季內加成仍為結算值 10');
        const restedThenSettled = settleSeasonFatigue(recordTurn(endOfSeason, 'REST')).state;
        assert.equals(0, seasonFatigueFailBonusPct(restedThenSettled), '休息後的季末結算為 NONE，下一季加成 0');
    });

    suite.test('季末結算：WARN 只提示，結算加成為 0', () => {
        const settled = settleSeasonFatigue(playN(createFatigue(), 'TRAIN', 3));
        assert.equals('WARN', settled.level, '3 回合季末判 WARN');
        assert.equals(0, settled.failBonusPct, 'WARN 結算加成 0');
        assert.equals(0, seasonFatigueFailBonusPct(settled.state), 'WARN 下一季加成 0');
    });

    suite.test('季內加成：未結算過（settledLevel 缺值）為 0，與即時等級無關', () => {
        assert.equals(0, seasonFatigueFailBonusPct(playN(createFatigue(), 'TRAIN', 9)), '未結算不套加成');
    });

    suite.test('readAcademyFatigue：舊檔缺欄回預設（0 回合、未結算）；型別錯誤的欄位回預設', () => {
        assert.equals(0, readAcademyFatigue(undefined).consecutiveTraining, '缺欄回 0');
        assert.equals(undefined, readAcademyFatigue(undefined).settledLevel, '缺欄未結算');
        assert.equals(0, readAcademyFatigue({ consecutiveTraining: 'x' }).consecutiveTraining, '字串回 0');
        assert.equals(0, readAcademyFatigue({ consecutiveTraining: -2 }).consecutiveTraining, '負數回 0');
        assert.equals(undefined, readAcademyFatigue({ consecutiveTraining: 2, settledLevel: 'BOOM' }).settledLevel, '非法等級丟棄');
        assert.equals('WARN', readAcademyFatigue({ consecutiveTraining: 4, settledLevel: 'WARN' }).settledLevel, '合法等級保留');
    });

    return suite;
}

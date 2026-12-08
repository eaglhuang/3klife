/**
 * AcademyFacilityLevel.test.ts
 *
 * 學堂等級與夏訓（PM 暫定裁決 12/07，數值沿用卡內暫定值）：
 * 1. 單一學堂、不分科：讀書（int）、算術（pol）計入學堂進度，其餘五維不計
 * 2. 每 4 回合升一級，未滿不升；升級後進度歸零；滿 5 級後不再升、進度不累積
 * 3. 不修改傳入的 state
 * 4. 夏訓一季一次：同季第二次 ok:false 且狀態不變；不同季可再用
 * 5. 夏訓後學堂為 5 級、進度歸零
 * 6. 季序邊界沿用 AcademyGrowthRules.seasonIndexOf（每季 9 回合，第 1/10/19/28 回合起算）
 */
import {
    createFacilityLevelState,
    FACILITY_MAX_LEVEL,
    FACILITY_SUBJECT_STATS,
    FacilityLevelState,
    isFacilitySubject,
    recordTraining,
    seasonOfTurn,
    summerTraining,
    TURNS_PER_FACILITY_LEVEL,
} from '../assets/scripts/core/systems/nurture/AcademyFacilityLevel';
import { TestSuite, assert } from './TestRunner';

export function createAcademyFacilityLevelSuite(): TestSuite {
    const suite = new TestSuite('AcademyFacilityLevel');

    function trainN(state: FacilityLevelState, times: number): FacilityLevelState {
        let s = state;
        for (let i = 0; i < times; i++) s = recordTraining(s);
        return s;
    }

    suite.test('學堂科目只有讀書（int）與算術（pol），其餘五維不計入進度', () => {
        assert.equals(['int', 'pol'].join('|'), FACILITY_SUBJECT_STATS.join('|'), '學堂科目沿用五維：讀書→智力、算術→政治');
        assert.isTrue(isFacilitySubject('int'), '智力（讀書）計入');
        assert.isTrue(isFacilitySubject('pol'), '政治（算術）計入');
        assert.isFalse(isFacilitySubject('str'), '武力不計入');
        assert.isFalse(isFacilitySubject('lea'), '統率不計入');
        assert.isFalse(isFacilitySubject('cha'), '魅力不計入');
    });

    suite.test('每 4 回合升一級，第 3 回合不升', () => {
        const s3 = trainN(createFacilityLevelState(), 3);
        assert.equals(0, s3.level, '3 回合不應升級');
        assert.equals(3, s3.progressTurns, '3 回合進度應為 3');

        const s4 = recordTraining(s3);
        assert.equals(1, s4.level, '第 4 回合應升一級');
        assert.equals(0, s4.progressTurns, '升級後進度應歸零');

        const s5 = recordTraining(s4);
        assert.equals(1, s5.level, '第 5 回合不應再升');
        assert.equals(1, s5.progressTurns, '第 5 回合進度應為 1');

        const s8 = trainN(s5, 3);
        assert.equals(2, s8.level, '自第 4 回合起再累積 4 回合應升到 2 級');
        assert.equals(0, s8.progressTurns, '升到 2 級後進度應歸零');
    });

    suite.test('createFacilityLevelState 為 0 級、進度 0', () => {
        const s = createFacilityLevelState();
        assert.equals(0, s.level, '初始等級應為 0');
        assert.equals(0, s.progressTurns, '初始進度應為 0');
    });

    suite.test('學堂滿 5 級後不再升級，進度維持 0', () => {
        const s = trainN(createFacilityLevelState(), TURNS_PER_FACILITY_LEVEL * FACILITY_MAX_LEVEL);
        assert.equals(FACILITY_MAX_LEVEL, s.level, '20 回合後應為 5 級');

        const more = trainN(s, 8);
        assert.equals(FACILITY_MAX_LEVEL, more.level, '滿級後不應再升');
        assert.equals(0, more.progressTurns, '滿級後進度不應累積');
    });

    suite.test('recordTraining 不修改傳入的 state', () => {
        const before = createFacilityLevelState();
        const after = recordTraining(before);
        assert.equals(0, before.progressTurns, '原 state 不應被修改');
        assert.equals(1, after.progressTurns, '回傳值應累積 1 回合');
    });

    suite.test('夏訓一季只能觸發一次：同季第二次 ok:false 且狀態不變', () => {
        const first = summerTraining(createFacilityLevelState(), 1, []);
        assert.isTrue(first.ok, '第一次夏訓應成功');

        const second = summerTraining(first.state, 1, first.usedSeasons);
        assert.isFalse(second.ok, '同季第二次夏訓應失敗');
        assert.isTrue(second.ok === false && second.reason.length > 0, '失敗應附原因');
        assert.equals(FACILITY_MAX_LEVEL, second.state.level, '失敗時狀態應保持第一次夏訓後的結果');
    });

    suite.test('夏訓後學堂為 5 級、進度歸零，並記下已用季，且不修改原 state', () => {
        const s = trainN(createFacilityLevelState(), 2);
        const r = summerTraining(s, 0, []);
        assert.isTrue(r.ok, '夏訓應成功');
        if (!r.ok) return;
        assert.equals(FACILITY_MAX_LEVEL, r.state.level, '夏訓後應為 5 級');
        assert.equals(0, r.state.progressTurns, '夏訓後進度應歸零');
        assert.equals(0, s.level, '夏訓不應修改原 state');
        assert.equals(1, r.usedSeasons.length, '應記錄一個已用季');
        assert.equals(0, r.usedSeasons[0], '已用季應為 0');
    });

    suite.test('不同季仍可各自夏訓一次，usedSeasons 不被修改', () => {
        const used0: number[] = [0];
        const r = summerTraining(createFacilityLevelState(), 2, used0);
        assert.isTrue(r.ok, '第 2 季應可夏訓');
        assert.equals(1, used0.length, '傳入的 usedSeasons 不應被修改');
        assert.equals(2, r.usedSeasons.length, '新 usedSeasons 應含兩季');
    });

    suite.test('季序邊界：第 1、9 回合為第 0 季，第 10、18 為第 1 季，第 19、28、36 回合依序進位', () => {
        assert.equals(0, seasonOfTurn(1), '第 1 回合應為第 0 季');
        assert.equals(0, seasonOfTurn(9), '第 9 回合應為第 0 季');
        assert.equals(1, seasonOfTurn(10), '第 10 回合應為第 1 季');
        assert.equals(1, seasonOfTurn(18), '第 18 回合應為第 1 季');
        assert.equals(2, seasonOfTurn(19), '第 19 回合應為第 2 季');
        assert.equals(3, seasonOfTurn(28), '第 28 回合應為第 3 季');
        assert.equals(3, seasonOfTurn(36), '第 36 回合應為第 3 季');
    });

    suite.test('seasonOfTurn 回合小於 1 丟錯', () => {
        assert.throws(() => seasonOfTurn(0), '第 0 回合應丟錯');
    });

    return suite;
}

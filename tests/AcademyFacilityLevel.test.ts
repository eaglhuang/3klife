/**
 * AcademyFacilityLevel.test.ts
 *
 * 學堂等級與夏訓（提案數字，待 PM 確認）：
 * 1. 每學堂 4 回合升一級，未滿不升；滿 5 級後不再升
 * 2. 升級後進度歸零；學堂之間互不影響；不修改傳入的 state
 * 3. 夏訓一季一次：同季第二次 ok:false 且狀態不變；不同季可再用
 * 4. 夏訓後所有學堂為 5 級、進度歸零
 * 5. 季序邊界沿用 AcademyGrowthRules.seasonIndexOf（每季 9 回合，第 1/10/19/28 回合起算）
 */
import {
    createFacilityState,
    recordTraining,
    seasonOfTurn,
    summerTraining,
    AcademyFacilityState,
} from '../assets/scripts/core/systems/nurture/AcademyFacilityLevel';
import { TestSuite, assert } from './TestRunner';

export function createAcademyFacilityLevelSuite(): TestSuite {
    const suite = new TestSuite('AcademyFacilityLevel');

    const IDS = ['martial', 'letters', 'ritual'];

    function trainN(state: AcademyFacilityState, id: string, times: number): AcademyFacilityState {
        let s = state;
        for (let i = 0; i < times; i++) s = recordTraining(s, id);
        return s;
    }

    suite.test('每學堂累積 4 回合才升一級，第 3 回合不升', () => {
        const s3 = trainN(createFacilityState(IDS), 'martial', 3);
        assert.equals(0, s3.martial.level, '3 回合不應升級');
        assert.equals(3, s3.martial.progressTurns, '3 回合進度應為 3');

        const s4 = recordTraining(s3, 'martial');
        assert.equals(1, s4.martial.level, '第 4 回合應升一級');
        assert.equals(0, s4.martial.progressTurns, '升級後進度應歸零');

        const s5 = recordTraining(s4, 'martial');
        assert.equals(1, s5.martial.level, '第 5 回合（下一級進度第 1 回合）不應再升');
        assert.equals(1, s5.martial.progressTurns, '第 5 回合進度應為 1');

        const s8 = trainN(s5, 'martial', 3);
        assert.equals(2, s8.martial.level, '第 8 回合（自第 4 回合起累積 4 回合）應升到 2 級');
        assert.equals(0, s8.martial.progressTurns, '升到 2 級後進度應歸零');
    });

    suite.test('createFacilityState 每個學堂 0 級、進度 0，空清單得空物件', () => {
        const s = createFacilityState(IDS);
        assert.equals(IDS.length, Object.keys(s).length, '學堂數量應與輸入相同');
        for (const id of IDS) {
            assert.equals(0, s[id].level, `${id} 初始等級應為 0`);
            assert.equals(0, s[id].progressTurns, `${id} 初始進度應為 0`);
        }
        assert.equals(0, Object.keys(createFacilityState([])).length, '空清單應得空狀態');
    });

    suite.test('學堂等級滿 5 後不再升級，進度維持 0', () => {
        const s = trainN(createFacilityState(IDS), 'letters', 4 * 5);
        assert.equals(5, s.letters.level, '20 回合後應為 5 級');

        const more = trainN(s, 'letters', 8);
        assert.equals(5, more.letters.level, '滿級後不應再升');
        assert.equals(0, more.letters.progressTurns, '滿級後進度不應累積');
    });

    suite.test('recordTraining 不修改傳入的 state，且只影響指定學堂', () => {
        const before = createFacilityState(IDS);
        const after = recordTraining(before, 'ritual');
        assert.equals(0, before.ritual.progressTurns, '原 state 不應被修改');
        assert.equals(1, after.ritual.progressTurns, '指定學堂應累積 1 回合');
        assert.equals(0, after.martial.progressTurns, '其他學堂不受影響');
        assert.equals(0, after.letters.level, '其他學堂等級不受影響');
    });

    suite.test('recordTraining 遇到未知學堂 id 丟錯', () => {
        assert.throws(() => recordTraining(createFacilityState(IDS), 'nonexistent'));
    });

    suite.test('夏訓一季只能觸發一次：同季第二次 ok:false 且狀態不變', () => {
        const start = createFacilityState(IDS);
        const first = summerTraining(start, 1, []);
        assert.isTrue(first.ok, '第一次夏訓應成功');

        const second = summerTraining(first.state, 1, first.usedSeasons);
        assert.isFalse(second.ok, '同季第二次夏訓應失敗');
        assert.isTrue(second.ok === false && second.reason.length > 0, '失敗應附原因');
        assert.equals(5, second.state.martial.level, '失敗時狀態應保持第一次夏訓後的結果');
    });

    suite.test('夏訓後所有學堂 5 級、進度歸零，並記下已用季', () => {
        const s = trainN(createFacilityState(IDS), 'martial', 2);
        const r = summerTraining(s, 0, []);
        assert.isTrue(r.ok, '夏訓應成功');
        if (!r.ok) return;
        for (const id of IDS) {
            assert.equals(5, r.state[id].level, `${id} 夏訓後應為 5 級`);
            assert.equals(0, r.state[id].progressTurns, `${id} 夏訓後進度應歸零`);
        }
        assert.equals(0, s.martial.level, '夏訓不應修改原 state');
        assert.equals(1, r.usedSeasons.length, '應記錄一個已用季');
        assert.equals(0, r.usedSeasons[0], '已用季應為 0');
    });

    suite.test('不同季仍可各自夏訓一次，usedSeasons 不被修改', () => {
        const used0: number[] = [0];
        const r = summerTraining(createFacilityState(IDS), 2, used0);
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

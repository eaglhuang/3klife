/**
 * AcademyFacilityTraining 單元測試（PROG-2-11052）：學堂等級產生端接入訓練引擎。
 * 1. 讀書（智力）、算術（政治）的 TRAIN 計入學堂進度，每 4 回合升一級，上限 5 級
 * 2. 其他三維的 TRAIN 與休息不改學堂欄位
 * 3. 升級當回合的收益仍以訓練前的等級計算（進度推進在 applyTrain 之後）
 * 4. 同一輸入同一輸出（不消耗 RNG 步數以外的隨機來源）
 */
import { assert, TestSuite } from './TestRunner';
import {
    AcademyId,
    type AcademyActionPayload,
    type AcademyStateSnapshot,
    type AcademyStatKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';

const ADMISSION = {
    worldSeed: 'world-facility-train',
    clanUuid: 'clan-facility-train',
    childId: 'child-facility-train',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 48,
    initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
};

function trainAction(stat: AcademyStatKey): AcademyActionPayload {
    return { actionType: 'TRAIN', targetStat: stat };
}

/**
 * 依序訓練 n 次（打斷點自動選第一個選項）。
 * 回傳的快照已把 n 次 TRAIN 全部結算完成；若中途結業則提早停止。
 */
function trainTimes(start: AcademyStateSnapshot, stats: readonly AcademyStatKey[]): AcademyStateSnapshot {
    let state = start;
    let trained = 0;
    for (let guard = 0; guard < 200 && trained < stats.length && !state.graduated; guard++) {
        if (state.pendingInterrupt) {
            state = resolveAcademyAction(state, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: state.interruptOptions[0] });
            continue;
        }
        state = resolveAcademyAction(state, trainAction(stats[trained]));
        trained += 1;
    }
    return state;
}

function repeat(stat: AcademyStatKey, n: number): AcademyStatKey[] {
    return Array.from({ length: n }, () => stat);
}

export function createAcademyFacilityTrainingSuite(): TestSuite {
    const suite = new TestSuite('AcademyFacilityTraining');

    suite.test('讀書（智力）訓練 4 回合升一級，進度歸零', () => {
        const three = trainTimes(createAcademySnapshot(ADMISSION), repeat('int', 3));
        assert.equals(0, three.facilityLevel ?? 0, '3 回合不應升級');
        assert.equals(3, three.facilityProgressTurns, '3 回合進度應為 3');

        const four = trainTimes(three, ['int']);
        assert.equals(1, four.facilityLevel, '第 4 回合應升到 1 級');
        assert.equals(0, four.facilityProgressTurns, '升級後進度歸零');
    });

    suite.test('算術（政治）同樣計入學堂進度', () => {
        const four = trainTimes(createAcademySnapshot(ADMISSION), repeat('pol', 4));
        assert.equals(1, four.facilityLevel, '4 次政治訓練應升到 1 級');
        assert.equals(0, four.facilityProgressTurns, '升級後進度歸零');
    });

    suite.test('武力、統率、魅力的訓練與休息不改學堂欄位', () => {
        const plan: AcademyStatKey[] = [...repeat('str', 3), ...repeat('lea', 3), ...repeat('cha', 3)];
        let state = trainTimes(createAcademySnapshot(ADMISSION), plan);
        if (state.pendingInterrupt) {
            state = resolveAcademyAction(state, { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: state.interruptOptions[0] });
        }
        state = resolveAcademyAction(state, { actionType: 'REST' });
        assert.isTrue(!('facilityLevel' in state) || state.facilityLevel === undefined, '非學堂科目不寫入等級');
        assert.isTrue(!('facilityProgressTurns' in state) || state.facilityProgressTurns === undefined, '非學堂科目不寫入進度');
    });

    suite.test('學堂等級上限 5：滿級後再訓練學堂科目，等級與進度都不變', () => {
        const twentyFour = trainTimes(createAcademySnapshot(ADMISSION), [...repeat('int', 12), ...repeat('pol', 12)]);
        assert.equals(5, twentyFour.facilityLevel, '24 次學堂科目訓練應到 5 級');
        assert.equals(0, twentyFour.facilityProgressTurns, '滿級後進度為 0');

        const more = trainTimes(twentyFour, repeat('int', 4));
        assert.equals(5, more.facilityLevel, '滿級後不再升');
        assert.equals(0, more.facilityProgressTurns, '滿級後進度不累積');
    });

    suite.test('升級當回合的收益仍以訓練前的 0 級計算', () => {
        const base = createAcademySnapshot(ADMISSION);
        // A：快要升級（0 級、進度 3），第 4 次訓練會升到 1 級
        const nearLevelUp: AcademyStateSnapshot = { ...base, facilityLevel: 0, facilityProgressTurns: 3 };
        // C：無學堂欄位的舊快照，同一把種子同一步數，收益應與 A 逐位元相同（都以 0 級計算）
        const legacy: AcademyStateSnapshot = { ...base };
        const a = resolveAcademyAction(nearLevelUp, trainAction('int'));
        const c = resolveAcademyAction(legacy, trainAction('int'));
        assert.equals(1, a.facilityLevel, 'A 應在本次訓練後升到 1 級');
        assert.equals(c.stats.int, a.stats.int, '本回合收益以訓練前的 0 級計算，與舊快照相同');
    });

    suite.test('同一輸入得到同一輸出（學堂進度不引入額外隨機）', () => {
        const start = createAcademySnapshot(ADMISSION);
        const first = resolveAcademyAction(start, trainAction('pol'));
        const second = resolveAcademyAction(start, trainAction('pol'));
        assert.equals(JSON.stringify(first), JSON.stringify(second), '相同輸入應得相同快照');
    });

    return suite;
}

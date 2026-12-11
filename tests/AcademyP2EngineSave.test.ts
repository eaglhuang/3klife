/**
 * AcademyP2EngineSave 單元測試（PROG-2-11044）：學府 P2 純邏輯模組接入訓練引擎與存檔。
 * 1. 學堂加成接到訓練收益：0 級與未設定逐位元相同，高等級收益較高
 * 2. 季訓練回合計數：每次訓練 +1，跨季結算後歸零
 * 3. 存檔舊檔相容：缺欄不補值、不補發點數，學會戰法去重、保留順序，壞值回預設
 */
import { assert, TestSuite } from './TestRunner';
import {
    AcademyId,
    type AcademyActionPayload,
    type AcademyStateSnapshot,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { normalizeAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { readAcademyPoints } from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import type { GameTimeState } from '../assets/scripts/core/systems/GameClock';

const ADMISSION = {
    worldSeed: 'world-p2',
    clanUuid: 'clan-p2',
    childId: 'child-p2',
    academyId: AcademyId.YINGCHUAN,
    admissionTurn: 48,
    initialStats: { str: 30, lea: 40, int: 50, pol: 45, cha: 35 },
};

const TRAIN_INT: AcademyActionPayload = { actionType: 'TRAIN', targetStat: 'int' };

/** 把快照轉成「舊版存檔」：拿掉 P2 新欄位。 */
function legacyOf(snapshot: AcademyStateSnapshot): AcademyStateSnapshot {
    const copy = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
    for (const key of ['facilityLevel', 'seasonTrainTurns', 'quickLearn', 'talentAwaken', 'opportunitySkill', 'academyPoints', 'academyFatigue']) {
        delete copy[key];
    }
    return copy as unknown as AcademyStateSnapshot;
}

const FALLBACK_TIME = { currentYear: 1, currentSeason: 0, totalSeasonsElapsed: 0, currentMode: 'NORMAL' } as unknown as GameTimeState;

/** 以 int 訓練一次，回傳 int 增益。 */
function intGainAfterOneTrain(base: AcademyStateSnapshot): number {
    const after = resolveAcademyAction(base, TRAIN_INT);
    return after.stats.int - base.stats.int;
}

export function createAcademyP2EngineSaveSuite(): TestSuite {
    const suite = new TestSuite('AcademyP2EngineSave');

    suite.test('學堂加成：0 級與未設定的訓練收益逐位元相同', () => {
        const unset = createAcademySnapshot(ADMISSION);
        const level0 = { ...createAcademySnapshot(ADMISSION), facilityLevel: 0 };
        assert.equals(intGainAfterOneTrain(unset), intGainAfterOneTrain(level0), '0 級不改變收益');
    });

    suite.test('學堂加成：高等級的訓練收益不低於 0 級，且 5 級嚴格較高', () => {
        const level0 = createAcademySnapshot(ADMISSION);
        const level5 = { ...createAcademySnapshot(ADMISSION), facilityLevel: 5 };
        const gain0 = intGainAfterOneTrain(level0);
        const gain5 = intGainAfterOneTrain(level5);
        assert.isTrue(gain5 >= gain0, '5 級不低於 0 級');
        assert.isTrue(gain0 === 0 || gain5 > gain0, '有收益時 5 級嚴格較高');
    });

    suite.test('季訓練回合計數：每次訓練 +1，休息不計', () => {
        let state = createAcademySnapshot(ADMISSION);
        assert.equals(undefined, state.seasonTrainTurns, '新局未設定，視為 0');
        state = resolveAcademyAction(state, TRAIN_INT);
        state = resolveAcademyAction(state, { actionType: 'REST' });
        assert.equals(1, state.seasonTrainTurns, '休息不計，只計一次訓練');
    });

    suite.test('季末結算：跨季後本季訓練回合歸零，天賦狀態保持合法範圍', () => {
        let state = createAcademySnapshot(ADMISSION);
        for (let guard = 0; guard < 60 && state.currentTurn < 11 && !state.graduated; guard++) {
            const action: AcademyActionPayload = state.pendingInterrupt
                ? { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: state.interruptOptions[0] }
                : TRAIN_INT;
            state = resolveAcademyAction(state, action);
        }
        assert.isTrue(state.currentTurn >= 10, '已跨過第 9 回合季末');
        assert.isTrue((state.seasonTrainTurns ?? 0) <= 2, '跨季後計數從零重算，不含前一季累計');
        const awakenings = state.talentAwaken?.awakenings ?? 0;
        assert.isTrue(awakenings >= 0 && awakenings <= 1, '覺醒次數在 0～1');
    });

    suite.test('存檔舊檔相容：缺欄不補值，不寫入新欄位，不補發點數', () => {
        const record = normalizeAcademyRecord({
            committed: legacyOf(createAcademySnapshot(ADMISSION)),
            before: null,
            action: null,
            acknowledged: true,
        }, FALLBACK_TIME);
        assert.isTrue(record !== null, '舊檔仍可讀回');
        const c = record!.committed as unknown as Record<string, unknown>;
        for (const key of ['facilityLevel', 'seasonTrainTurns', 'quickLearn', 'talentAwaken', 'opportunitySkill', 'academyPoints', 'academyFatigue']) {
            assert.isTrue(!(key in c), `${key} 不得被補進舊檔`);
        }
    });

    suite.test('存檔：學會戰法去重、忽略空字串與非字串，且保留原順序', () => {
        const base = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION))) as Record<string, unknown>;
        base.learnedTactics = ['TAC_B', 'TAC_A', 'TAC_B', '', 42, 'TAC_C'];
        const record = normalizeAcademyRecord({ committed: base, before: null, action: null, acknowledged: true }, FALLBACK_TIME);
        assert.equals(['TAC_B', 'TAC_A', 'TAC_C'].join('|'), record!.committed.learnedTactics.join('|'), '去重後保留首見順序');
    });

    suite.test('存檔壞值：學堂等級越界、季回合為負、帳本對不上時回預設，不拖垮整份紀錄', () => {
        const base = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION))) as Record<string, unknown>;
        base.facilityLevel = 9;
        base.seasonTrainTurns = -3;
        base.academyPoints = { balance: 99, earned: 2, spent: 0 };
        base.talentAwaken = { awakenings: 'many' };
        const record = normalizeAcademyRecord({ committed: base, before: null, action: null, acknowledged: true }, FALLBACK_TIME);
        assert.isTrue(record !== null, '整份紀錄仍可讀回');
        const c = record!.committed as unknown as Record<string, unknown>;
        assert.isTrue(!('facilityLevel' in c), '越界等級移除，視為無加成');
        assert.isTrue(!('seasonTrainTurns' in c), '負數移除');
        assert.equals(0, readAcademyPoints(c.academyPoints).balance, '對不上的帳本回空');
        assert.equals(0, (c.talentAwaken as { awakenings: number }).awakenings, '壞覺醒次數回 0');
    });

    suite.test('存檔往返：新欄位寫入後 JSON 存取讀回數值不變', () => {
        const base = { ...createAcademySnapshot(ADMISSION), facilityLevel: 3, seasonTrainTurns: 4 };
        const record = normalizeAcademyRecord({ committed: base, before: null, action: null, acknowledged: true }, FALLBACK_TIME);
        const again = normalizeAcademyRecord(JSON.parse(JSON.stringify(record)), FALLBACK_TIME);
        assert.equals(3, again!.committed.facilityLevel, '學堂等級 3');
        assert.equals(4, again!.committed.seasonTrainTurns, '季訓練回合 4');
    });

    suite.test('enginewire2：turnTotalHistory 舊檔缺值補空陣列，壞值過濾並截成最新 36 筆', () => {
        const base = JSON.parse(JSON.stringify(createAcademySnapshot(ADMISSION))) as Record<string, unknown>;
        delete base.turnTotalHistory;
        const legacy = normalizeAcademyRecord({ committed: base, before: null, action: null, acknowledged: true }, FALLBACK_TIME);
        assert.equals(0, legacy!.committed.turnTotalHistory!.length, '缺值補空陣列');
        base.turnTotalHistory = [...Array.from({ length: 40 }, (_, i) => i), 'x', -1, NaN];
        const bad = normalizeAcademyRecord({ committed: base, before: null, action: null, acknowledged: true }, FALLBACK_TIME);
        assert.equals(36, bad!.committed.turnTotalHistory!.length, '上限 36');
        assert.equals(39, bad!.committed.turnTotalHistory![35], '留最新');
        base.turnTotalHistory = 'oops';
        const worse = normalizeAcademyRecord({ committed: base, before: null, action: null, acknowledged: true }, FALLBACK_TIME);
        assert.equals(0, worse!.committed.turnTotalHistory!.length, '非陣列回空');
    });

    return suite;
}

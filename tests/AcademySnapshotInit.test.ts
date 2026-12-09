/**
 * AcademySnapshotInit — 新快照啟用 #3744 引擎掛接（injury／yearTrainByStat／yearRingByStat），
 * 以及舊存檔讀入時補同樣預設、不改既有進度。
 */
import { assert, TestSuite } from './TestRunner';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { createInjury } from '../assets/scripts/core/systems/nurture/AcademyInjury';
import { normalizeAcademySnapshotP2 } from '../assets/scripts/core/services/GameAcademySaveStore';

const STATS = { str: 30, lea: 40, int: 50, pol: 45, cha: 35 };

function admit(childId: string): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'world-snapinit', clanUuid: 'clan-snapinit', childId,
        academyId: AcademyId.YINGCHUAN, admissionTurn: 48, initialStats: { ...STATS },
    });
}

function clone(s: AcademyStateSnapshot): Record<string, unknown> {
    return JSON.parse(JSON.stringify(s)) as Record<string, unknown>;
}

function legacyOf(s: AcademyStateSnapshot): AcademyStateSnapshot {
    const raw = clone(s);
    delete raw.injury;
    delete raw.yearTrainByStat;
    delete raw.yearRingByStat;
    return raw as unknown as AcademyStateSnapshot;
}

function playThrough(start: AcademyStateSnapshot): AcademyStateSnapshot {
    let state: AcademyStateSnapshot = { ...start, controlMode: AcademyControlMode.AUTO };
    for (let guard = 0; guard < 90 && !state.graduated; guard++) {
        state = resolveAcademyAction(state, state.pendingInterrupt
            ? { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: state.interruptOptions[0] }
            : state.energy < 40 ? { actionType: 'REST' } : { actionType: 'TRAIN', targetStat: 'int' });
    }
    return state;
}

export function createAcademySnapshotInitSuite(): TestSuite {
    const suite = new TestSuite('AcademySnapshotInit');

    suite.test('新快照帶無傷狀態', () => {
        assert.equals(JSON.stringify(createInjury()), JSON.stringify(admit('a').injury));
    });

    suite.test('新快照帶空的學年訓練與彩圈統計', () => {
        const s = admit('a');
        assert.equals('{}', JSON.stringify(s.yearTrainByStat));
        assert.equals('{}', JSON.stringify(s.yearRingByStat));
    });

    suite.test('其他選填欄位仍缺值不啟動', () => {
        const s = admit('a') as unknown as Record<string, unknown>;
        for (const key of ['summerCamp', 'outingEncounterCandidates', 'goddessPrayer', 'knowledgeLedger']) {
            assert.isTrue(!(key in s));
        }
    });

    suite.test('每份新快照的統計物件各自獨立，不共用參照', () => {
        const a = admit('a');
        const b = admit('b');
        assert.isTrue(a.yearTrainByStat !== b.yearTrainByStat);
        assert.isTrue(a.injury !== b.injury);
    });

    suite.test('修滿 36 回合後第 1、2、3 學年都有祈禱結果', () => {
        const done = playThrough(admit('run-1'));
        assert.isTrue(done.graduated);
        assert.equals(3, done.goddessPrayer?.results.length);
    });

    suite.test('新快照整局重跑結果相同（確定性）', () => {
        assert.equals(JSON.stringify(playThrough(admit('run-2'))), JSON.stringify(playThrough(admit('run-2'))));
    });

    suite.test('舊檔讀入補上三個欄位的預設', () => {
        const loaded = normalizeAcademySnapshotP2(legacyOf(admit('old-1')));
        assert.equals(JSON.stringify(createInjury()), JSON.stringify(loaded.injury));
        assert.equals('{}', JSON.stringify(loaded.yearTrainByStat));
        assert.equals('{}', JSON.stringify(loaded.yearRingByStat));
    });

    suite.test('舊檔讀入不改既有進度欄位', () => {
        const mid = playThroughTo(admit('old-2'), 9);
        const legacy = legacyOf(mid);
        const loaded = clone(normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(legacy)) as AcademyStateSnapshot));
        const before = clone(legacy as AcademyStateSnapshot);
        for (const key of Object.keys(before)) {
            assert.equals(JSON.stringify(before[key]), JSON.stringify(loaded[key]));
        }
    });

    suite.test('已有的傷勢與統計讀回保留，不被預設蓋掉', () => {
        const base = { ...admit('old-3'), injury: { kind: 'sprain', turnsLeft: 2 }, yearTrainByStat: { int: 3 }, yearRingByStat: { int: 1 } };
        const loaded = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(base)) as AcademyStateSnapshot);
        assert.equals(2, loaded.injury?.turnsLeft);
        assert.equals(3, loaded.yearTrainByStat?.int);
        assert.equals(1, loaded.yearRingByStat?.int);
    });

    suite.test('壞值讀回退成預設，不丟錯', () => {
        const base = { ...admit('old-4'), injury: 'x', yearTrainByStat: [1, 2], yearRingByStat: { int: -1, luk: 4 } };
        const loaded = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(base)) as AcademyStateSnapshot);
        assert.equals(0, loaded.injury?.turnsLeft);
        assert.equals('{}', JSON.stringify(loaded.yearTrainByStat));
        assert.equals('{}', JSON.stringify(loaded.yearRingByStat));
    });

    suite.test('正規化重複執行結果不變', () => {
        const once = normalizeAcademySnapshotP2(legacyOf(admit('old-5')));
        const twice = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(once)) as AcademyStateSnapshot);
        assert.equals(JSON.stringify(once), JSON.stringify(twice));
    });

    suite.test('舊檔補值後跑完剩餘回合能正常結業', () => {
        const mid = playThroughTo(admit('old-6'), 15);
        const loaded = normalizeAcademySnapshotP2(JSON.parse(JSON.stringify(legacyOf(mid))) as AcademyStateSnapshot);
        assert.isTrue(playThrough(loaded).graduated);
    });

    return suite;
}

function playThroughTo(start: AcademyStateSnapshot, turn: number): AcademyStateSnapshot {
    let state: AcademyStateSnapshot = { ...start, controlMode: AcademyControlMode.AUTO };
    for (let guard = 0; guard < 90 && state.currentTurn < turn && !state.graduated; guard++) {
        state = resolveAcademyAction(state, state.pendingInterrupt
            ? { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: state.interruptOptions[0] }
            : state.energy < 40 ? { actionType: 'REST' } : { actionType: 'TRAIN', targetStat: 'int' });
    }
    return state;
}

/**
 * AcademyStepRule — 學府培育一步的純規則（SRV-14 第 6.3 節；PROG-2-12700）
 *
 * 鎖住：與舊路徑（commit＋勁敵勝場＋支援羈絆）結果一致、同輸入同輸出、未確認上一步要拒絕、
 * 不合法動作要拒絕、紀錄上其他欄位原樣保留、不改到傳入物件。
 */
import { assert, TestSuite } from './TestRunner';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, type AcademyActionPayload } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { AcademyAntiSLManager, type AcademySaveRecord, type IAcademySaveStore } from '../assets/scripts/core/systems/nurture/AcademyAntiSLManager';
import { withRivalWinRecorded, rivalResultOf } from '../assets/scripts/core/systems/nurture/AcademyRival';
import { settleSupportBondStep, type AcademySupportBondConfig, type SupportBondMentor } from '../assets/scripts/core/systems/nurture/AcademySupportBondChain';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { applyAcademyStep, AcademyStepRejected } from '../assets/scripts/core/systems/nurture/AcademyStepRule';

function fresh(): AcademySaveRecord {
    const committed = createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 0,
        initialStats: { str: 30, lea: 30, int: 30, pol: 30, cha: 30 },
    }, YINGCHUAN_GIMMICK);
    return { committed, before: null, action: null, acknowledged: true };
}

class MemStore implements IAcademySaveStore {
    constructor(public rec: AcademySaveRecord | null) {}
    write(r: AcademySaveRecord): void { this.rec = JSON.parse(JSON.stringify(r)); }
    read(): AcademySaveRecord | null { return this.rec ? JSON.parse(JSON.stringify(this.rec)) : null; }
}

/** 舊路徑：控制器 act() 原本的三段（commit、勁敵勝場、支援羈絆） */
function oldPath(rec: AcademySaveRecord, action: AcademyActionPayload, mentors: SupportBondMentor[], config?: AcademySupportBondConfig): AcademySaveRecord {
    const store = new MemStore(JSON.parse(JSON.stringify(rec)));
    let next = new AcademyAntiSLManager(store, YINGCHUAN_GIMMICK).commit(action);
    next = withRivalWinRecorded(next, rivalResultOf(rec.committed, next));
    next = settleSupportBondStep(next, mentors, config).snapshot;
    return { committed: next, before: rec.committed, action, acknowledged: false };
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function codeOf(fn: () => unknown): string {
    try { fn(); } catch (e) { return e instanceof AcademyStepRejected ? e.code : 'OTHER'; }
    return 'OK';
}

export function createAcademyStepRuleSuite(): TestSuite {
    const suite = new TestSuite('AcademyStepRule (學府培育一步純規則 PROG-2-12700)');

    suite.test('訓練、休息：結果與舊路徑一致，紀錄變成未確認', () => {
        for (const action of [{ actionType: 'TRAIN', targetStat: 'str' }, { actionType: 'REST' }] as AcademyActionPayload[]) {
            const rec = fresh();
            const out = applyAcademyStep(rec, { action });
            assert.isTrue(same(oldPath(rec, action, []), out.record), action.actionType);
            assert.equals(false, out.record.acknowledged);
        }
    });

    suite.test('同輸入同輸出，且不改到傳入的紀錄', () => {
        const rec = fresh();
        const snap = JSON.stringify(rec);
        const a = applyAcademyStep(rec, { action: { actionType: 'TRAIN', targetStat: 'int' } });
        const b = applyAcademyStep(rec, { action: { actionType: 'TRAIN', targetStat: 'int' } });
        assert.isTrue(same(a, b));
        assert.equals(snap, JSON.stringify(rec));
    });

    suite.test('期中回合：勁敵比分與勝場記錄跟舊路徑一致', () => {
        const rec = fresh();
        rec.committed.currentTurn = ACADEMY_GROWTH_RULES.midtermGoal.turn;
        for (const k of ['str', 'lea', 'int', 'pol', 'cha'] as const) rec.committed.stats[k] = 400;
        const action: AcademyActionPayload = { actionType: 'TRAIN', targetStat: 'str' };
        const out = applyAcademyStep(rec, { action });
        assert.isTrue(out.rival !== null, '期中要有比分');
        assert.isTrue(same(oldPath(rec, action, []), out.record));
    });

    suite.test('支援羈絆到期：屬性與已播事件跟舊路徑一致，並回傳本步事件', () => {
        const config: AcademySupportBondConfig = {
            enabled: true, levelThresholds: [0],
            chains: [{ cardId: 'SUP_T', steps: [{ eventId: 'ev1', level: 1, titleKey: 't', bodyKey: 'b', statGain: { str: 5 }, bondGain: 3 }] }],
        };
        const mentors: SupportBondMentor[] = [{ cardId: 'SUP_T', bondKey: 'g1' }];
        const rec = fresh();
        const action: AcademyActionPayload = { actionType: 'REST' };
        const out = applyAcademyStep(rec, { action, supportBondMentors: mentors }, config);
        assert.equals(1, out.bondSteps.length);
        assert.equals('ev1', out.bondSteps[0].eventId);
        assert.isTrue(same(oldPath(rec, action, mentors, config), out.record));
    });

    suite.test('上一步還沒確認：拒絕 E381', () => {
        const rec = { ...fresh(), acknowledged: false };
        assert.equals('ACADEMY_NOT_ACKNOWLEDGED', codeOf(() => applyAcademyStep(rec, { action: { actionType: 'REST' } })));
    });

    suite.test('不合法的動作或羈絆參數：拒絕 E382', () => {
        const rec = fresh();
        assert.equals('ACADEMY_ACTION_INVALID', codeOf(() => applyAcademyStep(rec, { action: { actionType: 'FLY' } as unknown as AcademyActionPayload })));
        assert.equals('ACADEMY_ACTION_INVALID', codeOf(() => applyAcademyStep(rec, { action: null as unknown as AcademyActionPayload })));
        assert.equals('ACADEMY_ACTION_INVALID', codeOf(() => applyAcademyStep(rec, { action: { actionType: 'REST' }, supportBondMentors: [{ cardId: 1 }] as unknown as SupportBondMentor[] })));
    });

    suite.test('紀錄上的其他欄位（入學時鐘、導覽、借卡）原樣保留', () => {
        const rec = { ...fresh(), frozenGameTime: { day: 3 }, onboardingDone: ['a'], borrowLedger: { x: 1 } } as unknown as AcademySaveRecord;
        const out = applyAcademyStep(rec, { action: { actionType: 'REST' } }) as unknown as { record: Record<string, unknown> };
        assert.isTrue(same({ day: 3 }, out.record.frozenGameTime));
        assert.isTrue(same(['a'], out.record.onboardingDone));
        assert.isTrue(same({ x: 1 }, out.record.borrowLedger));
    });

    return suite;
}

/**
 * academy.step — 本機權威端處理學府培育一步（SRV-14 第 6.3 節；PROG-2-12700）
 *
 * 鎖住：命令結果與純規則一致並整份落盤、沒有紀錄回 E380、上一步未確認回 E381、
 * 動作不合法回 E382、多帶欄位回 E103、落盤失敗回 E190 且紀錄還原、命令登記為 B 級 cmd。
 */
import { assert, TestSuite } from './TestRunner';
import { standaloneAcademyRig } from './AcademyApiRig';
import type { AcademyRecordPort, PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameClock } from '../assets/scripts/core/systems/GameClock';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import type { AcademySaveRecord } from '../assets/scripts/core/systems/nurture/AcademyAntiSLManager';
import { applyAcademyStep } from '../assets/scripts/core/systems/nurture/AcademyStepRule';
import { isApiFail, type ApiResult } from '../assets/scripts/shared/api/ApiProtocol';
import { API_COMMANDS } from '../assets/scripts/shared/api/ApiCommands';

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void { this.record = record; }
}

function fresh(): AcademySaveRecord {
    const committed = createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 0,
        initialStats: { str: 30, lea: 30, int: 30, pol: 30, cha: 30 },
    }, YINGCHUAN_GIMMICK);
    return { committed, before: null, action: null, acknowledged: true };
}

const codeOf = (res: ApiResult<unknown>): string => (isApiFail(res) ? res.errorCode : 'OK');
let seq = 0;
const key = (): { idemKey: string } => ({ idemKey: `step-${++seq}` });

export function createAcademyStepCommandSuite(): TestSuite {
    const suite = new TestSuite('academy.step (學府培育一步命令 PROG-2-12700)');

    suite.test('登記為 B 級 cmd', () => {
        assert.equals('cmd', API_COMMANDS['academy.step'].kind);
        assert.equals('B', API_COMMANDS['academy.step'].tier);
    });

    suite.test('結果與純規則一致，整份落盤一次', async () => {
        const port = new FakePort();
        const rig = standaloneAcademyRig(port);
        await rig.api.saveRecord(fresh());
        const prev = port.record!;
        const savesBefore = rig.saves.count;
        const action = { actionType: 'TRAIN' as const, targetStat: 'str' as const };
        const record = await rig.api.step({ action });
        const expected = applyAcademyStep(prev, { action }).record;
        assert.equals(JSON.stringify(expected.committed), JSON.stringify(record.committed));
        assert.equals(JSON.stringify(expected.committed), JSON.stringify(port.record!.committed));
        assert.equals(false, port.record!.acknowledged);
        assert.equals(savesBefore + 1, rig.saves.count);
    });

    suite.test('沒有紀錄回 E380；未確認回 E381；動作不合法回 E382；多帶欄位回 E103', async () => {
        const port = new FakePort();
        const rig = standaloneAcademyRig(port);
        const api = rig.bundle.api;
        assert.equals('E380', codeOf(await api.cmd('academy.step', { action: { actionType: 'REST' } }, key())));
        await rig.api.saveRecord({ ...fresh(), acknowledged: false });
        assert.equals('E381', codeOf(await api.cmd('academy.step', { action: { actionType: 'REST' } }, key())));
        await rig.api.saveRecord(fresh());
        assert.equals('E382', codeOf(await api.cmd('academy.step', { action: { actionType: 'FLY' } }, key())));
        assert.equals('E103', codeOf(await api.cmd('academy.step', { action: { actionType: 'REST' }, record: {} }, key())));
    });

    suite.test('落盤失敗：回 E190，紀錄維持走這一步之前', async () => {
        const port = new FakePort();
        const rig = standaloneAcademyRig(port);
        await rig.api.saveRecord(fresh());
        const before = JSON.stringify(port.record);
        rig.fail.on = true;
        assert.equals('E190', codeOf(await rig.bundle.api.cmd('academy.step', { action: { actionType: 'REST' } }, key())));
        assert.equals(before, JSON.stringify(port.record));
    });

    return suite;
}

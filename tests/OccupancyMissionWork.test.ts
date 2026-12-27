// 占用互斥：任務牆與打工同一武將先接的算（GameSession 判定＋顯示字）
import { TestSuite, assert } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { dispatchClickMessage, DISPATCH_JOB_CATALOG } from '../assets/scripts/core/systems/DispatchCatalog';
import { candidateOptions } from '../assets/scripts/ui/mission/MissionDetailPresenter';

const HOUR = 3600000;

function makeSession(): any {
    const s = new GameSession() as any;
    s._roster.replaceAll([{ id: 'a', name: '甲', gender: '男', age: 25, vitality: 100 }, { id: 'b', name: '乙', gender: '男', age: 25, vitality: 100 }]);
    return s;
}

function onMission(s: any, id: string, returnSeason: number): void {
    s._missionService = { busyGeneralIds: () => [id], returnSeasons: () => ({ [id]: returnSeason }), activeAssignments: () => ({}) };
}

export function createOccupancyMissionWorkSuite(): TestSuite {
    const suite = new TestSuite('OccupancyMissionWork (任務牆與打工互斥)');

    suite.test('打工中不能接任務，附何時有空；沒打工的不受影響', () => {
        const s = makeSession();
        const job = DISPATCH_JOB_CATALOG[0];
        assert.isTrue(!!s.startDispatchJob(job, 'a', Date.now())?.ok, '派去打工成功');
        const [a, b] = s.missionGeneralFacts();
        assert.isTrue(a.block.includes('working'), 'a 應被擋');
        assert.isTrue(/小時後回來/.test(a.blockNote ?? ''), 'a 應寫何時有空');
        assert.isFalse(b.block.includes('working'), 'b 不受影響');
        const opts = candidateOptions([{ generalId: 'a', name: '甲', block: ['working'], blockText: '', blockNote: a.blockNote } as any], () => '正在打工');
        assert.equals(`正在打工（${a.blockNote}）`, opts[0].blockedText);
    });

    suite.test('出任務中不能派去打工，寫正在出任務與何時有空', () => {
        const s = makeSession();
        onMission(s, 'a', s._clock.state.totalSeasonsElapsed + 2);
        assert.equals('b', s.dispatchIdleGenerals(Date.now()).map((g: { id: string }) => g.id).join());
        const out = s.dispatchJobById(DISPATCH_JOB_CATALOG[0].jobId, Date.now(), 'a');
        assert.equals('on-mission', out.reason);
        assert.equals('甲正在出任務，2 季後有空。', dispatchClickMessage(out));
        assert.equals(s._clock.state.totalSeasonsElapsed + 2, s.occupancyHost.service.query('a')[0].until);
    });

    suite.test('舊存檔兩邊同時進行：都保留，不取消', () => {
        const s = makeSession();
        s.startDispatchJob(DISPATCH_JOB_CATALOG[0], 'a', Date.now() - HOUR / 60);
        onMission(s, 'a', s._clock.state.totalSeasonsElapsed + 1);
        s.missionGeneralFacts();
        s.dispatchIdleGenerals(Date.now());
        assert.equals(1, s.dispatchState.active.length);
        assert.equals(1, s.hallBusyGeneralIds().length);
    });

    return suite;
}

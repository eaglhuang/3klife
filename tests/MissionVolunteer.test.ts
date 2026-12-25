/** 自告奮勇用數值判斷專長（D1）：門檻、每季名額、讀檔前後一致、加成 +0.10 上限 0.95 */
import { assert, TestSuite } from './TestRunner';
import { FakeMissionHost, mkGeneral, realBundle } from './mission/missionTestKit';
import { OfflineMissionService } from '../assets/scripts/core/mission/service/OfflineMissionService';
import { meetsVolunteerThreshold, planVolunteers, type VolunteerMission } from '../assets/scripts/core/mission/MissionVolunteer';

const stats = (v: number): { str: number; int: number; lea: number; pol: number; cha: number } => ({ str: v, int: v, lea: v, pol: v, cha: v });

export function createMissionVolunteerSuite(): TestSuite {
    const suite = new TestSuite('MissionVolunteer（自告奮勇）');
    const bundle = realBundle();
    const tuning = bundle.balance!.volunteer;
    const defs = Array.from(bundle.defs.values());
    const missions: VolunteerMission[] = defs.slice(0, 6).map((def, i) => ({ id: `m${i}`, def }));
    const strong = ['a', 'b', 'c', 'd'].map((id) => mkGeneral({ id, stats: stats(95) }));
    const plan = (ms: VolunteerMission[], eager: string[], generals = strong): Map<string, string> =>
        planVolunteers({ season: 3, saveSeed: 7, missions: ms, generals, eagerIds: new Set(eager), tuning });

    suite.test('資料檔：加成 0.10、上限 0.95、每人 1、全體 3', () => {
        assert.equals(0.1, bundle.balance!.fitness.volunteerBonus);
        assert.equals(0.95, bundle.balance!.fitness.finalMaxVolunteer);
        assert.equals(1, tuning.perGeneralPerSeason);
        assert.equals(3, tuning.perSeason);
    });
    suite.test('門檻看權重最高那一項', () => {
        const def = { ...defs[0], requirement: { ...defs[0].requirement, keyStats: { pol: 1, str: 0.5 } } };
        assert.isTrue(meetsVolunteerThreshold(def, mkGeneral({ stats: stats(74) }), tuning));
        assert.isFalse(meetsVolunteerThreshold(def, mkGeneral({ stats: stats(73) }), tuning));
    });
    suite.test('全體最多 3 件、每人 1 件；沒 EAGER、不可派、數值不足都不算', () => {
        const all = plan(missions, ['a', 'b', 'c', 'd']);
        assert.equals(3, all.size);
        assert.equals(3, new Set(all.values()).size);
        assert.equals(1, plan(missions, ['a']).size);
        assert.equals(0, plan(missions, []).size);
        assert.equals(0, plan(missions, ['a'], [mkGeneral({ id: 'a', stats: stats(95), block: ['injured'] })]).size);
        assert.equals(0, plan(missions, ['a'], [mkGeneral({ id: 'a', stats: stats(60) })]).size);
    });
    suite.test('派掉自薦者後名額不補回，其他任務的人選不變', () => {
        const before = plan(missions, ['a', 'b', 'c', 'd']);
        const [first, who] = Array.from(before)[0];
        const after = plan(missions.map((m) => (m.id === first ? { ...m, dispatchedTo: who } : m)), ['a', 'b', 'c', 'd']);
        assert.equals(JSON.stringify(Array.from(before).slice(1)), JSON.stringify(Array.from(after)));
    });
    suite.test('服務：舉手的人加成進候選；重建服務（讀檔）名單一樣；派出後不超過 3', async () => {
        const host = new FakeMissionHost();
        host.roster = ['a', 'b', 'c', 'd'].map((id) => mkGeneral({ id, name: id, stats: stats(95) }));
        host.volunteers = new Set(['a', 'b', 'c', 'd']);
        const service = new OfflineMissionService(bundle, host, null, 5);
        service.ensureBoards();
        const plan1 = service.getVolunteers();
        assert.isTrue(Object.keys(plan1).length > 0 && Object.keys(plan1).length <= 3);
        const [missionId, who] = Object.entries(plan1)[0];
        const cand = service.getCandidates(missionId);
        assert.isTrue(cand.ok && cand.value.filter((c) => c.volunteer).map((c) => c.generalId).join() === who);
        const reloaded = new OfflineMissionService(bundle, host, JSON.parse(JSON.stringify(service.getSnapshot())), 5);
        assert.equals(JSON.stringify(plan1), JSON.stringify(reloaded.getVolunteers()));
        const sent = await service.dispatch({ requestId: 'v2', missionId, generalIds: [who] });
        assert.isTrue(sent.ok, '前提：派得出去');
        const rest = service.getVolunteers();
        assert.equals(JSON.stringify(Object.entries(plan1).filter(([id]) => id !== missionId)), JSON.stringify(Object.entries(rest)));
    });
    suite.test('同一回合問很多次只排一次；下一回合重排', async () => {
        const host = new FakeMissionHost();
        host.roster = [mkGeneral({ id: 'a', name: 'a', stats: stats(95) })];
        let asked = 0;
        host.eagerGeneralIds = () => { asked += 1; return new Set(['a']); };
        const service = new OfflineMissionService(bundle, host, null, 5);
        service.ensureBoards();
        await Promise.resolve();
        asked = 0;
        for (let i = 0; i < 20; i++) service.getVolunteers();
        assert.equals(1, asked);
        await Promise.resolve();
        service.getVolunteers();
        assert.equals(2, asked);
    });
    return suite;
}

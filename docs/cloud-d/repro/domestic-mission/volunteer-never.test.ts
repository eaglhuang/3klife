import { readFileSync } from 'fs';
import { assert, TestSuite } from '../../../../tests/TestRunner';
import { bind, newSession, REPO, realBundle } from './kit';
import { createMissionInstance } from '../../../../assets/scripts/core/mission/MissionSpawn';
import { normalizeRosterRoles } from '../../../../assets/scripts/core/systems/RosterRoleLoad';

export function createVolunteerNeverSuite(): TestSuite {
    const suite = new TestSuite('自告奮勇：真實武將與真實任務要至少有一組會觸發');
    suite.test('全武將情緒都是 EAGER，逐一檢查所有任務', async () => {
        const raw = JSON.parse(readFileSync(REPO + '/assets/resources/data/generals.json', 'utf8'));
        const all = (Array.isArray(raw) ? raw : raw.generals) as { id: string; role?: unknown }[];
        const roster = normalizeRosterRoles(all).map((g, i) => ({ ...g, mood: 'EAGER', careerClass: i % 2 ? 'Warrior' : 'Scholar' }));
        const s = await newSession(roster as never);
        bind(s);
        const svc = s.missionService! as never as { getSnapshot(): any; loadSnapshot(x: unknown): void; getCandidates(id: string): any };
        const snap = JSON.parse(JSON.stringify(svc.getSnapshot()));
        snap.missions = [...realBundle().defs.values()].map((def, i) => createMissionInstance({ def, id: 'Z' + i, saveSeed: 1, season: 0, spawnKey: 't' } as never));
        svc.loadSnapshot(snap);
        let n = 0, pairs = 0;
        for (const m of snap.missions) for (const c of svc.getCandidates(m.id).value) { pairs += 1; if (c.volunteer) n += 1; }
        console.log('  任務', snap.missions.length, '組合', pairs, '自告奮勇', n);
        assert.isTrue(n > 0, pairs + ' 組武將×任務中，沒有任何一組會自告奮勇');
    });
    return suite;
}

/** 連鎖任務後續：同名舊任務本季就離場時不可把後續吃掉（雲端抓蟲 D2） */
import { assert, TestSuite } from './TestRunner';
import { applyChainSpawn } from '../assets/scripts/core/mission/MissionBoardRules';
import { createMissionInstance } from '../assets/scripts/core/mission/MissionSpawn';
import { realBundle } from './mission/missionTestKit';

const SEASON = 8;

export function createMissionChainSameNameSuite(): TestSuite {
    const suite = new TestSuite('MissionChainSameName（連鎖後續與同名舊任務）');
    const defs = realBundle().defs;
    const def = defs.get('DOM_NORMAL_02')!;
    const spawnWith = (patch: Record<string, unknown>): number => {
        const old = { ...createMissionInstance({ def, id: 'M00900', saveSeed: 1, season: SEASON, spawnKey: 't' }), ...patch };
        const snap = { season: SEASON, missions: [old], pending: [], history: [], flags: {}, rng: { seed: 1, serial: 900 } } as unknown as Parameters<typeof applyChainSpawn>[0];
        return applyChainSpawn(snap, { defId: def.id, chainFrom: 'M00001' }, defs, SEASON).spawned.length;
    };
    suite.test('同名任務本季結算：後續照樣產生', () => {
        assert.equals(1, spawnWith({ status: 'ACTIVE', dispatch: { returnSeason: SEASON } }));
    });
    suite.test('同名任務本季過期：後續照樣產生', () => {
        assert.equals(1, spawnWith({ status: 'OPEN', expireSeason: SEASON - 1 }));
    });
    suite.test('同名任務還在牆上或還沒回來：維持不重複產生', () => {
        assert.equals(0, spawnWith({ status: 'OPEN', expireSeason: SEASON }));
        assert.equals(0, spawnWith({ status: 'ACTIVE', dispatch: { returnSeason: SEASON + 1 } }));
    });
    return suite;
}

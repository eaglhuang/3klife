import { assert, TestSuite } from '../../../../tests/TestRunner';
import { bind, general, newSession, realBundle } from './kit';
import { createMissionInstance } from '../../../../assets/scripts/core/mission/MissionSpawn';

/** 牆上只有「上元燈會」在執行；blocker 決定同名的 DOM_NORMAL_02 是否在牆上且本次換季就會離開 */
async function run(seed: number, blocker: 'none' | 'expiring' | 'settling'): Promise<{ chain: boolean; want: boolean; gone: boolean }> {
    const s = await newSession([general('a'), general('b')], 7);
    bind(s);
    const svc = s.missionService!;
    const snap = JSON.parse(JSON.stringify((svc as unknown as { getSnapshot(): unknown }).getSnapshot()));
    const defs = realBundle().defs;
    const season = s.gameTime.totalSeasonsElapsed;
    const mk = (defId: string, id: string) => createMissionInstance({ def: defs.get(defId)!, id, saveSeed: seed, season, spawnKey: 't' } as never);
    snap.rng.seed = seed;
    const src = mk('ROM_LANTERN_FESTIVAL', 'M00901'); src.intel = 90;
    const blk = mk('DOM_NORMAL_02', 'M00902');
    if (blocker === 'expiring') blk.expireSeason = season;
    snap.missions = blocker === 'none' ? [src] : [src, blk];
    (svc as unknown as { loadSnapshot(x: unknown): void }).loadSnapshot(snap);
    const d = await svc.dispatch({ requestId: 'x1', missionId: src.id, generalIds: ['a'] });
    if (!d.ok) throw new Error('dispatch ' + JSON.stringify(d));
    if (blocker === 'settling') { const e = await svc.dispatch({ requestId: 'x2', missionId: blk.id, generalIds: ['b'] }); if (!e.ok) throw new Error('dispatch2 ' + JSON.stringify(e)); }
    await s.advanceSeason();
    const after = (svc as unknown as { getSnapshot(): { missions: { id: string; defId: string; chainFrom?: string }[] } }).getSnapshot().missions;
    return { chain: after.some((m) => m.chainFrom === src.id), want: true, gone: !after.some((m) => m.id === blk.id) };
}

export function createChainLostSuite(): TestSuite {
    const suite = new TestSuite('連鎖任務：同名舊任務本季就離開時，不該把後續吃掉');
    for (const mode of ['expiring', 'settling'] as const) {
        suite.test('同名任務' + (mode === 'expiring' ? '本次換季過期' : '本次換季結算') + '，後續仍要產生', async () => {
            for (let seed = 1; seed <= 80; seed += 1) {
                if (!(await run(seed, 'none')).chain) continue;
                const r = await run(seed, mode);
                console.log('  seed', seed, '對照組有後續；', mode, JSON.stringify(r));
                assert.isTrue(r.gone, '前提：同名舊任務已離開任務牆');
                assert.isTrue(r.chain, '同名舊任務已不在牆上，連鎖後續卻也沒產生');
                return;
            }
            throw new Error('找不到會產生後續的種子');
        });
    }
    return suite;
}

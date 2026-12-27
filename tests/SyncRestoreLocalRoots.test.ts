/** 讀回伺服器存檔時，送不上去的欄位（v64 不認得）若伺服器版本沒有，保留本機值；伺服器有值則以伺服器為準 */
import { TestSuite, assert } from './TestRunner';
import { CloudSaveSync, CloudSaveSyncPort, CloudSaveSyncSessionPort } from '../assets/scripts/core/managers/CloudSaveSync';
import type { PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';

function fakeSync(): CloudSaveSyncPort {
    return { isServerConfigured: () => true, syncDelta: async () => ({ status: 'synced' }) } as unknown as CloudSaveSyncPort;
}

function fakeSession(): CloudSaveSyncSessionPort & { applied: Record<string, unknown>[] } {
    const applied: Record<string, unknown>[] = [];
    return { applied, applySnapshot: async (s: PlayerSaveSnapshot) => { applied.push(s as unknown as Record<string, unknown>); } } as never;
}

/** 本機存檔（有未送上的欄位）→ 伺服器回傳的存檔（沒有那些欄位）→ 套用後的結果 */
async function resolveWith(local: Record<string, unknown>, server: Record<string, unknown>): Promise<Record<string, unknown>> {
    const session = fakeSession();
    const cloud = new CloudSaveSync(fakeSync(), session, () => undefined);
    cloud.onLoaded(local as unknown as PlayerSaveSnapshot);
    await cloud.onConflictResolved({ status: 'server-wins', snapshot: server } as never);
    assert.equals(1, session.applied.length, '應套用一次');
    return session.applied[0];
}

const base = { savedAt: 't', discoveryLevel: 2, npcPlayerId: 'npc-1' };

export function createSyncRestoreLocalRootsSuite(): TestSuite {
    const suite = new TestSuite('SyncRestoreLocalRoots');

    suite.test('worldCityOwners：伺服器沒有 → 保留本機城主字串，不退回開局表', async () => {
        const out = await resolveWith({ ...base, worldCityOwners: 'W1:abc' }, { ...base });
        assert.equals('W1:abc', out.worldCityOwners as string);
    });

    suite.test('worldCities：伺服器沒有 → 保留本機城（不重發已打下的城）', async () => {
        const cities = { xiangyang: { ownerId: 'player' } };
        const out = await resolveWith({ ...base, worldCities: cities }, { ...base });
        assert.equals(JSON.stringify(cities), JSON.stringify(out.worldCities));
    });

    suite.test('lastBattleClaimId：伺服器沒有 → 保留本機值（不重複領獎）', async () => {
        const out = await resolveWith({ ...base, lastBattleClaimId: 'claim-9' }, { ...base });
        assert.equals('claim-9', out.lastBattleClaimId as string);
    });

    suite.test('pendingAcademyYearSeasons：伺服器沒有 → 保留本機待結算季', async () => {
        const out = await resolveWith({ ...base, pendingAcademyYearSeasons: [3, 4] }, { ...base });
        assert.equals('3,4', (out.pendingAcademyYearSeasons as number[]).join());
    });

    suite.test('firstYearRework：同一局（npcPlayerId 相同）→ 保留本機標記', async () => {
        const out = await resolveWith({ ...base, firstYearRework: { v: 1 } }, { ...base });
        assert.equals(1, (out.firstYearRework as { v: number }).v);
    });

    suite.test('firstYearRework：伺服器是別局（npcPlayerId 不同）→ 不補，不把新版標記貼到舊流程', async () => {
        const out = await resolveWith({ ...base, firstYearRework: { v: 1 } }, { ...base, npcPlayerId: 'npc-2' });
        assert.equals(undefined, out.firstYearRework);
    });

    suite.test('伺服器有該欄位 → 以伺服器為準，不被本機蓋掉', async () => {
        const out = await resolveWith({ ...base, lastBattleClaimId: 'local' }, { ...base, lastBattleClaimId: 'server' });
        assert.equals('server', out.lastBattleClaimId as string);
    });

    return suite;
}

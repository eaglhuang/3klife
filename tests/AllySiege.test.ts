import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { endWarsWithAllies } from '../assets/scripts/core/world/WorldLordSeason';
import type { WorldWar } from '../assets/scripts/shared/lords/WorldTruth';
import { assert, TestSuite } from './TestRunner';

const war = (attackerId: string, defenderId: string): WorldWar => ({ warId: `${attackerId}-${defenderId}`, attackerId, defenderId, cityId: 'c', startSeason: 1, attackerTroops: 100, officerIds: ['o'], allies: [], rounds: [] });

export function createAllySiegeSuite(): TestSuite {
    const suite = new TestSuite('AllySiege');

    suite.test('結盟的諸侯撤圍；諸侯之間的仗和沒結盟的照打', () => {
        const nations = createRivalWorld().nations.map((n) => ({ ...n, allied: n.id === 'wei' }));
        const saved = { worldWars: [war('wei', 'player'), war('wei', 'shu'), war('wu', 'player')], worldOfficers: { o: { status: 'marching' as const } } };
        const out = endWarsWithAllies(saved, nations, 5);
        assert.equals('peace,,', (out.worldWars ?? []).map((w) => w.outcome ?? '').join());
        assert.isTrue(endWarsWithAllies(out, nations, 6) === out);
    });

    suite.test('幾國聯手圍城：結盟的是助攻那國時，只有它撤兵，其他國照打', () => {
        const nations = createRivalWorld().nations.map((n) => ({ ...n, allied: n.id === 'wei' }));
        const joint: WorldWar = { ...war('wu', 'player'), allies: [{ lordId: 'wei', side: 'attacker', troops: 30 }, { lordId: 'shu', side: 'attacker', troops: 20 }] };
        const out = endWarsWithAllies({ worldWars: [joint] }, nations, 5);
        const left = out.worldWars![0];
        assert.isTrue(left.outcome === undefined);
        assert.equals(100, left.attackerTroops);
        assert.equals('shu', left.allies.map((x) => x.lordId).join());
        assert.isTrue(endWarsWithAllies(out, nations, 6) === out);
    });

    suite.test('外交結盟寫回時就撤圍，守城提示不再指向盟友', async () => {
        setWorldTableOnForTest(true);
        try {
            const session = new GameSession();
            session.setAutoSave(false);
            await session.setRivals(createRivalWorld());
            const inner = session as unknown as { _worldSave: { worldWars?: WorldWar[] } };
            inner._worldSave = { ...inner._worldSave, worldWars: [war('wei', 'player')] };
            await session.setRivals({ nations: session.rivals.nations.map((n) => ({ ...n, allied: n.id === 'wei', atWar: false })) });
            assert.equals('peace', inner._worldSave.worldWars![0].outcome);
            assert.isTrue(session.pendingLordDefense() === null);
        } finally { setWorldTableOnForTest(null); }
    });

    return suite;
}

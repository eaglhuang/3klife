/** 諸侯被打到滅亡的當下，牠正在打玩家的仗就收掉，不等換季 */
import { assert, TestSuite } from './TestRunner';
import { besiegedSession, onWorldTable } from './SiegeNotice.test';

interface Inner { _worldSave: { worldCities: Record<string, { ownerId: string; garrison: number }>; worldWars: Record<string, unknown>[] } }

export function createFallenSiegeSuite(): TestSuite {
    const suite = new TestSuite('FallenSiege（滅亡勢力的圍城當場解除）');

    suite.test('打下圍城諸侯的最後一座城：守城戰、圍城提示、他派的援軍都撤掉', () => onWorldTable(async () => {
        const { session, city } = await besiegedSession();
        const inner = session as unknown as Inner;
        const base = inner._worldSave.worldWars[0];
        const cities = Object.fromEntries(Object.entries(inner._worldSave.worldCities).map(([id, c]) => [id, c.ownerId === 'wei' ? { ...c, ownerId: 'player' } : c]));
        inner._worldSave = {
            ...inner._worldSave,
            worldCities: cities,
            worldWars: [
                base,
                { ...base, warId: 'w2', attackerId: 'shu', allies: [{ lordId: 'wei', side: 'attacker', troops: 500 }] },
                { ...base, warId: 'mine', attackerId: 'player', defenderId: 'wei', outcome: 'captured', endSeason: base.startSeason },
            ],
        };
        await session.setRivals(session.rivals);
        assert.isTrue(!!session.rivals.nations.find((n) => n.id === 'wei')?.fallen);
        assert.equals('lordFell', session.peekLordWorldWars().find((w) => w.warId === 'w')?.outcome);
        assert.equals(`${city}:shu`, session.peekPlayerBesiegers().map((s) => `${s.cityId}:${s.nationId}`).join());
        assert.equals('w2', session.pendingLordDefense()?.warId);
    }));

    return suite;
}

/** 圍城提示：遊戲狀態這一層（誰在圍、答應使者後當場撤掉） */
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { homeCityId, setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { assert, TestSuite } from './TestRunner';

export async function besiegedSession(): Promise<{ session: GameSession; city: string }> {
    const session = new GameSession(1);
    session.setAutoSave(false);
    await session.setRivals(createRivalWorld());
    session.setRandomSource(() => 0.5);
    await session.advanceSeason();
    const inner = session as unknown as { _worldSave: { worldCities: Record<string, { ownerId: string }>; worldWars?: unknown[] }; _playerCityList(): string[] };
    const city = inner._playerCityList().find((id) => id !== homeCityId(session.playerHallMapSeat))!;
    inner._worldSave = { ...inner._worldSave, worldWars: [{ warId: 'w', attackerId: 'wei', defenderId: 'player', cityId: city, startSeason: session.gameTime.totalSeasonsElapsed, attackerTroops: 3000, officerIds: [], allies: [], rounds: [] }] };
    return { session, city };
}

export async function onWorldTable(run: () => Promise<void>): Promise<void> {
    setPreviewUrlSwitches(true);
    setWorldTableOnForTest(true);
    try { await run(); } finally { setPreviewUrlSwitches(false); setWorldTableOnForTest(null); }
}

export function createSiegeNoticeSuite(): TestSuite {
    const suite = new TestSuite('SiegeNotice（圍城提示）');

    suite.test('正在圍的列得出；答應使者結盟當場撤掉，不等換季', () => onWorldTable(async () => {
        const { session, city } = await besiegedSession();
        assert.equals(`${city}:wei`, session.peekPlayerBesiegers().map((s) => `${s.cityId}:${s.nationId}`).join());
        const rivals = session.rivals;
        (session as unknown as { _rivals: unknown })._rivals = { nations: rivals.nations.map((n) => (n.id === 'wei' ? { ...n, relation: 50, proposal: { kind: 'ALLIANCE' } } : n)) };
        assert.isTrue((await session.respondRivalProposal('wei', true, () => {})).ok);
        assert.equals(0, session.peekPlayerBesiegers().length);
        assert.equals('peace', session.peekLordWorldWars().find((w) => w.warId === 'w')?.outcome);
    }));

    return suite;
}

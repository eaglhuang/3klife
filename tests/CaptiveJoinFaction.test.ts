import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/shared/CommonEnums';
import { assert, TestSuite } from './TestRunner';

export function createCaptiveJoinFactionSuite(): TestSuite {
    const suite = new TestSuite('CaptiveJoinFaction');

    suite.test('當場招降入隊的俘虜改屬我方（和大牢招降一致）', async () => {
        const session = new GameSession(3);
        session.setAutoSave(false);
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setRandomSource(() => 0);
        const captured = await session.capturePrisoner({ id: 'foe', name: '敵將', faction: 'wei', age: 30, str: 60, int: 60, lea: 60, pol: 60, cha: 60, luk: 60 } as unknown as GeneralConfig);
        assert.isTrue(!!captured);
        await session.resolvePrisoner('foe', 'persuade', { gold: 1_000_000 });
        assert.equals(Faction.Player, session.roster.find((g) => g.id === 'foe')?.faction);
    });

    return suite;
}

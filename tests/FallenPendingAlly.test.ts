/** 邀到待命盟軍後那一家滅亡了：不能再帶上場，也不能佔住邀請名額 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';

export function createFallenPendingAllySuite(): TestSuite {
    const suite = new TestSuite('FallenPendingAlly（滅亡勢力的待命盟軍作廢）');

    suite.test('開戰取不到，再邀請不回「已經有了」', async () => {
        const session = new GameSession(1);
        session.setAutoSave(false);
        await session.setRivals(createRivalWorld());
        const inner = session as unknown as { _pendingAlly: unknown; _rivals: { nations: { id: string; fallen?: boolean }[] } };
        const pending = { nationId: 'wu', generalId: 'g', generalName: '甲', troop: 'cavalry', nationTroops: 3000 };
        const fell = (): void => { inner._rivals = { nations: inner._rivals.nations.map((n) => (n.id === 'wu' ? { ...n, fallen: true } : n)) }; };
        inner._pendingAlly = pending;
        fell();
        assert.equals(null, session.takePendingAlly());
        inner._pendingAlly = pending;
        assert.equals('none', session.inviteAllyAid().status);
    });

    return suite;
}

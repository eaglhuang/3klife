import { assert, TestSuite } from './TestRunner';
import { createRivalWorld, type NationState, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { pendingRivalProposal, respondToRivalProposal } from '../assets/scripts/core/systems/RivalProposals';

/** wu 派了使者之後被打到滅亡；proposal 還留在勢力表上（舊存檔也可能如此） */
const world = (): RivalWorld => ({
    nations: createRivalWorld().nations.map((n): NationState => (n.id === 'wu' ? { ...n, fallen: true, troops: 0, territories: 0, proposal: { kind: 'ALLIANCE' } } : n)),
});

export function createFallenEnvoySuite(): TestSuite {
    const suite = new TestSuite('FallenEnvoy（滅亡勢力的使者作廢）');

    suite.test('滅亡勢力沒有等回覆的使者，也答應不了', () => {
        assert.equals(null, pendingRivalProposal(world()));
        const accept = respondToRivalProposal(world(), 'wu', true, 1000, 4);
        assert.isFalse(accept.ok);
        assert.isFalse(accept.world.nations.some((n) => n.allied));
    });

    return suite;
}

import { assert, TestSuite } from './TestRunner';
import { createRivalWorld, type NationState, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { respondToRivalProposal } from '../assets/scripts/core/systems/RivalProposals';
import { envoyScene } from '../assets/scripts/ui/coreux/DiplomacyLayout';
import { envoyView } from '../assets/scripts/ui/coreux/DiplomacyModel';
import { rivalText } from '../assets/scripts/ui/coreux/RivalText';

const t = rivalText();

/** 前 count 家（不含 wu）已結盟，wu 上門求盟 */
function world(count: number): RivalWorld {
    const allied = createRivalWorld().nations.filter((n) => n.id !== 'wu').slice(0, count).map((n) => n.id);
    return {
        nations: createRivalWorld().nations.map((n): NationState => {
            if (n.id === 'wu') return { ...n, proposal: { kind: 'ALLIANCE' } };
            return allied.includes(n.id) ? { ...n, allied: true } : n;
        }),
    };
}

const yes = (w: RivalWorld) => envoyScene(1920, 1080, envoyView(w, 1850)!, { id: 'sun-quan', name: '孫權' }, { gold: 0, food: 1850 }, t)
    .items.find((d) => d.k === 'button' && d.name === 'BtnEnvoyYes') as { disabled?: boolean; sub?: string };

export function createEnvoyAllyCapSuite(): TestSuite {
    const suite = new TestSuite('EnvoyAllyCap（使者求盟也守盟友上限）');

    suite.test('盟友滿 3 家：答應使者不成立，仍可婉拒', () => {
        const full = world(3);
        const accept = respondToRivalProposal(full, 'wu', true, 0, 4);
        assert.isFalse(accept.ok);
        assert.equals(3, accept.world.nations.filter((n) => n.allied).length);
        assert.isTrue(respondToRivalProposal(full, 'wu', false, 0, 4).ok);
    });

    suite.test('盟友滿 3 家：畫面上「結盟」變暗並寫原因；2 家時照常', () => {
        const full = yes(world(3));
        assert.isTrue(!!full.disabled);
        assert.equals('盟友已經 3 位了', full.sub);
        assert.isFalse(!!yes(world(2)).disabled);
        assert.isTrue(respondToRivalProposal(world(2), 'wu', true, 0, 4).ok);
    });

    return suite;
}

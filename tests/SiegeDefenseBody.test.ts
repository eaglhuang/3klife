import { siegeDefenseBody, type SiegeTr } from '../assets/scripts/core/systems/SiegeText';
import { assert, TestSuite } from './TestRunner';

const tr: SiegeTr = (key, _zh, ...args) => [key, ...args].join('|');

export function createSiegeDefenseBodySuite(): TestSuite {
    const suite = new TestSuite('SiegeDefenseBody');
    suite.test('會丟城寫剩餘季數；主城／最後一城寫不會丟', () => {
        const war = { cityId: 'jiangling', nationId: 'wei' };
        assert.isTrue(siegeDefenseBody(war, [{ ...war, seasonsLeft: 2 }], tr).startsWith('battle.lordwar.body_siege|'));
        assert.isTrue(siegeDefenseBody(war, [{ ...war, seasonsLeft: 2 }], tr).endsWith('|2'));
        assert.isTrue(siegeDefenseBody(war, [{ ...war, seasonsLeft: 2 }], (_k, zh) => zh).includes('{0}須在 {1} 季內應戰'));
        assert.isTrue(siegeDefenseBody(war, [], tr).startsWith('battle.lordwar.body_siege_safe|'));
    });
    return suite;
}

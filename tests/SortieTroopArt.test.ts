import { sortieTroopArtPath, SORTIE_TROOP_SUBSTITUTES } from '../assets/scripts/ui/core/SortieTroopArt';
import { TestSuite, assert } from './TestRunner';

export function createSortieTroopArtSuite(): TestSuite {
    const suite = new TestSuite('SortieTroopArt');

    suite.test('every listed troop without its own art gets a same-type picture', () => {
        const names = Object.keys(SORTIE_TROOP_SUBSTITUTES);
        assert.equals(names.length, 12);
        for (const name of names) assert.isTrue(/card-art\/talisman\/\d\d$/.test(sortieTroopArtPath(name, new Map())), name);
    });

    suite.test('own art wins; an unknown troop stays text only', () => {
        assert.equals(sortieTroopArtPath('藤甲兵', new Map([['藤甲兵', 'own/08']])), 'own/08');
        assert.equals(sortieTroopArtPath('不存在', new Map()), '');
    });

    return suite;
}

import { TestSuite, assert } from './TestRunner';
import { buildFindRoster, factionKeyOf } from '../assets/scripts/ui/life/FindPersonFacts';

export function createFindPersonFactsSuite(): TestSuite {
    const suite = new TestSuite('FindPersonFacts');
    const seed = { id: 'zhang_fei', name: '張飛', faction: 'neutral', sceneId: 'mkt_tavern', activityId: 'S04', nextSceneId: 'home_nursery' };

    suite.test('交情、結緣、官職照存檔帶入，名字不再是空的', () => {
        const [e] = buildFindRoster([seed], { intel: () => 0, friendship: () => 42, hasBond: () => true, office: () => '農耕', isVassal: () => true, inquired: () => false, inquire: () => undefined });
        assert.equals(e.nameKey, '張飛');
        assert.equals(e.isOwnVassal, true);
        assert.equals(e.friendship, 42);
        assert.equals(e.hasBond, true);
        assert.equals(e.officeKey, '農耕');
        assert.equals(e.nextSceneId, 'home_nursery');
    });

    suite.test('沒帶存檔事實時不編造熟人', () => {
        const [e] = buildFindRoster([seed]);
        assert.equals(e.friendship, 0);
        assert.equals(e.hasBond, false);
        assert.equals(factionKeyOf('neutral'), 'life.faction.qun');
    });
    return suite;
}

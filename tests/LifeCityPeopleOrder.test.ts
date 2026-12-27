import { TestSuite, assert } from './TestRunner';
import { orderCityPeople } from '../assets/scripts/ui/life/LifeStreetSocialModel';

export function createLifeCityPeopleOrderSuite(): TestSuite {
    const suite = new TestSuite('LifeCityPeopleOrder');
    const actors = [{ id: 'zhao_yun', index: 0 }, { id: 'liu_bei', index: 1 }, { id: 'guan_yu', index: 2 }, { id: 'zhang_fei', index: 3 }];
    const real = (id: string): string => id.replace(/_/g, '-');
    const run = (marked: string[], asking: string[]): string => orderCityPeople(actors, marked, asking, real)
        .map((p) => (p.mark ? `${p.actor.id}!` : p.actor.id)).join(',');

    suite.test('有事找你的人與有故事的人並排最前，同組照原順序', () => {
        assert.equals('liu_bei!,zhang_fei!,zhao_yun,guan_yu', run(['zhang_fei'], ['liu-bei']));
    });

    suite.test('同一人兩種理由只列一次，不在城的請求者忽略', () => {
        assert.equals('guan_yu!,zhao_yun,liu_bei,zhang_fei', run(['guan_yu'], ['guan-yu', 'guan-yu', 'cao-cao']));
    });

    suite.test('沒有任何標記時維持原順序', () => {
        assert.equals('zhao_yun,liu_bei,guan_yu,zhang_fei', run([], []));
    });
    return suite;
}

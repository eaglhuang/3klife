/** TallyMatchup.test.ts — 虎符優劣勢只看兵種相剋、天氣、地形，且結論與原因同方向 */
import { assert, TestSuite } from './TestRunner';
import { judgeTallies, mainTerrainOf, type TallyMatchField } from '../assets/scripts/core/systems/TallyMatchup';
import { TerrainType, Weather } from '../assets/scripts/shared/CommonEnums';

export function createTallyMatchupSuite(): TestSuite {
    const suite = new TestSuite('TallyMatchup (虎符優劣勢)');
    const cards = ['cavalry', 'infantry', 'pikeman', 'shield', 'archer'].map((unitType) => ({ cardId: unitType, unitType }));
    const field = (over: Partial<TallyMatchField>): TallyMatchField => ({ enemyTroops: [], weather: Weather.Clear, terrain: null, ...over });
    const of = (list: ReturnType<typeof judgeTallies>, id: string) => list.find((c) => c.cardId === id)!;

    suite.test('敵方全是騎兵：槍兵推薦並排第一，盾兵劣勢，原因寫出兵種', () => {
        const out = judgeTallies(cards, field({ enemyTroops: ['cavalry', 'cavalry'] }), 4);
        assert.equals('pikeman', out[0].cardId);
        assert.equals('recommend', out[0].verdict);
        assert.equals('sortie.match.intercept', out[0].reasons[0].key);
        assert.equals('bad', of(out, 'shield').verdict);
        assert.equals('sortie.match.countered', of(out, 'shield').reasons[0].key);
        assert.equals('even', of(out, 'infantry').verdict);
    });

    suite.test('起霧時弓兵劣勢，其他兵不受影響；推薦張數有上限', () => {
        const out = judgeTallies(cards, field({ weather: Weather.Fog }), 4);
        assert.equals('bad', of(out, 'archer').verdict);
        assert.equals('even', of(out, 'cavalry').verdict);
        const one = judgeTallies(cards, field({ enemyTroops: ['cavalry', 'shield'] }), 1);
        assert.equals(1, one.filter((c) => c.verdict === 'recommend').length);
        assert.isTrue(one.some((c) => c.verdict === 'good'));
    });

    suite.test('地形：特殊地形佔四分之一以上才算，平地為主就不看', () => {
        const P = TerrainType.Plain; const M = TerrainType.Mountain;
        assert.equals(null, mainTerrainOf([[P, P, P, P, P, M]]));
        assert.equals(M, mainTerrainOf([[P, P, M, P]]));
        const out = judgeTallies([{ cardId: 'a', unitType: 'infantry', affinity: { terrainGrades: { mountain: 'S' } } }, { cardId: 'b', unitType: 'infantry' }], field({ terrain: M }), 4);
        assert.equals('recommend', of(out, 'a').verdict);
        assert.equals('even', of(out, 'b').verdict);
    });
    return suite;
}

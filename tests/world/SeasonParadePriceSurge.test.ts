import { TestSuite, assert } from '../TestRunner';
import { PARADE_TEXTS, buildParade, type ParadeInput } from '../../assets/scripts/core/world/SeasonParade';
import type { GradedEvent } from '../../assets/scripts/core/world/SeasonShowTypes';

function surge(goodsId: string | undefined, cityId: string | undefined): GradedEvent {
    return {
        event: { id: 'ps1', kind: 'price_surge', cityId, actorIds: ['ruler_a'], goodsId } as GradedEvent['event'],
        grade: 'B',
        ruleId: 'test',
    } as GradedEvent;
}

function build(g: GradedEvent, goodsName?: (id: string) => string): string {
    const input: ParadeInput = {
        events: [g],
        pos: () => ({ x: 0, y: 0 }),
        cityOwner: new Map(),
        cityName: () => '許昌',
        lordName: () => '曹操',
        text: (key: string) => PARADE_TEXTS[key] ?? key,
        goodsName,
    };
    const parade = buildParade(input, {});
    return parade.items[0]?.text ?? '';
}

export function createSeasonParadePriceSurgeSuite(): TestSuite {
    const suite = new TestSuite('SeasonParadePriceSurge');

    suite.test('物價大漲有貨名：「{city}的{goods}漲價了」', () => {
        assert.equals('許昌的精鐵軍械漲價了', build(surge('good_smithing', 'xuchang'), () => '精鐵軍械'));
    });

    suite.test('查不到貨名：「{city}物價上漲」，不落到「有事發生」', () => {
        assert.equals('許昌物價上漲', build(surge('nope', 'xuchang'), () => ''));
        assert.equals('許昌物價上漲', build(surge(undefined, 'xuchang')));
        assert.isFalse(build(surge(undefined, 'xuchang')).includes('有事發生'));
    });

    return suite;
}

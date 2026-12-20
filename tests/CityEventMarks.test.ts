/**
 * CityEventMarks.test.ts — 季度事件標到哪幾座城（PROG-2-12487）
 */
import { assert, TestSuite } from './TestRunner';
import { cityEventIdsOf } from '../assets/scripts/core/world/CityEventMarks';
import type { HallMapEvent } from '../assets/scripts/core/systems/HallMapFocusPlanner';

const capitals: Record<string, string> = { sili: 'luoyang', yuzhou: 'xuchang', jingzhou: 'xiangyang' };
const capitalOf = (p: string): string | null => capitals[p] ?? null;

function ev(over: Partial<HallMapEvent>): HallMapEvent {
    return { provinceId: 'sili', label: 'x', glyph: 'x', ...over };
}

export function createCityEventMarksSuite(): TestSuite {
    const suite = new TestSuite('CityEventMarks');

    suite.test('事件有指定城就標指定的城，不標州首府', () => {
        const ids = cityEventIdsOf([ev({ fromProvinceId: 'sili', fromCityId: 'hulao', toProvinceId: 'yuzhou', toCityId: 'chenliu' })], capitalOf);
        assert.equals(ids.join(','), 'hulao,chenliu');
    });

    suite.test('沒指定城就退回州首府', () => {
        const ids = cityEventIdsOf([ev({ fromProvinceId: 'sili', toProvinceId: 'yuzhou' })], capitalOf);
        assert.equals(ids.join(','), 'luoyang,xuchang');
    });

    suite.test('查不到州首府就略過；同一城只標一次', () => {
        const ids = cityEventIdsOf(
            [ev({ fromProvinceId: 'sili', toProvinceId: 'nowhere' }), ev({ fromProvinceId: 'sili', toProvinceId: 'sili' })],
            capitalOf,
        );
        assert.equals(ids.join(','), 'luoyang');
    });

    return suite;
}

// @spec-source → 隊長派工：街坊上大街（大街名單、上限、指名優先、未成年）
import { TestSuite, assert } from './TestRunner';
import { hasMinorResident, pickStreetResidents, residentOccupation } from '../assets/scripts/ui/life/StreetResidents';
import { passerbyQHeadPath } from '../assets/scripts/ui/civilian/PasserbyQHead';

export function createStreetResidentsSuite(): TestSuite {
    const suite = new TestSuite('StreetResidents（大街上的街坊）');

    suite.test('不超過上限、只有大街、陳伯與阿米優先、阿米秋天後', () => {
        const ids = (season: number): string[] => pickStreetResidents(1, season, 6).map((r) => r.id);
        assert.equals(6, ids(2).length);
        assert.equals('npc_01,npc_02', ids(2).slice(0, 2).join());
        assert.isTrue(ids(1).indexOf('npc_02') < 0);
        assert.isTrue(pickStreetResidents(3, 9, 8).every((r) => r.scene === 'mkt_street'));
    });

    suite.test('每位都有大頭；有阿米就算有未成年', () => {
        for (let slot = 1; slot <= 7; slot++) {
            for (const r of pickStreetResidents(slot, 9, 40)) assert.isTrue(!!passerbyQHeadPath(residentOccupation(r.id)), r.id);
        }
        assert.isTrue(hasMinorResident(pickStreetResidents(1, 2, 6)));
        assert.isFalse(hasMinorResident(pickStreetResidents(6, 9, 6)));
    });

    return suite;
}

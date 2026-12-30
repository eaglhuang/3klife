/** 出身天賦 perks 接線：因子過關率、傳承爆發機率外加百分點，舊呼叫不帶值＝完全不變 */
import { assert, TestSuite } from './TestRunner';
import { triggerChance, type BurstContributor } from '../assets/scripts/core/systems/LineageBurst';
import { inheritAcademyFactors } from '../assets/scripts/core/systems/nurture/AcademyFactorInheritance';

export function createAcademyOriginPerksWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyOriginPerksWire');
    const c = { sourceId: 'p', role: 'teacher', attr: 'str', compatTotal: 0 } as unknown as BurstContributor;

    suite.test('爆發機率：外加百分點只往上加，沒帶值不變', () => {
        const base = triggerChance(c, 'steady' as never);
        assert.equals(base, triggerChance(c, 'steady' as never, undefined, 0));
        assert.isTrue(triggerChance(c, 'steady' as never, undefined, 5) >= base);
    });

    suite.test('因子過關：加成 100 百分點時全部過關，沒帶加成與舊行為一致', () => {
        const sources = [{ sourceId: 'dad', factors: ['str', 'lea', 'int', 'pol', 'cha'].map((key) => ({ color: 'blue' as const, key, stars: 3 as const })) }];
        const plain = inheritAcademyFactors({ rootSeedHex: 'seed', childId: 'k', sources });
        const none = inheritAcademyFactors({ rootSeedHex: 'seed', childId: 'k', sources, passBonusPct: 0 });
        assert.equals(JSON.stringify(plain.granted), JSON.stringify(none.granted));
        const all = inheritAcademyFactors({ rootSeedHex: 'seed', childId: 'k', sources, passBonusPct: 100 });
        assert.equals(5, all.granted.length, '五顆全過關');
    });
    return suite;
}

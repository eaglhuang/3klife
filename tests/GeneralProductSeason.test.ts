/**
 * GeneralProductSeason — 武將每季成品產出測試（PROG-2-10902）
 *
 * 驗證：有生活技能（等級達 minLevel 且有對照成品）的武將會產出；無技能或等級未達者不產出；
 * 產量隨等級成長、受 maxPerSeason 上限與性格加成影響；只取等級最高的一項（同級取 skillId 字典序最前）；
 * 同一季只入庫一次（shouldGrantGeneralSeasonProducts）；參數驗證 fail-fast。由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import {
    DEFAULT_GENERAL_PRODUCT_SEASON,
    planGeneralSeasonProducts,
    shouldGrantGeneralSeasonProducts,
    validateGeneralProductSeasonConfig,
    type GeneralSeasonInput,
} from '../assets/scripts/core/economy/GeneralProductSeason';
import { goodOfSkill, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';

const CFG = validateGeneralProductSeasonConfig({
    minLevel: 1,
    levelsPerExtra: 3,
    maxPerSeason: 3,
    personalityExtra: { Brave: 1 },
});

function itemOfSkill(skillId: string): string {
    const good = goodOfSkill(skillId);
    if (!good) throw new Error(`測試前提失敗：${skillId} 無對照成品`);
    return productItemIdOf(good.id);
}

function one(levels: Record<string, number>, personality: GeneralSeasonInput['personality'] = 'Loyal') {
    return planGeneralSeasonProducts([{ generalId: 'g1', personality, levels }], CFG);
}

export function createGeneralProductSeasonSuite(): TestSuite {
    const suite = new TestSuite('GeneralProductSeason (武將每季成品產出 PROG-2-10902)');

    suite.test('有生活技能的武將產出一件對照成品；無技能或等級未達 minLevel 者不產出', () => {
        const grants = one({ smithing: 1 });
        assert.equals(1, grants.length);
        assert.equals('g1', grants[0].generalId);
        assert.equals('smithing', grants[0].skillId);
        assert.equals(itemOfSkill('smithing'), grants[0].itemId);
        assert.equals(1, grants[0].count);
        assert.equals(0, one({}).length, '無技能不產出');
        assert.equals(0, one({ smithing: 0 }).length, 'Lv0 不產出');
        assert.equals(0, one({ no_such_skill: 5 }).length, '沒有對照成品的技能不產出');
    });

    suite.test('產量依技能等級成長，並受 maxPerSeason 上限', () => {
        const countAt = (lv: number): number => one({ smithing: lv })[0].count;
        assert.equals(1, countAt(1));
        assert.equals(1, countAt(3));
        assert.equals(2, countAt(4));
        assert.equals(3, countAt(7));
        assert.equals(3, countAt(10), '超過上限仍為 maxPerSeason');
    });

    suite.test('性格加成（勇 +1）仍受上限；其他性格不加成', () => {
        assert.equals(2, one({ smithing: 1 }, 'Brave')[0].count);
        assert.equals(3, one({ smithing: 10 }, 'Brave')[0].count, '加成後仍不超過 maxPerSeason');
        assert.equals(1, one({ smithing: 1 }, 'Wise')[0].count);
        assert.equals(1, one({ smithing: 1 }, null)[0].count);
    });

    suite.test('同一武將只取等級最高的一項技能；同級取 skillId 字典序最前者', () => {
        const high = one({ smithing: 2, fishing: 5 });
        assert.equals(1, high.length, '每位武將每季只一個品類');
        assert.equals('fishing', high[0].skillId);
        assert.equals(2, high[0].count, 'Lv5：1 + ⌊4÷3⌋ = 2');
        const tie = one({ smithing: 2, archery: 2 });
        assert.equals('archery', tie[0].skillId);
        assert.equals(itemOfSkill('archery'), tie[0].itemId);
    });

    suite.test('同一季只入庫一次：未入庫或換季才允許', () => {
        assert.equals(true, shouldGrantGeneralSeasonProducts(null, 5), '從未入庫');
        assert.equals(true, shouldGrantGeneralSeasonProducts(4, 5), '上次是上一季');
        assert.equals(false, shouldGrantGeneralSeasonProducts(5, 5), '同季不重複');
    });

    suite.test('多位武將各自規劃；無技能者不進結果', () => {
        const grants = planGeneralSeasonProducts([
            { generalId: 'a', personality: 'Loyal', levels: { cooking_brew: 2 } },
            { generalId: 'b', personality: 'Brave', levels: {} },
            { generalId: 'c', personality: null, levels: { archery: 4 } },
        ], CFG);
        assert.equals(2, grants.length);
        assert.equals('a', grants[0].generalId);
        assert.equals('c', grants[1].generalId);
        assert.equals(2, grants[1].count);
    });

    suite.test('參數驗證 fail-fast；預設參數可載入', () => {
        const bad = (raw: unknown): boolean => {
            try { validateGeneralProductSeasonConfig(raw); return false; } catch { return true; }
        };
        assert.equals(true, bad({ minLevel: 0, levelsPerExtra: 3, maxPerSeason: 3, personalityExtra: {} }));
        assert.equals(true, bad({ minLevel: 1, levelsPerExtra: 0, maxPerSeason: 3, personalityExtra: {} }));
        assert.equals(true, bad({ minLevel: 1, levelsPerExtra: 3, maxPerSeason: 3, personalityExtra: { Angry: 1 } }));
        assert.equals(true, bad({ minLevel: 1, levelsPerExtra: 3, maxPerSeason: 3, personalityExtra: { Brave: -1 } }));
        assert.equals(3, DEFAULT_GENERAL_PRODUCT_SEASON.maxPerSeason);
    });

    return suite;
}

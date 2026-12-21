/**
 * StreetWishBadge.test.ts — 武將頭上心願圖示：達成且未領才顯示；已領、未達成、無候選都不顯示
 */
import { TestSuite, assert } from './TestRunner';
import { wishBadgeIcon, wishOfBadge, wishStatsOf, isWishBadgeVisible } from '../assets/scripts/ui/life/StreetWishBadge';
import type { WishBadgeInput } from '../assets/scripts/ui/life/StreetWishBadge';
import { LIFE_WISHES_CONFIG, deriveWish } from '../assets/scripts/core/life/LifeWishes';

const SKILLS = ['sk_a', 'sk_b', 'sk_c'];
const FRIENDS = ['f1', 'f2', 'f3'];
/** 最高屬性為 int → 偏好 learnSkill */
const LEARN_STATS = { str: 10, int: 90, lea: 10, pol: 10, cha: 10 };
/** 最高屬性為 cha → 偏好 befriend */
const BEFRIEND_STATS = { str: 10, int: 10, lea: 10, pol: 10, cha: 90 };

function input(over: Partial<WishBadgeInput>): WishBadgeInput {
    return {
        generalId: 'g1',
        stats: LEARN_STATS,
        friendIds: FRIENDS,
        skillIds: SKILLS,
        claimed: [],
        state: { skillLevel: () => 0, affinity: () => 0 },
        ...over,
    };
}

export function createStreetWishBadgeSuite(): TestSuite {
    const suite = new TestSuite('StreetWishBadge');

    suite.test('圖示字元沿用 life-wishes.json 的 achieved 欄位', () => {
        assert.equals(LIFE_WISHES_CONFIG.icons.achieved, wishBadgeIcon());
    });

    suite.test('wishStatsOf：五項屬性照取，缺值補 0', () => {
        const s = wishStatsOf({ str: 5, int: 7 });
        assert.equals(5, s.str);
        assert.equals(7, s.int);
        assert.equals(0, s.lea);
        assert.equals(0, s.pol);
        assert.equals(0, s.cha);
    });

    suite.test('心願推導與 deriveWish 同一套輸入、同一結果（確定性）', () => {
        const base = input({});
        const w = wishOfBadge(base);
        const ref = deriveWish('g1', LEARN_STATS, LIFE_WISHES_CONFIG.seed, { skillIds: SKILLS, friendIds: FRIENDS });
        assert.equals(JSON.stringify(ref), JSON.stringify(w));
    });

    suite.test('學技能心願達成、未領 → 顯示', () => {
        const ok = isWishBadgeVisible(input({ state: { skillLevel: () => 3, affinity: () => 0 } }));
        assert.isTrue(ok);
    });

    suite.test('學技能心願未達成 → 不顯示', () => {
        const ok = isWishBadgeVisible(input({ state: { skillLevel: () => 0, affinity: () => 100 } }));
        assert.isFalse(ok);
    });

    suite.test('好感心願達成、未領 → 顯示；未達成 → 不顯示', () => {
        const done = input({
            stats: BEFRIEND_STATS,
            state: { skillLevel: () => 0, affinity: () => 100 },
        });
        assert.isTrue(isWishBadgeVisible(done));
        const notYet = input({
            stats: BEFRIEND_STATS,
            state: { skillLevel: () => 0, affinity: () => 0 },
        });
        assert.isFalse(isWishBadgeVisible(notYet));
    });

    suite.test('已領取的武將不再顯示（即使仍達成）', () => {
        const ok = isWishBadgeVisible(input({
            claimed: ['g1'],
            state: { skillLevel: () => 3, affinity: () => 0 },
        }));
        assert.isFalse(ok);
    });

    suite.test('已領的是別人，不影響本武將', () => {
        const ok = isWishBadgeVisible(input({
            claimed: ['g2'],
            state: { skillLevel: () => 3, affinity: () => 0 },
        }));
        assert.isTrue(ok);
    });

    suite.test('沒有武將 id 或沒有任何候選（無技能、無可結交）→ 不顯示', () => {
        assert.isFalse(isWishBadgeVisible(input({ generalId: '', state: { skillLevel: () => 9, affinity: () => 100 } })));
        assert.isFalse(isWishBadgeVisible(input({ skillIds: [], friendIds: [], state: { skillLevel: () => 9, affinity: () => 100 } })));
    });

    return suite;
}

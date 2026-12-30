// @spec-source → 生活技能升級作品 §送人（doc_spec_1499）；武將詳情送禮鈕（PROG-2-送禮鈕）
/**
 * GiftWorkAffection — 作品送人好感增量、送禮 tag、作品移出帳本（headless）
 */
import { assert, TestSuite } from './TestRunner';
import { DEFAULT_GIFT_WORK_RULES, giftQualityIndex, giftTagsOfSkills, giftTasteOf, giftWorkDelta } from '../assets/scripts/core/systems/GiftWorkAffection';
import { LifeWorksLedger, type LifeWorksSnapshot } from '../assets/scripts/core/life/LifeWorks';

const NEUTRAL = { likes: [], dislikes: [], hobby: false };
const LIKE_WINE = { likes: ['tag_wine'], dislikes: [], hobby: false };

export function createGiftWorkAffectionSuite(): TestSuite {
    const suite = new TestSuite('GiftWorkAffection (作品送人好感)');

    suite.test('基本值依品質階：粗製 2、良品 4、精品 7、極品 12', () => {
        assert.equals(2, giftWorkDelta('rough', ['tag_wine'], NEUTRAL).delta);
        assert.equals(4, giftWorkDelta('good', [], NEUTRAL).delta);
        assert.equals(7, giftWorkDelta('fine', [], NEUTRAL).delta);
        assert.equals(12, giftWorkDelta('heirloom', [], NEUTRAL).delta);
        assert.equals('neutral', giftWorkDelta('good', [], NEUTRAL).level);
    });

    suite.test('對口 ×2、愛好 ×2、兩者疊加 ×4，等級依此標示', () => {
        assert.equals(4, giftWorkDelta('rough', ['tag_wine'], LIKE_WINE).delta);
        const liked = giftWorkDelta('good', ['tag_wine'], LIKE_WINE);
        assert.equals(8, liked.delta);
        assert.equals('liked', liked.level);
        const both = giftWorkDelta('good', ['tag_wine'], { ...LIKE_WINE, hobby: true });
        assert.equals(16, both.delta);
        assert.equals('loved', both.level);
        assert.equals(8, giftWorkDelta('good', [], { ...NEUTRAL, hobby: true }).delta);
    });

    suite.test('厭惡只給一半（向下取整），不加成', () => {
        const hate = { likes: [], dislikes: ['tag_tea'], hobby: true };
        const d = giftWorkDelta('good', ['tag_tea'], hate);
        assert.equals(2, d.delta);
        assert.equals('disliked', d.level);
        assert.equals(3, giftWorkDelta('fine', ['tag_tea'], hate).delta);
    });

    suite.test('品質索引未知時當粗製；規則取自 life-skill-works.json', () => {
        assert.equals(0, giftQualityIndex('unknown'));
        assert.equals(2, DEFAULT_GIFT_WORK_RULES.likeTagMul);
        assert.equals(2, DEFAULT_GIFT_WORK_RULES.hobbyMul);
        assert.equals(4, DEFAULT_GIFT_WORK_RULES.friendship.length);
    });

    suite.test('送禮 tag 由製作技能合併去重；未知技能沒有 tag', () => {
        assert.isTrue(giftTagsOfSkills(['smithing']).includes('tag_weapon'));
        const merged = giftTagsOfSkills(['smithing', 'smithing', 'no_such_skill']);
        assert.equals(new Set(merged).size, merged.length);
        assert.equals(0, giftTagsOfSkills(['no_such_skill']).length);
    });

    suite.test('收禮者口味：likes 讀 life-profile，愛好讀 life-skills-profile', () => {
        const taste = giftTasteOf('zhang-fei', ['cooking_brew']);
        assert.isTrue(taste.likes.includes('tag_wine'));
        assert.isTrue(taste.hobby);
        assert.isFalse(giftTasteOf('zhang-fei', ['smithing_no_match']).hobby);
        assert.equals(0, giftTasteOf('no-such-general', []).likes.length);
    });

    suite.test('作品送人後從帳本移出；傳家寶與不存在的作品不給送', () => {
        const base: LifeWorksSnapshot = new LifeWorksLedger().snapshot();
        const mk = (uid: string, quality: string, heirloom: boolean) => ({ uid, recipeId: 'r_wine_blade', seed: 's', quality, score: 1, affixIds: [], engraving: { familyName: '' }, makers: [], ownerId: '', heirloom, heirloomChain: [], createdAt: { year: 1, season: 0 } });
        const snapshot: LifeWorksSnapshot = { ...base, nextUid: 3, works: { w1: mk('w1', 'good', false) as never, w2: mk('w2', 'heirloom', true) as never } };
        const ledger = new LifeWorksLedger(undefined, undefined, undefined, snapshot);
        assert.equals(undefined, ledger.take('w2'));
        assert.equals(undefined, ledger.take('nope'));
        assert.equals('w1', ledger.take('w1')?.uid);
        assert.equals(undefined, ledger.work('w1'));
        assert.isTrue(!!ledger.work('w2'));
    });

    return suite;
}

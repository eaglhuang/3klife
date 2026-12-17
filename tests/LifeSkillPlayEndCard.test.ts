/**
 * LifeSkillPlayEndCard.test.ts — 專屬玩法結束小卡（12/17 派工）
 * 驗收：成敗對應好／普通／失手；五項專屬評語各三句且彼此不同；其餘技能走通用句；
 * 所有評語鍵都有中文備援（讀取端不顯示鍵名）；評語長度適合右欄小卡。
 */
import { TestSuite, assert } from './TestRunner';
import { withPlayFallback } from '../assets/scripts/core/life/skillplay/SkillPlayZhFallback';
import { ENDCARD_SKILLS, endCardKeyOf, endCardTier } from '../assets/scripts/core/life/skillplay/EndCard';

export function createLifeSkillPlayEndCardSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillPlayEndCard 結束小卡 (12/17)');
    const t = withPlayFallback((k: string) => k);

    suite.test('成敗對應：success→good、draw→ok、fail→fail', () => {
        assert.equals('good', endCardTier('success'), 'success');
        assert.equals('ok', endCardTier('draw'), 'draw');
        assert.equals('fail', endCardTier('fail'), 'fail');
    });

    suite.test('五項專屬評語齊全（釣魚、煮食、打鐵、書法、擊鼓）', () => {
        assert.equals(5, ENDCARD_SKILLS.length, '專屬五項');
        for (const id of ['fishing', 'cooking_brew', 'smithing', 'calligraphy', 'drumming']) {
            assert.isTrue(ENDCARD_SKILLS.includes(id), `${id} 在專屬清單`);
            assert.equals(`life.endcard.${id}.good`, endCardKeyOf(id, 'success'), `${id} 好`);
            assert.equals(`life.endcard.${id}.ok`, endCardKeyOf(id, 'draw'), `${id} 普通`);
            assert.equals(`life.endcard.${id}.fail`, endCardKeyOf(id, 'fail'), `${id} 失手`);
        }
    });

    suite.test('非專屬技能與空技能走通用句', () => {
        assert.equals('life.endcard.default.good', endCardKeyOf('tofu', 'success'), '其他技能');
        assert.equals('life.endcard.default.fail', endCardKeyOf(null, 'fail'), '無技能');
        assert.equals('life.endcard.default.ok', endCardKeyOf(undefined, 'draw'), 'undefined');
    });

    suite.test('每句評語都有中文備援、三句彼此不同、不超過 26 字', () => {
        const keys: string[] = [];
        for (const id of ENDCARD_SKILLS) for (const tier of ['good', 'ok', 'fail']) keys.push(`life.endcard.${id}.${tier}`);
        for (const tier of ['good', 'ok', 'fail']) keys.push(`life.endcard.default.${tier}`);
        for (const k of keys) {
            const zh = t(k);
            assert.isTrue(zh !== k && zh.length > 0, `${k} 有中文`);
            assert.isTrue(zh.length <= 26, `${k} 不超過 26 字（${zh.length}）`);
        }
        for (const id of ENDCARD_SKILLS) {
            const set = new Set(['good', 'ok', 'fail'].map((tier) => t(`life.endcard.${id}.${tier}`)));
            assert.equals(3, set.size, `${id} 三句不同`);
        }
    });

    return suite;
}

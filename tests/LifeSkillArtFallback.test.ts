/**
 * LifeSkillArtFallback.test.ts — 生活技能插圖缺圖備援純函式檢查
 *
 * - 類別→色：八個既有類別各有色且彼此不同、未知類別退回中性色、回傳副本
 * - 首字：取碼位首字、忽略前後空白、代理對不切壞、空名退回代號、全空回傳 "?"
 * - 前景色：淺底用深字、深底用白字
 */
import { assert, TestSuite } from './TestRunner';
import {
    badgeForeground,
    categoryBadgeColor,
    skillArtBadge,
    skillInitial,
    type RgbColor,
} from '../assets/scripts/core/life/LifeSkillArtFallback';

const CATEGORIES = ['craft', 'food', 'nature', 'letters', 'medicine', 'music', 'martial', 'market'];

function key(c: RgbColor): string {
    return `${c.r},${c.g},${c.b}`;
}

export function createLifeSkillArtFallbackSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillArtFallback (生活技能插圖缺圖備援)');

    suite.test('八個既有類別各有底色，且彼此不同', () => {
        const keys = CATEGORIES.map(c => key(categoryBadgeColor(c)));
        assert.equals(CATEGORIES.length, new Set(keys).size, '類別色重複');
    });

    suite.test('未知類別退回中性色而不拋錯', () => {
        assert.equals('54,62,84', key(categoryBadgeColor('no_such_category')));
        assert.equals('54,62,84', key(categoryBadgeColor('')));
    });

    suite.test('回傳的顏色為副本，改動不影響後續查詢', () => {
        const a = categoryBadgeColor('craft');
        a.r = 0;
        assert.equals('214,160,60', key(categoryBadgeColor('craft')));
    });

    suite.test('首字取名稱第一個字，忽略前後空白', () => {
        assert.equals('鐵', skillInitial('  鐵匠 ', 'smithing'));
        assert.equals('釀', skillInitial('釀酒的', 'cooking_brew'));
    });

    suite.test('代理對（emoji 類）不被切壞', () => {
        assert.equals('🎋', skillInitial('🎋竹', 'x'));
    });

    suite.test('名稱為空時退回技能代號首字母大寫；全空回傳 ?', () => {
        assert.equals('F', skillInitial(undefined, 'fishing'));
        assert.equals('F', skillInitial('   ', 'fishing'));
        assert.equals('?', skillInitial(undefined, ''));
    });

    suite.test('淺底用深字、深底用白字', () => {
        assert.equals('28,32,44', key(badgeForeground({ r: 255, g: 240, b: 120 })));
        assert.equals('255,255,255', key(badgeForeground({ r: 54, g: 62, b: 84 })));
    });

    suite.test('skillArtBadge 組出首字、底色與前景色', () => {
        const badge = skillArtBadge({ name: '釣魚的', skillId: 'fishing', category: 'nature' });
        assert.equals('釣', badge.initial);
        assert.equals('70,110,170', key(badge.background));
        assert.equals('255,255,255', key(badge.foreground));
    });

    return suite;
}

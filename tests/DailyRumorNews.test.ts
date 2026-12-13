/**
 * PROG-2-11398：三國日報「市井傳聞」段（雜貨鋪特價＋生活技能作品，每天 1 則）
 */

import { assert, TestSuite } from './TestRunner';
import { DAILY_NEWS_EMOTION, EMPTY_DAILY_NEWS, normalizeDailyNewsState, refreshDailyNews } from '../assets/scripts/core/systems/DailyNewsEngine';
import { dailyRumorNews, rumorHash, workNamesOf, type DailyRumorData } from '../assets/scripts/core/systems/DailyRumorNews';
import worksData from '../assets/resources/data/life-skill-works.json';
import rumorData from '../assets/resources/data/daily-news-rumor.json';

const ZERO_RANDOM = () => 0;
const ROSTER = [{ name: '張飛' }];
const DAY1 = Date.parse('2026-12-09T10:00:00+08:00');
const DAY2 = Date.parse('2026-12-10T10:00:00+08:00');

const SAMPLE: DailyRumorData = {
    shop: '城南雜貨鋪',
    specials: [{ itemId: 'ITEM_SHOP_TEA_LEAF', name: '茶葉' }, { itemId: 'ITEM_SHOP_SILK_BOLT', name: '絲綢' }],
    parts: {
        character: '市井', emotion: '好奇',
        templates: ['聽說{shop}的{goods}在打折，有人還聽說{work}的價錢也跟著鬆了。'],
        resultLines: ['街坊都說是真的。'],
    },
};

export function createDailyRumorNewsSuite(): TestSuite {
    const suite = new TestSuite('DailyRumorNews (PROG-2-11398 市井傳聞)');

    suite.test('作品名從 life-skill-works 收集，非空且不重複名稱以外的漏項', () => {
        const names = workNamesOf(worksData);
        assert.isTrue(names.length > 0, '作品表應有作品名');
        assert.isTrue(names.includes('粗鐵短刀'), '含第一級鍛造作品');
        assert.equals(0, workNamesOf({}).length, '缺表回空');
    });

    suite.test('每天 1 則，類型 RUMOR，句子含店名、特價品與作品名', () => {
        const items = dailyRumorNews('2026-12-09', SAMPLE, ['粗鐵短刀']);
        assert.equals(1, items.length);
        const [item] = items;
        assert.equals('RUMOR', item.type);
        assert.equals('市井', item.character);
        assert.isTrue(item.action.includes('城南雜貨鋪'), '含店名');
        assert.isTrue(item.action.includes('茶葉') || item.action.includes('絲綢'), '含特價品');
        assert.isTrue(item.action.includes('粗鐵短刀'), '含作品名');
        assert.equals(DAILY_NEWS_EMOTION.RUMOR, item.emotion);
    });

    suite.test('同一天結果一致，不同天會換句子或特價品', () => {
        const a = dailyRumorNews('2026-12-09', rumorData as DailyRumorData);
        const again = dailyRumorNews('2026-12-09', rumorData as DailyRumorData);
        assert.equals(JSON.stringify(a), JSON.stringify(again), '同日同結果');
        const seen = new Set<string>();
        for (let d = 1; d <= 30; d++) seen.add(dailyRumorNews(`2026-12-${String(d).padStart(2, '0')}`)[0].action);
        assert.isTrue(seen.size > 1, '一個月內不該只有一句');
    });

    suite.test('特價品或作品表為空時不出', () => {
        assert.equals(0, dailyRumorNews('2026-12-09', { ...SAMPLE, specials: [] }, ['粗鐵短刀']).length);
        assert.equals(0, dailyRumorNews('2026-12-09', SAMPLE, []).length);
    });

    suite.test('句庫不含血腥字眼', () => {
        // 只看會出現在日報的欄位（_comment 是給企劃看的說明）
        const { shop, specials, parts } = rumorData;
        const text = JSON.stringify({ shop, specials, parts });
        for (const word of ['死', '殺', '血', '屍']) assert.isTrue(!text.includes(word), `句庫不應含 ${word}`);
    });

    suite.test('雜湊穩定且為 32 位無號整數', () => {
        const h = rumorHash('2026-12-09');
        assert.equals(h, rumorHash('2026-12-09'));
        assert.isTrue(Number.isInteger(h) && h >= 0 && h < 2 ** 32);
    });

    suite.test('refreshDailyNews 新的一天會帶一則市井傳聞；同日重登不重複', () => {
        const day1 = refreshDailyNews(EMPTY_DAILY_NEWS, [], ROSTER, DAY1, ZERO_RANDOM);
        assert.equals(1, day1.news.filter((n) => n.type === 'RUMOR').length);
        const sameDay = refreshDailyNews(day1, [], ROSTER, DAY1 + 60_000, ZERO_RANDOM);
        assert.equals(day1.news.length, sameDay.news.length, '同日不重生');
        const day2 = refreshDailyNews(sameDay, [], ROSTER, DAY2, ZERO_RANDOM);
        assert.equals(1, day2.news.filter((n) => n.type === 'RUMOR').length);
    });

    suite.test('存讀檔保留 RUMOR 類型', () => {
        const day1 = refreshDailyNews(EMPTY_DAILY_NEWS, [], ROSTER, DAY1, ZERO_RANDOM);
        const restored = normalizeDailyNewsState(JSON.parse(JSON.stringify(day1)));
        assert.equals(1, restored.news.filter((n) => n.type === 'RUMOR').length);
    });

    return suite;
}

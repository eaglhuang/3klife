/**
 * PROG-2-11408：三國日報「主公小事」段（本季玩家行為挑一則，白話短訊）
 */

import { assert, TestSuite } from './TestRunner';
import { EMPTY_DAILY_NEWS, normalizeDailyNewsState, refreshDailyNews } from '../assets/scripts/core/systems/DailyNewsEngine';
import {
    bumpSeasonDeed, carrySeasonDeeds, dailyLordNews, normalizeSeasonDeeds, pickLordDeed, toLordNewsLocale, type LordNewsData, type SeasonDeeds,
} from '../assets/scripts/core/systems/DailyLordNews';
import lordData from '../assets/resources/data/daily-lord-news.json';

const ZERO_RANDOM = () => 0;
const ROSTER = [{ name: '張飛' }];
const DAY1 = Date.parse('2026-12-09T10:00:00+08:00');
const DAY2 = Date.parse('2026-12-10T10:00:00+08:00');
const SEASON = 'S-2026-4';

const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;

function deedsOf(counts: Partial<SeasonDeeds['counts']>): SeasonDeeds {
    return { season: SEASON, counts: { gift: 0, prison: 0, practice: 0, trade: 0, ...counts } };
}

export function createDailyLordNewsSuite(): TestSuite {
    const suite = new TestSuite('DailyLordNews (PROG-2-11408 主公小事)');

    suite.test('句庫四語系齊全，每件事都有行為與議論兩句', () => {
        const data = lordData as LordNewsData;
        for (const key of ['gift', 'prison', 'practice', 'trade'] as const) {
            for (const loc of LOCALES) {
                assert.isTrue(data.deeds[key].act[loc].length > 0, `${key}.act.${loc}`);
                assert.isTrue(data.deeds[key].talk[loc].length > 0, `${key}.talk.${loc}`);
            }
        }
        for (const loc of LOCALES) {
            assert.isTrue(data.character[loc].length > 0);
            assert.isTrue(data.emotion[loc].length > 0);
        }
    });

    suite.test('無任何行為時不出；同次數依固定順序取一', () => {
        assert.equals(0, dailyLordNews(undefined).length);
        assert.equals(0, dailyLordNews(deedsOf({})).length);
        assert.equals('gift', pickLordDeed(deedsOf({ gift: 2, prison: 2 }))?.key);
        assert.equals('practice', pickLordDeed(deedsOf({ practice: 5, gift: 1 }))?.key);
    });

    suite.test('送禮三次產生白話短訊，數字照次數填入', () => {
        const items = dailyLordNews(deedsOf({ gift: 3 }));
        assert.equals(1, items.length);
        assert.equals('LORD', items[0].type);
        assert.isTrue(items[0].action.includes('3'), items[0].action);
        assert.isTrue(!items[0].action.includes('{n}'));
        assert.isTrue(items[0].result.includes('大方'), items[0].result);
    });

    suite.test('四語系都能取到句子，且不含未填的變數', () => {
        const deeds = deedsOf({ prison: 2 });
        for (const loc of LOCALES) {
            const [item] = dailyLordNews(deeds, lordData as LordNewsData, loc);
            assert.isTrue(!!item, loc);
            assert.isTrue(item.action.length > 0 && !item.action.includes('{n}'), loc);
        }
    });

    suite.test('句子不含血腥或殘酷用語', () => {
        const banned = ['殺', '血', '死', '屠', '斬', '刑'];
        const data = lordData as LordNewsData;
        const texts = Object.values(data.deeds).flatMap((d) => [...LOCALES.map((l) => d.act[l]), ...LOCALES.map((l) => d.talk[l])]);
        for (const text of texts) {
            for (const word of banned) assert.isTrue(!text.includes(word), text);
        }
    });

    suite.test('bumpSeasonDeed 同季累加、換季歸零', () => {
        const a = bumpSeasonDeed(undefined, SEASON, 'gift');
        const b = bumpSeasonDeed(a, SEASON, 'gift');
        assert.equals(2, b.counts.gift);
        const c = bumpSeasonDeed(b, 'S-2026-5', 'practice');
        assert.equals(0, c.counts.gift);
        assert.equals(1, c.counts.practice);
    });

    suite.test('雜貨鋪買賣計入主公小事：trade 同季累加、換季歸零，句子四語系都出得來', () => {
        const a = bumpSeasonDeed(undefined, SEASON, 'trade');
        const b = bumpSeasonDeed(a, SEASON, 'trade');
        assert.equals(2, b.counts.trade);
        assert.equals(0, bumpSeasonDeed(b, 'S-2026-5', 'gift').counts.trade);
        assert.equals('trade', pickLordDeed(b)?.key);
        for (const loc of LOCALES) {
            const items = dailyLordNews(b, lordData as LordNewsData, loc);
            assert.equals(1, items.length, `trade 句子缺 ${loc}`);
            assert.isTrue(items[0].action.includes('2'), `trade 次數未代入 ${loc}`);
        }
    });

    suite.test('normalizeSeasonDeeds 擋掉壞資料', () => {
        assert.equals(undefined, normalizeSeasonDeeds(null));
        assert.equals(undefined, normalizeSeasonDeeds({ season: '', counts: {} }));
        const clean = normalizeSeasonDeeds({ season: SEASON, counts: { gift: 2.7, prison: -1, practice: 'x' } });
        assert.equals(2, clean?.counts.gift);
        assert.equals(0, clean?.counts.prison);
        assert.equals(0, clean?.counts.practice);
    });

    suite.test('refreshDailyNews 新的一天把主公小事接進日報，並存進 state', () => {
        const base = { ...EMPTY_DAILY_NEWS, seasonDeeds: deedsOf({ gift: 3 }) };
        const next = refreshDailyNews(base, [], ROSTER, DAY1, ZERO_RANDOM);
        assert.equals(1, next.news.filter((n) => n.type === 'LORD').length);
        assert.equals(3, next.seasonDeeds?.counts.gift);
        // 同一天不重產
        const same = refreshDailyNews(next, [], ROSTER, DAY1, ZERO_RANDOM);
        assert.equals(next.news.length, same.news.length);
    });

    suite.test('存檔來回保留 seasonDeeds 與 LORD 則', () => {
        const next = refreshDailyNews({ ...EMPTY_DAILY_NEWS, seasonDeeds: deedsOf({ practice: 4 }) }, [], ROSTER, DAY2, ZERO_RANDOM);
        const restored = normalizeDailyNewsState(JSON.parse(JSON.stringify(next)));
        assert.equals(4, restored.seasonDeeds?.counts.practice);
        assert.equals(1, restored.news.filter((n) => n.type === 'LORD').length);
    });

    suite.test('carrySeasonDeeds：同季保留，換季立刻回傳 undefined（不等下次累加）', () => {
        const old = deedsOf({ gift: 3 });
        assert.equals(old, carrySeasonDeeds(old, SEASON));
        assert.equals(undefined, carrySeasonDeeds(old, 'S-2026-5'));
        assert.equals(undefined, carrySeasonDeeds(undefined, SEASON));
    });

    suite.test('換季後的第一次日報不讀到舊季的數字（即使還沒有新季的任何行為）', () => {
        const carried = { ...EMPTY_DAILY_NEWS, seasonDeeds: carrySeasonDeeds(deedsOf({ gift: 3 }), 'S-2026-5') };
        const next = refreshDailyNews(carried, [], ROSTER, DAY2, ZERO_RANDOM);
        assert.equals(0, next.news.filter((n) => n.type === 'LORD').length);
        assert.equals(undefined, next.seasonDeeds);
    });

    suite.test('toLordNewsLocale：四語系照收，其他一律 zh-TW', () => {
        assert.equals('zh-CN', toLordNewsLocale('zh-CN'));
        assert.equals('en', toLordNewsLocale('en'));
        assert.equals('ja', toLordNewsLocale('ja'));
        assert.equals('zh-TW', toLordNewsLocale('zh-TW'));
        assert.equals('zh-TW', toLordNewsLocale('fr'));
    });

    suite.test('refreshDailyNews 帶 en：主公小事為英文，不含中文', () => {
        const base = { ...EMPTY_DAILY_NEWS, seasonDeeds: deedsOf({ gift: 3 }) };
        const next = refreshDailyNews(base, [], ROSTER, DAY1, ZERO_RANDOM, 'en');
        const lord = next.news.find((n) => n.type === 'LORD');
        assert.equals((lordData as LordNewsData).character.en, lord?.character);
        assert.isTrue(!!lord && !/[一-鿿]/.test(`${lord.action}${lord.result}`), '英文不含中文');
    });

    return suite;
}

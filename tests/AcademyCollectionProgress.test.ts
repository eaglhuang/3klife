/**
 * AcademyCollectionProgress.test.ts — 學府圖鑑進度與缺口提示（純函式）測試。
 */
import { TestSuite, assert } from './TestRunner';
import {
    COLLECTION_CATEGORIES,
    COLLECTION_HINT_KEYS,
    COLLECTION_HINT_LIMIT,
    computeAcademyCollectionProgress,
} from '../assets/scripts/core/systems/nurture/AcademyCollectionProgress';
import hintConfig from '../assets/resources/data/academy-collection-hints.json';

const LANGS = ['zh-TW', 'zh-CN', 'ja', 'en'] as const;
const CJK = /[぀-ヿ㐀-鿿豈-﫿]/;

function ids(prefix: string, n: number): string[] {
    return Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
}

export function createAcademyCollectionProgressSuite(): TestSuite {
    const suite = new TestSuite('AcademyCollectionProgress (學府圖鑑進度)');

    suite.test('完成百分比向下取整，只有全收齊才是 100', () => {
        const r = computeAcademyCollectionProgress(
            { events: ids('e', 30) },
            { events: ids('e', 17) },
        );
        assert.equals(17, r.categories.events.owned);
        assert.equals(30, r.categories.events.total);
        assert.equals(56, r.categories.events.percent); // floor(17/30 = 56.67)

        const full = computeAcademyCollectionProgress({ events: ids('e', 3) }, { events: ids('e', 3) });
        assert.equals(100, full.categories.events.percent);
    });

    suite.test('目錄為空時百分比為 0 且不產生提示', () => {
        const r = computeAcademyCollectionProgress({}, { events: ['x'] });
        assert.equals(0, r.categories.titles.total);
        assert.equals(0, r.categories.titles.percent);
        assert.equals(0, r.hints.length);
    });

    suite.test('不在目錄內的 id 與重複 id 不計入', () => {
        const r = computeAcademyCollectionProgress(
            { titles: ['t1', 't2', 't2'] },
            { titles: ['t1', 't1', 'ghost', 't2'] },
        );
        assert.equals(2, r.categories.titles.owned);
        assert.equals(2, r.categories.titles.total);
        assert.equals(100, r.categories.titles.percent);
    });

    suite.test('提示依差距少到多排序，最多回傳 3 筆並附提示鍵', () => {
        const r = computeAcademyCollectionProgress(
            {
                events: ids('e', 10),   // 缺 10
                chains: ids('c', 5),    // 缺 1
                achievements: ids('a', 4), // 缺 4
                titles: ids('t', 3),    // 缺 2
            },
            { events: [], chains: ids('c', 4), achievements: [], titles: ['t1'] },
        );
        assert.equals(COLLECTION_HINT_LIMIT, r.hints.length);
        assert.equals('chains', r.hints[0].category);
        assert.equals(1, r.hints[0].missing);
        assert.equals('titles', r.hints[1].category);
        assert.equals(2, r.hints[1].missing);
        assert.equals('achievements', r.hints[2].category);
        assert.equals(COLLECTION_HINT_KEYS.achievements, r.hints[2].hintKey);
    });

    suite.test('差距相同時，完成度較高者排前；已收齊的類別不出現在提示', () => {
        const r = computeAcademyCollectionProgress(
            {
                events: ids('e', 4),       // 缺 2，完成 50%
                titles: ids('t', 5),       // 缺 2，完成 60%
                chains: ids('c', 2),       // 已收齊
                achievements: ids('a', 2), // 已收齊
            },
            { events: ['e1', 'e2'], titles: ['t1', 't2', 't3'], chains: ['c1', 'c2'], achievements: ['a1', 'a2'] },
        );
        assert.equals(2, r.hints.length);
        assert.equals('titles', r.hints[0].category);
        assert.equals('events', r.hints[1].category);
    });

    suite.test('每類提示鍵都存在於四語系文案檔，且文案非空、保留 {missing}', () => {
        const hints = (hintConfig as { hints: Record<string, Record<string, string>> }).hints;
        for (const category of COLLECTION_CATEGORIES) {
            const key = COLLECTION_HINT_KEYS[category];
            const entry = hints[key];
            assert.isTrue(entry !== undefined, `缺少提示鍵 ${key}`);
            for (const lang of LANGS) {
                const text = entry[lang];
                assert.isTrue(typeof text === 'string' && text.trim().length > 0, `${key} 缺 ${lang}`);
                assert.contains(text, '{missing}', `${key} ${lang} 未保留 {missing}`);
            }
        }
    });

    suite.test('en 文案為英文，不含中日文寫死字', () => {
        const hints = (hintConfig as { hints: Record<string, Record<string, string>> }).hints;
        for (const category of COLLECTION_CATEGORIES) {
            const text = hints[COLLECTION_HINT_KEYS[category]].en;
            assert.isFalse(CJK.test(text), `${COLLECTION_HINT_KEYS[category]} 的 en 含中日文：${text}`);
            assert.isTrue(/[A-Za-z]{4,}/.test(text), `${COLLECTION_HINT_KEYS[category]} 的 en 不像英文`);
        }
    });

    return suite;
}

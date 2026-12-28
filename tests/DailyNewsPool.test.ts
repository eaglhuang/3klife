/**
 * DailyNewsPool.test.ts — 三國日報句型池（PROG-11223）
 *
 * 鎖住：條件篩選（季節、玩家近況、無條件保底）、不連續重複（同批與跨日）、
 * 句型數量 ≥ 30、四語系 parts 的鍵齊全且佔位符一致、句子不出現「AI」「系統」字樣、
 * 真實 refreshDailyNews 產生的條目帶模板 id 與查表 key。
 */
import { assert, TestSuite } from './TestRunner';
import {
    NEWS_POOL, NEWS_RECENT_LIMIT, filterNewsTemplates, newsConditionsOf, newsSeasonOf, newsTemplateKey, newsTemplateText, pickNewsTemplate,
    type NewsCondition, type NewsPoolContext, type NewsTemplate,
} from '../assets/scripts/core/systems/DailyNewsPool';
import { generateDailyNews, refreshDailyNews, type DailyNewsState, type PlayerLogEntry } from '../assets/scripts/core/systems/DailyNewsEngine';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
const NOW = Date.parse('2026-10-28T04:00:00Z');
const ROSTER = [{ name: '張飛' }, { name: '關羽' }, { name: '劉備' }];

function seq(values: number[]): () => number {
    let i = 0;
    return () => values[Math.min(i++, values.length - 1)];
}

function ctx(season: NewsPoolContext['season'], conditions: NewsCondition[] = []): NewsPoolContext {
    return { season, conditions: new Set(conditions) };
}

function loadPart(lang: string): Record<string, string> {
    const file = path.resolve(__dirname, '..', 'assets', 'resources', 'i18n', 'parts', `T1.${lang}.json`);
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
}

function placeholders(text: string): string {
    return [...new Set(text.match(/\{\d+\}/g) ?? [])].sort().join(',');
}

export function createDailyNewsPoolSuite(): TestSuite {
    const suite = new TestSuite('DailyNewsPool (三國日報句型池 PROG-11223)');

    suite.test('季節由登入日的月份推出', () => {
        assert.equals('spring', newsSeasonOf('2026-03-01'));
        assert.equals('summer', newsSeasonOf('2026-07-15'));
        assert.equals('autumn', newsSeasonOf('2026-10-28'));
        assert.equals('winter', newsSeasonOf('2026-12-08'));
        assert.equals('winter', newsSeasonOf('2026-02-28'));
    });

    suite.test('條件篩選：季節限定只在該季出現，近況條件必須全部成立', () => {
        const pool: NewsTemplate[] = [
            { id: 'X1', type: 'COMFORT' },
            { id: 'X2', type: 'COMFORT', seasons: ['winter'] },
            { id: 'X3', type: 'COMFORT', requires: ['recentLoss'] },
            { id: 'X4', type: 'COMFORT', requires: ['recentLoss', 'resourceLow'] },
            { id: 'X5', type: 'SHOPPING' },
        ];
        const ids = (c: NewsPoolContext) => filterNewsTemplates(pool, 'COMFORT', c).map((t) => t.id).join(',');
        assert.equals('X1', ids(ctx('summer')));
        assert.equals('X1,X2', ids(ctx('winter')));
        assert.equals('X1,X3', ids(ctx('summer', ['recentLoss'])));
        assert.equals('X1,X3,X4', ids(ctx('summer', ['recentLoss', 'resourceLow'])));
    });

    suite.test('pickNewsTemplate：沒有符合條件的模板回 null', () => {
        const pool: NewsTemplate[] = [{ id: 'Y1', type: 'GOSSIP', requires: ['hasOthers'] }];
        assert.equals(null, pickNewsTemplate(pool, 'GOSSIP', ctx('spring'), seq([0]), []));
        assert.equals('Y1', pickNewsTemplate(pool, 'GOSSIP', ctx('spring', ['hasOthers']), seq([0]), [])?.id ?? null);
    });

    suite.test('不連續重複：近期用過的模板會被避開，全用過時排除最後一則', () => {
        const pool: NewsTemplate[] = [
            { id: 'Z1', type: 'TRAINING' }, { id: 'Z2', type: 'TRAINING' }, { id: 'Z3', type: 'TRAINING' },
        ];
        const c = ctx('spring');
        assert.equals('Z3', pickNewsTemplate(pool, 'TRAINING', c, seq([0]), ['Z1', 'Z2'])?.id ?? '');
        // 三則全部用過：不抽最後一則（Z3）
        const picked = pickNewsTemplate(pool, 'TRAINING', c, seq([0.99]), ['Z1', 'Z2', 'Z3'])?.id ?? '';
        assert.isTrue(picked !== 'Z3', `最後一則不應連續重複，實際 ${picked}`);
    });

    suite.test('同一批日報內不會抽到同一句（只有一則模板時例外）', () => {
        const logs: PlayerLogEntry[] = [
            { type: 'BATTLE_WIN', at: NOW - 1000 }, { type: 'RESOURCE_LOW', at: NOW - 900, resource: '糧草' },
            { type: 'GACHA_FAIL', at: NOW - 800 }, { type: 'DUEL_WIN', at: NOW - 700 },
        ];
        for (let trial = 0; trial < 20; trial++) {
            const news = generateDailyNews(logs, ROSTER, NOW, seq([0.1 * trial, 0.5, 0.9]), { pool: NEWS_POOL, season: 'autumn' });
            const ids = news.map((n) => n.templateId ?? '');
            assert.equals(ids.length, new Set(ids).size);
        }
    });

    suite.test('跨日不連續重複：前一日用過的模板在隔日被避開（有其他候選時）', () => {
        const logs: PlayerLogEntry[] = [{ type: 'BATTLE_WIN', at: NOW - 1000 }];
        const first = refreshDailyNews({ lastGeneratedDay: null, lastLoginMs: null, news: [] }, logs, ROSTER, NOW, seq([0.3, 0.3, 0.3]));
        // 只看句型池的模板；天下段與市井傳聞沒有 templateId，不在這裡比
        const usedToday = first.news.flatMap((n) => (n.templateId ? [n.templateId] : []));
        assert.isTrue(first.news.length > 0, '第一天應產生日報');
        const nextDay = NOW + 24 * 3600_000;
        const second = refreshDailyNews(first, logs, ROSTER, nextDay, seq([0.3, 0.3, 0.3]));
        assert.isTrue(second.lastGeneratedDay !== first.lastGeneratedDay, '隔日應重新生成');
        for (const n of second.news) {
            if (!n.templateId) continue;
            assert.isTrue(!usedToday.includes(n.templateId), `隔日不應重複前一日的模板 ${n.templateId}`);
        }
        assert.isTrue((second.recentTemplateIds ?? []).length <= NEWS_RECENT_LIMIT, '最近記錄有上限');
    });

    suite.test('句型數量 ≥ 30，且每種日報類型都有無條件保底模板', () => {
        assert.isTrue(NEWS_POOL.length >= 30, `句型至少 30 則，實際 ${NEWS_POOL.length}`);
        const types = ['COMFORT', 'REVENGE', 'AUTO_TASK', 'OFFLINE_SOCIAL', 'TRAINING', 'GOSSIP', 'SHOPPING'] as const;
        for (const type of types) {
            const fallback = NEWS_POOL.filter((t) => t.type === type && !t.requires && !t.seasons);
            assert.isTrue(fallback.length > 0, `${type} 需要無條件保底`);
        }
        const ids = NEWS_POOL.map((t) => t.id);
        assert.equals(ids.length, new Set(ids).size);
    });

    suite.test('四語系 parts 的鍵齊全，且每則的佔位符與 zh-TW 一致', () => {
        const base = loadPart('zh-TW');
        const keys = NEWS_POOL.flatMap((t) => [newsTemplateKey(t.id, 'ACTION'), newsTemplateKey(t.id, 'RESULT')]);
        for (const key of keys) {
            assert.isTrue(typeof base[key] === 'string' && base[key] !== '', `zh-TW 缺 ${key}`);
        }
        assert.equals(keys.length, Object.keys(base).length);
        for (const lang of LANGS) {
            const part = loadPart(lang);
            for (const key of keys) {
                assert.isTrue(typeof part[key] === 'string' && part[key] !== '', `${lang} 缺 ${key}`);
                assert.equals(placeholders(base[key]), placeholders(part[key]), `${lang} 佔位符不一致 ${key}`);
            }
        }
    });

    suite.test('句子白話、不出現「AI」「系統」字樣', () => {
        for (const lang of LANGS) {
            for (const [key, text] of Object.entries(loadPart(lang))) {
                assert.isFalse(/\bAI\b|系統|\bSystem\b/i.test(text), `${lang} ${key} 不應出現 AI／系統字樣`);
            }
        }
    });

    suite.test('newsConditionsOf 由近況 Log 與名冊人數推出條件', () => {
        const conds = newsConditionsOf([{ type: 'DUEL_LOSE', at: 0 }, { type: 'RESOURCE_LOW', at: 0 }], 5);
        assert.isTrue(conds.has('recentLoss') && conds.has('resourceLow') && conds.has('hasOthers') && conds.has('manyGenerals'));
        assert.isFalse(conds.has('recentWin') || conds.has('idle'));
        assert.isTrue(newsConditionsOf([{ type: 'IDLE_LONG', at: 0 }], 1).has('idle'));
    });

    suite.test('真實日報條目帶模板 id、keyed 文字取 zh-TW 句子', () => {
        const news = generateDailyNews([{ type: 'GACHA_FAIL', at: NOW - 1000 }], ROSTER, NOW, seq([0, 0.2, 0.2]), { pool: NEWS_POOL, season: 'winter' });
        assert.equals(1, news.length);
        const item = news[0];
        assert.isTrue(typeof item.templateId === 'string' && item.templateId !== '', '應帶模板 id');
        assert.equals(newsTemplateKey(item.templateId as string, 'ACTION'), item.actionKey ?? '');
        assert.equals(newsTemplateText(item.templateId as string, 'ACTION').length > 0, true);
    });

    suite.test('舊呼叫端（不傳句型池）仍走舊句型，不帶模板 id', () => {
        const news = generateDailyNews([{ type: 'GACHA_FAIL', at: NOW - 1000 }], ROSTER, NOW, seq([0.5]));
        for (const n of news) assert.equals(undefined, n.templateId);
    });

    suite.test('狀態正規化保留模板 id 與最近記錄，舊存檔沒有該欄', () => {
        const state: DailyNewsState = { lastGeneratedDay: '2026-10-28', lastLoginMs: NOW, news: [], recentTemplateIds: ['C01', 'G02'] };
        const again = refreshDailyNews(state, [], ROSTER, NOW + 3600_000, seq([0.5]));
        assert.equals('C01,G02', (again.recentTemplateIds ?? []).join(','));
    });

    // 讓 NewsTemplate 型別在測試中被引用（避免未使用警告）
    void filterNewsTemplates;
    return suite;
}

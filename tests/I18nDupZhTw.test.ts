// @spec-source → PROG-2-12157：新 key 的 zhTW 與現有 key 相同 → 警告（common.* 為通用詞正本）
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const dup = require('../tools_node/i18n-dup-zhtw-check') as {
    findNewDuplicates: (b: Record<string, string>, c: Record<string, string>) => Array<{ key: string; existing: string[] }>;
    run: () => { skipped: boolean; warnings: string[] };
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

export function createI18nDupZhTwSuite(): TestSuite {
    const suite = new TestSuite('I18nDupZhTw (新 key 重複中文警告 PROG-2-12157)');

    suite.test('新 key 與現有 key 同 zhTW → 警告；common.* 與非重複不警告', () => {
        const base = { 'ui.cancel': '取消' };
        const cur = { 'ui.cancel': '取消', 'x.cancel': '取消', 'common.cancel': '取消', 'x.other': '別的' };
        const r = dup.findNewDuplicates(base, cur);
        assert.equals(1, r.length);
        assert.equals('x.cancel', r[0].key);
        assert.isTrue(r[0].existing.indexOf('ui.cancel') >= 0);
    });

    suite.test('既有 key（base 已有）即使重複也不警告', () => {
        const base = { 'a.x': '關閉', 'b.x': '關閉' };
        assert.lengthEquals(0, dup.findNewDuplicates(base, { ...base }));
    });

    suite.test('版內執行不丟例外（警告只印出，不失敗）', () => {
        const r = dup.run();
        r.warnings.forEach((w) => console.warn(w));
        assert.isTrue(Array.isArray(r.warnings));
    });

    suite.test('common 分片：四語系鍵一致、鍵皆為 common.*、且已投影進四個大檔', () => {
        const dir = path.join(__dirname, '..', 'i18n-src');
        const locales = ['zh-TW', 'zh-CN', 'en', 'ja'];
        const base = JSON.parse(fs.readFileSync(path.join(dir, 'common.zh-TW.json'), 'utf8')) as Record<string, string>;
        assert.isTrue(Object.keys(base).length >= 8, 'common 至少 8 個通用詞');
        for (const k of Object.keys(base)) assert.isTrue(k.startsWith('common.'), `${k} 必須是 common.*`);
        for (const l of locales) {
            const s = JSON.parse(fs.readFileSync(path.join(dir, `common.${l}.json`), 'utf8')) as Record<string, string>;
            assert.equals(Object.keys(base).join(','), Object.keys(s).join(','));
            const big = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/i18n', `${l}.json`), 'utf8')) as Record<string, string>;
            for (const k of Object.keys(s)) assert.equals(s[k], big[k], `${l}:${k} 大檔投影`);
        }
    });

    return suite;
}

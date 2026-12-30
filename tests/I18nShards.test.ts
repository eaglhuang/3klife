// @spec-source → PROG-2-12143：i18n 分片為權威、四個大檔為投影
/**
 * I18nShards.test.ts
 *
 * 1. 版內 i18n-src 分片與四個大檔零漂移（改了大檔裡分片擁有的鍵、卻沒改分片，這裡會紅）。
 * 2. 投影器行為：偵測值漂移／缺鍵、--write 修復、只動分片擁有的行、插入不破壞 JSON。
 */
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const os = require('os') as typeof import('os');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const shards = require('../tools_node/i18n-shards') as {
    LOCALES: string[];
    run: (o?: { i18nDir?: string; shardDir?: string; write?: boolean }) => {
        ok: boolean; problems: string[]; drift: Record<string, Array<{ key: string; kind: string }>>; shardNames: string[];
    };
};

function makeFixture(bigText: string, shardObj: Record<string, string>): { i18n: string; src: string } {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-shards-'));
    const src = path.join(root, 'src');
    fs.mkdirSync(src);
    for (const l of shards.LOCALES) {
        fs.writeFileSync(path.join(root, `${l}.json`), bigText);
        fs.writeFileSync(path.join(src, `s.${l}.json`), JSON.stringify(shardObj));
    }
    return { i18n: root, src };
}

export function createI18nShardsSuite(): TestSuite {
    const suite = new TestSuite('I18nShards (i18n 分片投影 PROG-2-12143)');

    suite.test('版內分片與四個大檔零漂移、無分片問題', () => {
        const r = shards.run();
        assert.lengthEquals(0, r.problems, r.problems.join('; '));
        const drift = shards.LOCALES.flatMap((l) => r.drift[l].map((d) => `${l}:${d.key}`));
        assert.lengthEquals(0, drift, `drift: ${drift.slice(0, 5).join(', ')}`);
        assert.isTrue(r.shardNames.indexOf('scout') >= 0, 'scout 分片存在');
    });

    suite.test('偵測值漂移與缺鍵；--write 修復且只動分片擁有的行', () => {
        const big = '{\n"a": "1",\n  "s.x": "old",\n  "s.y": "y"\n}\n';
        const fx = makeFixture(big, { 's.x': 'new', 's.y': 'y', 's.z': 'z' });
        const check = shards.run({ i18nDir: fx.i18n, shardDir: fx.src });
        assert.isFalse(check.ok);
        assert.equals('value:s.x,missing:s.z', check.drift.en.map((d) => `${d.kind}:${d.key}`).join(','));
        shards.run({ i18nDir: fx.i18n, shardDir: fx.src, write: true });
        const text = fs.readFileSync(path.join(fx.i18n, 'en.json'), 'utf8');
        assert.equals('{\n"a": "1",\n  "s.x": "new",\n  "s.y": "y",\n  "s.z": "z"\n}\n', text);
        assert.isTrue(shards.run({ i18nDir: fx.i18n, shardDir: fx.src }).ok, '寫入後再檢查應為綠');
    });

    suite.test('分片四語系鍵集合不一致或鍵被兩個分片擁有 → 回報問題', () => {
        const fx = makeFixture('{\n  "s.x": "1"\n}\n', { 's.x': '1' });
        fs.writeFileSync(path.join(fx.src, 's.en.json'), JSON.stringify({ 's.x': '1', 's.extra': 'e' }));
        for (const l of shards.LOCALES) fs.writeFileSync(path.join(fx.src, `u.${l}.json`), JSON.stringify({ 's.x': '1' }));
        const r = shards.run({ i18nDir: fx.i18n, shardDir: fx.src });
        assert.isFalse(r.ok);
        assert.isTrue(r.problems.some((p) => p.includes('key only in en')), 'key only in en');
        assert.isTrue(r.problems.some((p) => p.includes('owned by two shards')), 'two shards');
    });

    return suite;
}

// 守門：翻譯呼叫的字面鍵若四語缺、且呼叫端無繁中後備字，只允許現況基準內的缺鍵（不准新增）。
// 掃描與基準更新方式見 tools_node/check-i18n-missing-keys.js（--write-baseline 重寫基準）。
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const guard = require('../tools_node/check-i18n-missing-keys') as {
    collectCalls: (dir: string) => unknown[];
    scan: () => Array<{ key: string; file: string; line: number; missingLocales: string[]; group: string }>;
    baselineId: (e: { key: string; file: string }) => string;
    readBaseline: () => Set<string>;
    newMissing: (entries: Array<{ key: string; file: string }>, baseline: Set<string>) => Array<{ key: string; file: string; line: number; missingLocales: string[] }>;
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const os = require('os') as typeof import('os');

export function createI18nMissingKeysSuite(): TestSuite {
    const suite = new TestSuite('I18nMissingKeys (翻譯呼叫缺鍵守門，只擋新增)');

    suite.test('前綴包裝函式：依定義推前綴；樣板字串與動態鍵不誤判；後備字參數算已有後備', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-prefix-'));
        try {
            fs.writeFileSync(path.join(dir, 'Wrap.ts'), [
                "const K = 'ui.fixture.ns.';",
                'const t = (key: string, ...args: string[]) => academyTextOf(lookup, K + key, ...args);',
                "function a() { return t('only.here'); }",
                "function b() { return _tr('no.fallback', '有後備'); }",
                'function c(n: string) { return t(`dyn.${n}`); }',
                "const other = (k: string) => show(`ui.other.${k}`);",
                "function d() { return other('x'); }",
            ].join('\n'), 'utf8');
            const calls = guard.collectCalls(dir) as Array<{ key: string; candidates: string[]; hasFallback: boolean }>;
            const byRaw = (raw: string) => calls.find((c) => c.candidates[0] === raw);
            const here = byRaw('only.here');
            assert.isTrue(!!here, 'only.here 應被掃到');
            assert.isTrue(here!.candidates.indexOf('ui.fixture.ns.only.here') >= 0, '應推出 K 前綴');
            assert.isFalse(here!.hasFallback, 't 無中文第二參數，不算後備');
            const tr = byRaw('no.fallback');
            assert.isTrue(!!tr && tr.hasFallback, '_tr 第二參數為非空字面量即後備');
            assert.isTrue(!calls.some((c) => c.candidates[0].indexOf('dyn') >= 0), '樣板動態鍵應跳過');
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    suite.test('基準檔存在且可讀', () => {
        const baseline = guard.readBaseline();
        assert.isTrue(baseline.size > 0, '基準檔應有現況缺鍵');
    });

    suite.test('戰場／出征編制／虎符相關的翻譯鍵不得缺四語或缺後備字', () => {
        const hit = guard.scan().filter((e) => e.group === 'battle');
        assert.equals(0, hit.length, hit.map((e) => `${e.key} ${e.file}:${e.line}`).join('; '));
    });

    suite.test('不得新增缺鍵（對照基準檔，行號漂移不計）', () => {
        const baseline = guard.readBaseline();
        const added = guard.newMissing(guard.scan(), baseline);
        assert.equals(
            0,
            added.length,
            '新增缺鍵（請補四語或呼叫端後備字）：' + added.map((e) => `${e.key} ${e.file}:${e.line} [${e.missingLocales.join(',')}]`).join('; '),
        );
    });

    return suite;
}

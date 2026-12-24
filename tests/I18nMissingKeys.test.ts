// 守門：翻譯呼叫的字面鍵若四語缺、且呼叫端無繁中後備字，只允許現況基準內的缺鍵（不准新增）。
// 掃描與基準更新方式見 tools_node/check-i18n-missing-keys.js（--write-baseline 重寫基準）。
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const guard = require('../tools_node/check-i18n-missing-keys') as {
    scan: () => Array<{ key: string; file: string; line: number; missingLocales: string[]; group: string }>;
    baselineId: (e: { key: string; file: string }) => string;
    readBaseline: () => Set<string>;
    newMissing: (entries: Array<{ key: string; file: string }>, baseline: Set<string>) => Array<{ key: string; file: string; line: number; missingLocales: string[] }>;
};

export function createI18nMissingKeysSuite(): TestSuite {
    const suite = new TestSuite('I18nMissingKeys (翻譯呼叫缺鍵守門，只擋新增)');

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

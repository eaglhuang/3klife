/**
 * HardcodedRoster1230a.test.ts — 名冊與武將詳情寫死中文（PROG-hardcoded-roster-1230a）：申請檔與程式後備一致、佔位符對得上、譯文鍵與申請檔相同
 */
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.join(__dirname, '..');
const TASK = 'PROG-hardcoded-roster-1230a';
const SOURCES = [
  'assets/scripts/ui/components/general-detail/GeneralDetailFormatters.ts',
  'assets/scripts/ui/components/general-detail/GeneralDetailSkillsChild.ts',
  'assets/scripts/ui/components/general-detail/GeneralDetailStatsChild.ts',
  'assets/scripts/ui/components/general-detail/GeneralDetailBloodlineChild.ts',
  'assets/scripts/ui/components/general-detail/GeneralDetailOverviewVisuals.ts',
  'assets/scripts/ui/components/character-ds3/GeneralDetailChromePresenter.ts',
  'assets/scripts/ui/components/GeneralDetailOverviewMapper.ts',
  'assets/scripts/ui/components/GeneralListComposite.ts',
];
const LOCALES = ['zh-CN', 'en', 'ja'];

function readJson(file: string): { requests?: Array<{ key: string; zhTW: string }>; translations?: Record<string, Record<string, string>> } {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function placeholdersOf(text: string): string {
    return (text.match(/\{\d+\}/g) ?? []).slice().sort().join(',');
}

export function createHardcodedRoster1230aSuite(): TestSuite {
    const suite = new TestSuite('HardcodedRoster1230a (名冊與武將詳情寫死中文 PROG-hardcoded-roster-1230a)');
    const req = readJson(path.join(ROOT, 'i18n-requests', `${TASK}.json`));
    const side = readJson(path.join(ROOT, 'i18n-requests', `${TASK}.translations.json`));
    const rows = req.requests ?? [];
    const src = SOURCES.map((p) => fs.readFileSync(path.join(ROOT, p), 'utf8') as string).join('\n');

    suite.test('申請檔中文與程式後備一致：每句原文都原樣寫在對應程式檔的後備字裡', () => {
        assert.isTrue(rows.length > 0, '申請檔沒有任何列');
        for (const r of rows) {
            assert.isTrue(src.includes(`'${r.zhTW}'`), `${r.key} 的中文原文不在程式後備裡：${r.zhTW}`);
        }
    });

    suite.test('每個鍵都有用到：鍵名或動態鍵前綴出現在程式裡', () => {
        for (const r of rows) {
            const prefix = r.key.slice(0, r.key.lastIndexOf('.') + 1);
            assert.isTrue(src.includes(r.key) || src.includes(prefix), `程式裡找不到 ${r.key}`);
        }
    });

    suite.test('佔位符對得上：中文與三語的 {0}{1}… 集合相同', () => {
        for (const r of rows) {
            const want = placeholdersOf(r.zhTW);
            for (const l of LOCALES) {
                const text = side.translations?.[l]?.[r.key] ?? '';
                assert.equals(want, placeholdersOf(text), `${r.key} ${l} 佔位符不同：${text}`);
            }
        }
    });

    suite.test('譯文檔與申請檔同鍵：三語各一份、不多不少', () => {
        const keys = rows.map((r) => r.key).sort().join('|');
        for (const l of LOCALES) {
            const got = Object.keys(side.translations?.[l] ?? {}).sort().join('|');
            assert.equals(keys, got, `${l} 的鍵與申請檔不同`);
        }
    });

    return suite;
}

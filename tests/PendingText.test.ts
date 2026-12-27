/**
 * PendingText — 含「待寫」的翻譯與內建中文不顯示；打包檢查會失敗
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { I18nSystem } from '../assets/scripts/core/systems/I18nSystem';
import { isPendingText, PENDING_TEXT_PATTERN } from '../assets/scripts/core/systems/LocaleFallback';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const gate = require('../tools_node/check-pending-text.js');

function system(locale: string, tables: Record<string, Record<string, string>>): I18nSystem {
    const i18n = new I18nSystem();
    (i18n as any)._locale = locale;
    for (const [name, strings] of Object.entries(tables)) (i18n as any).cache.set(name, { strings, fonts: {} });
    return i18n;
}

export function createPendingTextSuite(): TestSuite {
    const suite = new TestSuite('PendingText (待寫文字不顯示、打包擋下)');

    suite.test('判定：待寫／待写算佔位，「待寫回」不算', () => {
        assert.isTrue(isPendingText('劇情文字待寫'));
        assert.isTrue(isPendingText('剧情文字待写'));
        assert.isFalse(isPendingText('結業因子：已抽出，待寫回'));
    });

    suite.test('翻譯表是待寫：t 回空字串不露鍵名；tr 改用已寫好的原文', () => {
        const i18n = system('zh-TW', { 'zh-TW': { a: '劇情文字待寫' } });
        assert.equals('', i18n.t('a'));
        assert.equals('', i18n.tr('a', ''));
        assert.equals('', i18n.tr('a', '（文字待寫）'));
        assert.equals('定稿', i18n.tr('a', '定稿'));
        assert.isFalse(i18n.hasOwn('a'));
    });

    suite.test('任何語系的待寫都不顯示；回退鏈上有寫好的就用它', () => {
        const i18n = system('en', { en: { a: 'x 待寫', b: '待寫' }, 'zh-TW': { a: '寫好了' } });
        assert.equals('寫好了', i18n.t('a'));
        assert.equals('', i18n.t('b'));
    });

    suite.test('內建中文退路是待寫、引用到待寫字串：整句不顯示', () => {
        const i18n = system('zh-TW', { 'zh-TW': { ref: '前半{@gap}後半', gap: '待寫' } });
        assert.equals('', i18n.tr('no.such', '劇情文字待寫'));
        assert.equals('', i18n.t('ref'));
    });

    suite.test('缺字的既有契約不變；原文給空字串就什麼都不顯示', () => {
        const i18n = system('zh-TW', { 'zh-TW': {} });
        assert.equals('no.such', i18n.t('no.such'));
        assert.equals('', i18n.tr('no.such', ''));
    });

    suite.test('打包檢查：翻譯表、申請、程式退路含待寫就列出；註解與說明欄不算', () => {
        assert.equals(PENDING_TEXT_PATTERN.source, gate.PENDING_TEXT_PATTERN.source);
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pending-'));
        const write = (file: string, text: string): void => {
            fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
            fs.writeFileSync(path.join(root, file), text);
        };
        try {
            write('assets/resources/i18n/en.json', JSON.stringify({ 'k.en': '待寫', 'k.ok': '待寫回' }));
            write('i18n-requests/a.json', JSON.stringify({ requests: [{ key: 'k.req', zhTW: '待寫', note: '待寫' }, { key: 'k.done', zhTW: '好', note: '原本待寫' }] }));
            write('assets/scripts/a.ts', "// 待寫\nexport const a = (n: string) => `（${n} 文字待寫）`;\n");
            const hits = gate.findPendingText(root) as { key: string }[];
            assert.equals('k.en,k.req,第 2 行', hits.map((h) => h.key).join());
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    suite.test('打包流程接上檢查', () => {
        const read = (file: string): string => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
        assert.isTrue(read('tools_node/release-web-build.js').includes('    runPendingTextGate(ctx);'));
        assert.isTrue(read('tools_node/build-web.js').includes("require('./check-pending-text.js')"));
    });

    return suite;
}

/**
 * 導覽語系鍵都有對應文字（新手報告舊 8）：資料檔與程式裡引用的 academy.guide.* / academy.onboard.* 鍵，
 * 四個語系（主檔加分檔）都查得到，不會在畫面上露出原始鍵名。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const ROOT = path.resolve(__dirname, '..');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];

function readJson(p: string): Record<string, string> {
    return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) as Record<string, string> : {};
}

function messagesOf(locale: string): Record<string, string> {
    const dir = path.join(ROOT, 'assets/resources/i18n');
    const merged = { ...readJson(path.join(dir, `${locale}.json`)) };
    const parts = path.join(dir, 'parts');
    for (const f of fs.readdirSync(parts)) if (f.endsWith(`.${locale}.json`)) Object.assign(merged, readJson(path.join(parts, f)));
    return merged;
}

function filesUnder(dir: string, exts: string[]): string[] {
    const out: string[] = [];
    for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) out.push(...filesUnder(full, exts));
        else if (exts.some((e) => name.endsWith(e)) && /academy/i.test(name)) out.push(full);
    }
    return out;
}

export function createAcademyGuideKeyExistSuite(): TestSuite {
    const suite = new TestSuite('AcademyGuideKeyExist (導覽語系鍵齊全)');

    suite.test('資料檔與程式引用的 academy.guide.* / academy.onboard.* 鍵，四語系都有文字', () => {
        const files = [
            ...filesUnder(path.join(ROOT, 'assets/resources/data'), ['.json']),
            ...filesUnder(path.join(ROOT, 'assets/scripts'), ['.ts']),
        ];
        const keys = new Set<string>();
        for (const f of files) {
            const text = fs.readFileSync(f, 'utf8');
            for (const m of text.matchAll(/['"`](academy\.(?:guide|onboard)\.[A-Za-z0-9_.]+)['"`]/g)) keys.add(m[1]);
        }
        assert.isTrue(keys.size >= 9, `至少抓到 9 個鍵，實際 ${keys.size}`);
        const missing: string[] = [];
        for (const locale of LOCALES) {
            const messages = messagesOf(locale);
            for (const key of keys) if (!messages[key]) missing.push(`${locale}:${key}`);
        }
        assert.equals('', missing.join(', '));
    });

    return suite;
}

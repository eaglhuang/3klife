// @spec-source → PROG-2-12156：i18n 翻譯申請檔格式與驗證器
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const os = require('os') as typeof import('os');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const chk = require('../tools_node/i18n-requests-check') as {
    checkRequests: (o?: { root?: string; requestsDir?: string }) => { errors: string[]; warnings: string[]; count: number };
    textWidth: (t: string) => number;
};

const ROOT = path.join(__dirname, '..');
function fixture(files: Record<string, unknown>): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-req-'));
    for (const [n, v] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), JSON.stringify(v));
    return dir;
}
const good = { key: 'zz.test.newKey', zhTW: '測試文字', screen: 'zz', maxWidth: 8, note: 'n' };

export function createI18nRequestsSuite(): TestSuite {
    const suite = new TestSuite('I18nRequests (翻譯申請檔 PROG-2-12156)');

    suite.test('版內 i18n-requests 全部合法', () => {
        const r = chk.checkRequests();
        assert.lengthEquals(0, r.errors, r.errors.join('; '));
    });

    suite.test('寬度計算：中文 1、英數 0.5、{0} 算 1', () => {
        assert.equals(4, chk.textWidth('測試文字'));
        assert.equals(2, chk.textWidth('abcd'));
        assert.equals(4, chk.textWidth('受到{0}傷'));
    });

    suite.test('合法申請通過；缺欄位、壞 key、超寬、重複 key 皆報錯', () => {
        let r = chk.checkRequests({ root: ROOT, requestsDir: fixture({ 'a.json': { task: 'T', requests: [good] } }) });
        assert.lengthEquals(0, r.errors, r.errors.join('; '));
        r = chk.checkRequests({ root: ROOT, requestsDir: fixture({ 'a.json': { task: 'T', requests: [{ ...good, note: '' }] } }) });
        assert.isTrue(r.errors.some((e) => e.includes('"note"')));
        r = chk.checkRequests({ root: ROOT, requestsDir: fixture({ 'a.json': { task: 'T', requests: [{ ...good, key: 'nodot' }] } }) });
        assert.isTrue(r.errors.some((e) => e.includes('must look like')));
        r = chk.checkRequests({ root: ROOT, requestsDir: fixture({ 'a.json': { task: 'T', requests: [{ ...good, maxWidth: 2 }] } }) });
        assert.isTrue(r.errors.some((e) => e.includes('exceeds maxWidth')));
        r = chk.checkRequests({ root: ROOT, requestsDir: fixture({ 'a.json': { task: 'T', requests: [good] }, 'b.json': { task: 'U', requests: [{ ...good, zhTW: '另一個' }] } }) });
        assert.isTrue(r.errors.some((e) => e.includes('also requested in')));
    });

    suite.test('key 已存在 → 報錯；zhTW 與現有 key 完全相同 → 只警告', () => {
        const zh = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n/zh-TW.json'), 'utf8')) as Record<string, string>;
        const [k, v] = Object.entries(zh).find(([, t]) => typeof t === 'string' && t.length >= 2 && t.length <= 6 && !t.includes('{')) as [string, string];
        let r = chk.checkRequests({ root: ROOT, requestsDir: fixture({ 'a.json': { task: 'T', requests: [{ ...good, key: k }] } }) });
        assert.isTrue(r.errors.some((e) => e.includes('already exists')));
        r = chk.checkRequests({ root: ROOT, requestsDir: fixture({ 'a.json': { task: 'T', requests: [{ ...good, zhTW: v, maxWidth: 20 }] } }) });
        assert.lengthEquals(0, r.errors, r.errors.join('; '));
        assert.isTrue(r.warnings.some((w) => w.includes('identical to existing key')));
    });

    return suite;
}

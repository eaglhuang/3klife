/**
 * ClientNoServerSecrets.test.ts — 客戶端沒有任何伺服器金鑰（PROG-2-11666，TC-SRV-AUTH-08）
 *
 * 存取權杖用 HS256，金鑰只在 Worker secret（JWT_SIGNING_KEY）。客戶端原始碼（assets/scripts）不得有：
 * - 簽章用的 HMAC 呼叫（createHmac、HmacSHA256、subtle.sign 搭 HMAC）；
 * - 伺服器祕密的名稱（JWT_SIGNING_KEY、ECPAY 的 HashKey／HashIV、NPC_BRAIN_TOKEN、ADMIN_TOKEN）；
 * - 看起來像金鑰的長字串常數（名稱含 secret／hmac／signingKey，值 24 字以上）。
 * 掃描器另用沙盒驗證抓得到故意放進去的金鑰。
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const CLIENT_ROOT = path.resolve(__dirname, '..', 'assets', 'scripts');

const RULES: Array<{ id: string; re: RegExp }> = [
    { id: 'hmac-call', re: /\bcreateHmac\s*\(|\bHmacSHA(?:1|256|512)\b|name\s*:\s*['"]HMAC['"]/ },
    { id: 'server-secret-name', re: /\b(?:JWT_SIGNING_KEY(?:_PREV)?|ECPAY_HASH_KEY|ECPAY_HASH_IV|HashKey|HashIV|NPC_BRAIN_TOKEN|ADMIN_TOKEN)\b/ },
    {
        id: 'secret-literal',
        re: /\b[A-Za-z_]*(?:secret|hmac|signingKey|signing_key|privateKey|private_key)[A-Za-z_]*\s*[:=]\s*['"`][A-Za-z0-9+/=_-]{24,}['"`]/i,
    },
];

export interface SecretHit {
    file: string;
    line: number;
    rule: string;
}

function walk(dir: string, out: string[]): void {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(abs, out);
        else if (/\.(ts|js)$/.test(ent.name) && !ent.name.endsWith('.d.ts')) out.push(abs);
    }
}

export function scanForServerSecrets(root: string): SecretHit[] {
    const files: string[] = [];
    if (fs.existsSync(root)) walk(root, files);
    const hits: SecretHit[] = [];
    for (const file of files) {
        const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
        lines.forEach((text, i) => {
            const code = text.replace(/\/\/.*$/, '');
            for (const r of RULES) if (r.re.test(code)) hits.push({ file: path.relative(root, file), line: i + 1, rule: r.id });
        });
    }
    return hits;
}

export function createClientNoServerSecretsSuite(): TestSuite {
    const suite = new TestSuite('ClientNoServerSecrets (客戶端沒有伺服器金鑰 PROG-2-11666)');

    suite.test('TC-SRV-AUTH-08 客戶端原始碼找不到 HMAC 金鑰或簽章呼叫', () => {
        const hits = scanForServerSecrets(CLIENT_ROOT);
        assert.isTrue(fs.existsSync(CLIENT_ROOT), '找不到 assets/scripts');
        assert.equals(0, hits.length, `客戶端不得有伺服器金鑰：${hits.map(h => `${h.file}:${h.line}(${h.rule})`).join(', ')}`);
    });

    suite.test('掃描器抓得到故意放進去的金鑰與 HMAC 呼叫', () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'client-secrets-'));
        fs.writeFileSync(path.join(root, 'a.ts'), "const jwtSecret = 'abcdefghijklmnopqrstuvwxyz012345';\n", 'utf8');
        fs.writeFileSync(path.join(root, 'b.ts'), "import { createHmac } from 'crypto';\nconst h = createHmac('sha256', k);\n", 'utf8');
        fs.writeFileSync(path.join(root, 'c.ts'), 'const k = env.JWT_SIGNING_KEY;\n// JWT_SIGNING_KEY 只在註解裡不算\n', 'utf8');
        const rules = scanForServerSecrets(root).map(h => `${h.file}:${h.rule}`).sort();
        assert.equals('a.ts:secret-literal|b.ts:hmac-call|c.ts:server-secret-name', rules.join('|'));
    });

    return suite;
}

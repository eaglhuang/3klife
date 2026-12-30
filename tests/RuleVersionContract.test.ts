/**
 * RuleVersionContract.test.ts — 共用規則版本 ruleVer 契約（PROG-2-11861，doc_spec_1609 §3.1）
 *
 * 鎖住：
 * 1. 伺服器重演範圍的程式（localserver＋shared）一改，RULE_VER 沒有遞增就失敗。
 * 2. 只改註解或排版不算改規則。
 * 3. 伺服器裁決：保留範圍內重演、太舊改夾制（E707）、比伺服器新留在 outbox（E708）。
 * 4. CommandRecord 必須帶 ruleVer。
 */
import { assert, TestSuite } from './TestRunner';
import { decideRuleVer, keptRuleVers, RULE_VER, RULE_VER_KEEP } from '../assets/scripts/shared/api/RuleVersion';
import type { CommandRecord } from '../assets/scripts/shared/api/ServerProtocol';

interface FingerprintTool {
    checkLock(): string | null;
    evaluateLock(current: { fingerprint: string; ruleVer: number; fileCount: number }, lock: { fingerprint: string; ruleVer: number }): string | null;
    tokenDigest(text: string): string;
    readRuleVer(): number;
}

function tool(): FingerprintTool {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('../tools_node/rule-ver-fingerprint.js') as FingerprintTool;
}

export function createRuleVersionContractSuite(): TestSuite {
    const suite = new TestSuite('RuleVersionContract (ruleVer 遞增契約 PROG-2-11861)');

    suite.test('目前的共用規則指紋與 RULE_VER 和 lock 一致（改規則忘了遞增會在這裡失敗）', () => {
        const err = tool().checkLock();
        assert.isTrue(err === null, err ?? '');
    });

    suite.test('RuleVersion.ts 的 RULE_VER 與工具讀到的相同', () => {
        assert.equals(RULE_VER, tool().readRuleVer());
    });

    suite.test('指紋變了但 RULE_VER 沒變 → 失敗；遞增後未更新 lock → 失敗；倒退 → 失敗', () => {
        const t = tool();
        const lock = { fingerprint: 'aaa', ruleVer: 3 };
        assert.isTrue(t.evaluateLock({ fingerprint: 'aaa', ruleVer: 3, fileCount: 1 }, lock) === null, '相同應通過');
        const changed = t.evaluateLock({ fingerprint: 'bbb', ruleVer: 3, fileCount: 1 }, lock);
        assert.isTrue(changed !== null && changed.includes('RULE_VER 加 1'), `應要求遞增：${changed}`);
        assert.isTrue(t.evaluateLock({ fingerprint: 'bbb', ruleVer: 4, fileCount: 1 }, lock) !== null, '遞增但未 --write 應失敗');
        assert.isTrue(t.evaluateLock({ fingerprint: 'aaa', ruleVer: 2, fileCount: 1 }, lock) !== null, '倒退應失敗');
    });

    suite.test('只改註解與空白不影響指紋；改邏輯會影響', () => {
        const t = tool();
        const a = t.tokenDigest('export function f(x: number) { return x + 1; }');
        const b = t.tokenDigest('// 說明\nexport function f(x: number) {\n    /* 加一 */ return x + 1;\n}\n');
        const c = t.tokenDigest('export function f(x: number) { return x + 2; }');
        assert.equals(a, b);
        assert.notEquals(a, c);
    });

    suite.test('伺服器裁決：保留範圍內重演、超出改夾制 E707、比伺服器新延後 E708、非法值夾制', () => {
        const kept = keptRuleVers(5);
        assert.equals(RULE_VER_KEEP, kept.length);
        assert.equals('5,4,3', kept.join(','));
        assert.equals('replay', decideRuleVer(4, 5, kept).mode);
        const old = decideRuleVer(2, 5, kept);
        assert.isTrue(old.mode === 'clamp' && old.reason === 'E707', JSON.stringify(old));
        const ahead = decideRuleVer(6, 5, kept);
        assert.isTrue(ahead.mode === 'defer' && ahead.reason === 'E708', JSON.stringify(ahead));
        assert.equals('clamp', decideRuleVer(0, 5, kept).mode);
        assert.equals('1', keptRuleVers(1).join(','));
    });

    suite.test('CommandRecord 帶 ruleVer（型別層面：缺 ruleVer 編譯失敗）', () => {
        const rec: CommandRecord = { seq: 1, name: 'item.use', args: {}, idemKey: 'k', configVer: 'c-1', ruleVer: RULE_VER, clientTime: 0 };
        assert.equals(RULE_VER, rec.ruleVer);
    });

    return suite;
}

// @spec-source → PROG-2-12160：翻譯分片與投影大檔的權限分工（政策資料表）
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const perm = require('../tools_node/i18n-permission-check') as {
    evaluate: (a: { policy: unknown; manager: boolean; changedShardFiles: string[]; changedKeys: Record<string, string[]>; migratedKeys: Set<string> }) => { errors: string[]; warnings: string[] };
    isManager: (p: unknown, actor: string, branch: string) => boolean;
    run: () => { skipped: boolean; errors: string[]; warnings: string[] };
    loadPolicy: (root: string) => { translationManagers: { actors: string[]; branchPrefixes: string[] } };
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const baseRef = require('../tools_node/i18n-base-ref') as { resolveBaseRef: (root: string, explicit?: string) => string };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const policy = {
    translationManagers: { actors: ['mgr'], branchPrefixes: ['i18n-translation/'] },
    severity: { shardChangedByNonManager: 'warn', migratedKeyChangedInProjectionByNonManager: 'error', unmigratedKeyChangedInProjectionByNonManager: 'allow' },
};

export function createI18nPermissionSuite(): TestSuite {
    const suite = new TestSuite('I18nPermission (翻譯管理員權限分工 PROG-2-12160)');

    suite.test('管理員身分：actor 或分支前綴（皆來自資料表）', () => {
        assert.isTrue(perm.isManager(policy, 'mgr', 'feat/x'));
        assert.isTrue(perm.isManager(policy, 'someone', 'i18n-translation/batch1'));
        assert.isFalse(perm.isManager(policy, 'someone', 'feat/x'));
    });

    suite.test('非管理員：改分片 → 警告；改已投影的鍵 → 錯誤；改未遷移的鍵 → 放行', () => {
        const r = perm.evaluate({ policy, manager: false, changedShardFiles: ['i18n-src/scout.en.json'], changedKeys: { 'assets/resources/i18n/en.json': ['scout.title', 'life.new'] }, migratedKeys: new Set(['scout.title']) });
        assert.lengthEquals(1, r.errors);
        assert.isTrue(r.errors[0].includes('scout.title'));
        assert.isTrue(r.warnings.some((w) => w.includes('shard(s) changed')));
        const ok = perm.evaluate({ policy, manager: false, changedShardFiles: [], changedKeys: { f: ['life.new'] }, migratedKeys: new Set(['scout.title']) });
        assert.lengthEquals(0, ok.errors);
    });

    suite.test('管理員：全部放行；政策可把未遷移鍵改成 error（拆完後）', () => {
        const m = perm.evaluate({ policy, manager: true, changedShardFiles: ['i18n-src/a.en.json'], changedKeys: { f: ['k'] }, migratedKeys: new Set(['k']) });
        assert.lengthEquals(0, m.errors);
        assert.lengthEquals(0, m.warnings);
        const strict = { ...policy, severity: { ...policy.severity, unmigratedKeyChangedInProjectionByNonManager: 'error' } };
        assert.lengthEquals(1, perm.evaluate({ policy: strict, manager: false, changedShardFiles: [], changedKeys: { f: ['life.new'] }, migratedKeys: new Set() }).errors);
    });

    suite.test('版內政策檔可載入；本 PR 對 base 的實際檢查不得有錯誤', () => {
        const p = perm.loadPolicy(path.join(__dirname, '..'));
        assert.isTrue(Array.isArray(p.translationManagers.branchPrefixes));
        const r = perm.run();
        r.warnings.forEach((w) => console.warn(w));
        assert.lengthEquals(0, r.errors, r.errors.join('; '));
    });

    suite.test('比對基準：明確指定優先；否則回傳可用的 git ref 字串（CI 合併提交用 HEAD^1）', () => {
        assert.equals('abc123', baseRef.resolveBaseRef(path.join(__dirname, '..'), 'abc123'));
        assert.isTrue(baseRef.resolveBaseRef(path.join(__dirname, '..')).length > 0);
    });

    return suite;
}

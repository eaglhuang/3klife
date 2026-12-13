// Sparse worktree config guard: tools_node/sparse-worktree.json must never exclude required trees.
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const mod = require('../tools_node/new-sparse-worktree') as { buildPatterns: (c: unknown, minimal?: boolean) => string[] };

const ROOT = path.join(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools_node', 'sparse-worktree.json'), 'utf8'));

export function createSparseWorktreeConfigSuite(): TestSuite {
    const suite = new TestSuite('SparseWorktreeConfig');

    suite.test('default and minimal patterns build', () => {
        for (const minimal of [false, true]) {
            const patterns = mod.buildPatterns(config, minimal);
            assert.equals('/*', patterns[0]);
            assert.isTrue(patterns.length >= 2);
        }
    });

    suite.test('neverExclude trees are protected', () => {
        const never = config.neverExclude as string[];
        for (const required of ['@cocos', '.atm', 'assets', 'tools_node', 'tests', 'docs/ai_atomic_framework']) {
            assert.isTrue(never.includes(required), `neverExclude must keep ${required}`);
        }
        let threw = false;
        try { mod.buildPatterns({ exclude: ['docs/ai_atomic_framework'], neverExclude: never }); } catch { threw = true; }
        assert.isTrue(threw, 'excluding a neverExclude path must throw');
    });

    return suite;
}

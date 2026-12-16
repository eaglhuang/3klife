// @spec-source → PROG-2-12171：舊版 doc-id registry 分片凍結（新 id 一律走一筆一檔）
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const freeze = require('../tools_node/doc-id-legacy-freeze-check') as {
    compareLegacy: (b: Map<string, string>, h: Map<string, string>) => { added: string[]; changed: string[]; removed: string[] };
    run: () => { skipped: boolean; errors: string[]; warnings: string[] };
};

export function createDocIdLegacyFreezeSuite(): TestSuite {
    const suite = new TestSuite('DocIdLegacyFreeze (舊 registry 分片凍結 PROG-2-12171)');

    suite.test('比較：新增／變更／移除分開計；版面調整（相同內容）不算變動', () => {
        const base = new Map([['a', '1'], ['b', '2'], ['c', '3']]);
        const head = new Map([['a', '1'], ['b', '9'], ['d', '4']]);
        const d = freeze.compareLegacy(base, head);
        assert.equals('d', d.added.join(','));
        assert.equals('b', d.changed.join(','));
        assert.equals('c', d.removed.join(','));
        const same = freeze.compareLegacy(base, new Map(base));
        assert.lengthEquals(0, same.added);
        assert.lengthEquals(0, same.changed);
    });

    suite.test('本變更沒有往舊分片新增 doc_id（新增必須走 docs/doc-id-registry-entries 一筆一檔）', () => {
        const r = freeze.run();
        r.warnings.forEach((w) => console.warn(w));
        assert.lengthEquals(0, r.errors, r.errors.join('; '));
    });

    return suite;
}

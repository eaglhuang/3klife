/**
 * HardcodeTextGuard.test.ts — guard against new hard-coded Chinese text in assets/scripts.
 *
 * Baseline: tests/hardcodeText/hardcode-text-baseline.json (file + kind + text -> count, no line numbers).
 *   - New hits (or higher counts) fail. The baseline may only shrink.
 *   - Fixed hits leave the baseline stale, which also fails with a hint to rebuild.
 * Rebuild: npm run test:hardcode-text:rebuild (refuses if the total or any count increases).
 */
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    diffAgainstBaseline, formatEntry, HardcodeEntry, readBaseline, scanHardcodeText, totalCount,
} from './hardcodeText/hardcodeTextScan';

const ROOT = path.resolve(__dirname, '..');
const BASELINE_PATH = path.join(__dirname, 'hardcodeText', 'hardcode-text-baseline.json');
const MAX_LISTED = 20;

function listed(entries: HardcodeEntry[]): string {
    const head = entries.slice(0, MAX_LISTED).map(formatEntry).join('\n  ');
    return entries.length > MAX_LISTED ? `${head}\n  …（共 ${entries.length} 項）` : head;
}

export function createHardcodeTextGuardSuite(): TestSuite {
    const suite = new TestSuite('HardcodeTextGuard');
    let cache: { current: HardcodeEntry[]; baseline: { total: number; entries: HardcodeEntry[] } | null } | null = null;

    const load = () => {
        if (!cache) {
            cache = { current: scanHardcodeText(ROOT), baseline: readBaseline(BASELINE_PATH) };
        }
        return cache;
    };

    suite.test('基準檔存在（缺檔時執行 npm run test:hardcode-text:rebuild -- --init 建立）', () => {
        const { baseline } = load();
        assert.isTrue(baseline !== null, `missing ${BASELINE_PATH}`);
    });

    suite.test('assets/scripts 沒有新增的寫死中文字串（基準只能減不能加）', () => {
        const { current, baseline } = load();
        if (!baseline) throw new Error(`missing ${BASELINE_PATH}`);
        const { added } = diffAgainstBaseline(current, baseline.entries);
        assert.isTrue(
            added.length === 0,
            `新增 ${added.length} 項寫死中文（請改用 I18n key，不要新增基準）：\n  ${listed(added)}`,
        );
    });

    suite.test('基準沒有多餘項（已修掉的字串要從基準移除）', () => {
        const { current, baseline } = load();
        if (!baseline) throw new Error(`missing ${BASELINE_PATH}`);
        const { stale } = diffAgainstBaseline(current, baseline.entries);
        assert.isTrue(
            stale.length === 0,
            `基準有 ${stale.length} 項已不存在，請執行 npm run test:hardcode-text:rebuild 收斂基準：\n  ${listed(stale)}`,
        );
    });

    suite.test('基準總數與內容一致（總數欄位未被手改）', () => {
        const { baseline } = load();
        if (!baseline) throw new Error(`missing ${BASELINE_PATH}`);
        assert.equals(totalCount(baseline.entries), baseline.total);
    });

    return suite;
}

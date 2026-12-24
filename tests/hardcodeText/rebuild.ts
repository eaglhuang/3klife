/**
 * rebuild.ts — rebuilds the hard-coded text baseline (npm run test:hardcode-text:rebuild).
 *
 * Refuses when the total grows, or when any file + kind + text count grows (new hits).
 * Pass --init only to create the baseline the first time.
 */
import * as fs from 'fs';
import * as path from 'path';
import { diffAgainstBaseline, entriesToBaseline, readBaseline, scanHardcodeText, totalCount, formatEntry } from './hardcodeTextScan';

const ROOT = path.resolve(__dirname, '..', '..');
const BASELINE_PATH = path.join(__dirname, 'hardcode-text-baseline.json');

function fail(msg: string): never {
    console.error(`[hardcode-text] ${msg}`);
    process.exit(1);
}

const init = process.argv.includes('--init');
const current = scanHardcodeText(ROOT);
const old = readBaseline(BASELINE_PATH);

if (!old && !init) fail('找不到基準檔；首次建立請加 --init。');

if (old) {
    const { added } = diffAgainstBaseline(current, old.entries);
    const newTotal = totalCount(current);
    if (added.length > 0 || newTotal > old.total) {
        const sample = added.slice(0, 20).map(formatEntry).join('\n  ');
        fail(`拒絕重建：總數 ${old.total} → ${newTotal}，新增 ${added.length} 項。\n  ${sample}\n請改用 I18n key。`);
    }
    console.log(`[hardcode-text] 總數 ${old.total} → ${newTotal}`);
} else {
    console.log(`[hardcode-text] 建立基準，總數 ${totalCount(current)}`);
}

fs.writeFileSync(BASELINE_PATH, JSON.stringify(entriesToBaseline(current), null, 1) + '\n', 'utf8');
console.log(`[hardcode-text] 已寫入 ${path.relative(ROOT, BASELINE_PATH).replace(/\\/g, '/')}`);

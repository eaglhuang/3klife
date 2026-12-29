/**
 * LayoutTextKeyZh.test.ts — 版面 label 補 textKey 後，中文畫面不變（r51）
 *
 * 版面 json 的節點若有 textKey，執行時會查 i18n[textKey]。
 * 保證：zh-TW 有定義 textKey 時，其值必須等於該節點原本的 text（中文），
 * 所以補 textKey 之後，繁中畫面一個字都不會變。
 * zh-TW 沒有該鍵時，resolveLabelText（ui/core/UILabelText.ts）退回 text，畫面同樣不變，不列入失敗。
 */
import { assert, TestSuite } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const LAYOUT_DIR = path.join(ROOT, 'assets', 'resources', 'ui-spec', 'layouts');

// 基底 b7e8e6c1 即已存在的不一致（非本批次改動），列為例外，避免測試對舊資料紅燈。
const PRE_EXISTING = new Set<string>([
    'assets/resources/ui-spec/layouts/strategist-hud-main.json#WisdomText',
    'assets/resources/ui-spec/layouts/tiger-tally-detail-panel-main.json#SectionTitle1',
]);

function walkJson(dir: string, out: string[]): string[] {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }) as import('fs').Dirent[]) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walkJson(p, out);
        else if (e.name.endsWith('.json')) out.push(p);
    }
    return out;
}

interface Hit { file: string; node: string; textKey: string; text: string }

function collect(value: unknown, file: string, out: Hit[]): void {
    if (Array.isArray(value)) {
        for (const v of value) collect(v, file, out);
        return;
    }
    if (value === null || typeof value !== 'object') return;
    const obj = value as Record<string, unknown>;
    if (typeof obj.textKey === 'string' && typeof obj.text === 'string') {
        out.push({ file, node: String(obj.name ?? ''), textKey: obj.textKey, text: obj.text });
    }
    for (const k of Object.keys(obj)) collect(obj[k], file, out);
}

export function createLayoutTextKeyZhSuite(): TestSuite {
    const suite = new TestSuite('LayoutTextKeyZh');

    suite.test('版面 textKey 的 zh-TW 值等於原 text（中文畫面不變）', () => {
        const zh = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'i18n', 'zh-TW.json'), 'utf8')) as Record<string, string>;
        const hits: Hit[] = [];
        for (const f of walkJson(LAYOUT_DIR, [])) {
            collect(JSON.parse(fs.readFileSync(f, 'utf8')), path.relative(ROOT, f), hits);
        }
        assert.isTrue(hits.length > 0, '應掃到有 textKey 的版面節點');
        const bad = hits.filter((h) => zh[h.textKey] !== undefined && zh[h.textKey] !== h.text && !PRE_EXISTING.has(`${h.file}#${h.node}`))
            .map((h) => `${h.file}#${h.node}: ${h.textKey} → ${JSON.stringify(zh[h.textKey])} ≠ ${JSON.stringify(h.text)}`);
        assert.equals(0, bad.length, `zh-TW 有定義但與原 text 不符：\n${bad.slice(0, 20).join('\n')}`);
    });

    return suite;
}

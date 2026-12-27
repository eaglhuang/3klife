// @spec-source → 總PM 擋關：i18n-requests 的鍵與語系檔要一致，避免打包時漏合
//
// 規則：
//   - 範圍：i18n-requests/*.json（排除 _ 開頭、*.translations.json、schema）。
//   - 同一鍵出現在多個申請檔時，只看「最新」那一筆：依該檔最後一次 git 提交時間（大者較新）；
//     同時間則檔名字典序較後者較新；尚未提交的檔視為最新。例：1228 檔蓋過 1227 檔。
//   - 語系值以 runtime 合併後的結果為準：總檔 assets/resources/i18n/<locale>.json 優先，
//     其後 parts/index.json 列出的分檔依序補缺（與 I18nPartsMerge.ts / i18n-parts-util.js 相同）。
//   - zh-TW：值必須與最新申請的 zhTW 完全相同（缺鍵或不同都算失敗）。
//   - zh-CN / en / ja：只檢查鍵存在（不比對值）。
//
// 執行方式（1229 起）：
//   - 一般 `npm test` 只跑 pickNewest 單測；兩組「語系比對」預設略過（語系未合併時會失敗，不擋日常測試）。
//   - 打包前設 I18N_SYNC_GATE=1 才執行語系比對，例：
//       I18N_SYNC_GATE=1 npm test
//     打包指令：待總PM 指定（tools_node/build-web.js 未引用本檔）。
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const cp = require('child_process') as typeof import('child_process');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const parts = require('../tools_node/i18n-parts-util') as {
    mergeLocaleStrings: (i18nDir: string, locale: string, baseStrings: Record<string, string>) => Record<string, string>;
};

const ROOT = path.join(__dirname, '..');
const REQ_DIR = path.join(ROOT, 'i18n-requests');
const I18N_DIR = path.join(ROOT, 'assets', 'resources', 'i18n');
const OTHER_LOCALES = ['zh-CN', 'en', 'ja'];

export interface SyncReqRow {
    file: string;
    key: string;
    zhTW: string;
    /** 該檔最後提交時間（秒）；未提交＝Number.MAX_SAFE_INTEGER（視為最新） */
    time: number;
}

/** 同鍵取最新：依 (time, file) 排序後，後者覆蓋前者。 */
export function pickNewest(rows: SyncReqRow[]): Map<string, SyncReqRow> {
    const sorted = rows.slice().sort((a, b) => (a.time - b.time) || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
    const win = new Map<string, SyncReqRow>();
    for (const r of sorted) win.set(r.key, r);
    return win;
}

function isRequestFile(f: string): boolean {
    return f.endsWith('.json') && !f.startsWith('_') && !f.endsWith('.translations.json') && f !== 'i18n-request.schema.json';
}

/** 每個申請檔的最後提交時間。git 不可用時回傳空表（全部以檔名排序）。 */
function requestFileTimes(): Map<string, number> {
    const times = new Map<string, number>();
    let out = '';
    try {
        out = cp.execSync('git log --format=__%ct --name-only -- i18n-requests', {
            cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
        });
    } catch {
        return times;
    }
    let cur = 0;
    for (const line of out.split('\n')) {
        const t = line.trim();
        if (!t) continue;
        if (t.startsWith('__')) { cur = Number(t.slice(2)); continue; }
        if (!times.has(t)) times.set(t, cur); // log 由新到舊，第一次出現即最後提交
    }
    return times;
}

function loadRequestRows(): SyncReqRow[] {
    const times = requestFileTimes();
    const rows: SyncReqRow[] = [];
    for (const f of fs.readdirSync(REQ_DIR).sort()) {
        if (!isRequestFile(f)) continue;
        const rel = `i18n-requests/${f}`;
        const time = times.has(rel) ? (times.get(rel) as number) : Number.MAX_SAFE_INTEGER;
        const doc = JSON.parse(fs.readFileSync(path.join(REQ_DIR, f), 'utf8')) as { requests?: { key?: unknown; zhTW?: unknown }[] };
        for (const r of doc.requests || []) {
            if (!r || typeof r.key !== 'string' || typeof r.zhTW !== 'string') continue; // 格式錯誤由 i18n-requests-check 負責
            rows.push({ file: f, key: r.key, zhTW: r.zhTW, time });
        }
    }
    return rows;
}

function loadMergedLocale(locale: string): Record<string, string> {
    const base = JSON.parse(fs.readFileSync(path.join(I18N_DIR, `${locale}.json`), 'utf8')) as Record<string, string>;
    return parts.mergeLocaleStrings(I18N_DIR, locale, base);
}

/** 回傳 zh-TW 值不符的清單與四語缺鍵清單（僅最新申請）。 */
export function collectSyncProblems(): { zhMismatch: string[]; otherMissing: string[]; total: number } {
    const win = pickNewest(loadRequestRows());
    const zh = loadMergedLocale('zh-TW');
    const others = Object.fromEntries(OTHER_LOCALES.map((l) => [l, loadMergedLocale(l)])) as Record<string, Record<string, string>>;
    const zhMismatch: string[] = [];
    const otherMissing: string[] = [];
    for (const [key, r] of win) {
        const have = zh[key];
        if (have === undefined) zhMismatch.push(`${key} [${r.file}] 缺鍵（申請: ${r.zhTW}）`);
        else if (have !== r.zhTW) zhMismatch.push(`${key} [${r.file}] 申請: ${r.zhTW} ／ 語系: ${have}`);
        for (const l of OTHER_LOCALES) {
            if (others[l][key] === undefined) otherMissing.push(`${key} [${r.file}] ${l} 缺鍵`);
        }
    }
    return { zhMismatch, otherMissing, total: win.size };
}

function head(lines: string[], n = 30): string {
    return lines.slice(0, n).join('\n  ') + (lines.length > n ? `\n  …（另 ${lines.length - n} 筆）` : '');
}

export function createI18nRequestsSyncSuite(): TestSuite {
    const suite = new TestSuite('I18nRequestsSync (i18n-requests 與語系檔一致)');

    suite.test('pickNewest：同鍵取 time 較大（較新）的申請', () => {
        const win = pickNewest([
            { file: 'PROG-2-12217.json', key: 'a.b', zhTW: '舊', time: 100 },
            { file: '1227-x.json', key: 'a.b', zhTW: '中', time: 200 },
            { file: '1228-y.json', key: 'a.b', zhTW: '新', time: 300 },
            { file: 'z.json', key: 'c.d', zhTW: '單', time: 1 },
        ]);
        assert.equals('新', win.get('a.b')?.zhTW as string);
        assert.equals('單', win.get('c.d')?.zhTW as string);
    });

    suite.test('pickNewest：同時間以檔名字典序較後者為準', () => {
        const win = pickNewest([
            { file: 'a.json', key: 'k.k', zhTW: 'A', time: 5 },
            { file: 'b.json', key: 'k.k', zhTW: 'B', time: 5 },
        ]);
        assert.equals('B', win.get('k.k')?.zhTW as string);
    });

    // 語系比對只在打包前跑（I18N_SYNC_GATE=1）；預設略過（沿用 TestSuite.skip 寫法）
    const GATE = process.env.I18N_SYNC_GATE === '1';
    const gateTest = (name: string, fn: () => void): void => {
        if (GATE) suite.test(name, fn);
        else suite.skip(name, fn);
    };

    gateTest('i18n-requests 最新申請的 zh-TW 值與語系檔一致（缺鍵或不同皆失敗）', () => {
        const { zhMismatch, total } = collectSyncProblems();
        assert.isTrue(total > 0, '應至少讀到一筆申請');
        assert.lengthEquals(0, zhMismatch, `zh-TW 不一致 ${zhMismatch.length} 筆（共 ${total} 鍵）:\n  ${head(zhMismatch)}`);
    });

    gateTest('i18n-requests 最新申請的鍵在 zh-CN / en / ja 都存在', () => {
        const { otherMissing } = collectSyncProblems();
        assert.lengthEquals(0, otherMissing, `四語缺鍵 ${otherMissing.length} 筆:\n  ${head(otherMissing)}`);
    });

    return suite;
}

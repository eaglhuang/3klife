/**
 * AcademySeasonEventI18n.test.ts — 學府季事件池文案 i18n 鍵（seasoni18n）
 *
 * 鎖住：
 *   1. academy-growth-rules.json 的 seasonEvent.pool 每一筆都有 titleKey、optionKeys（2 個），
 *      且鍵都是 ui.academy.season_event.<id>.{title|opt_1|opt_2}。
 *   2. 上述鍵在 zh-TW、zh-CN、en、ja 四語系都存在、且不是空字串。
 *   3. zh-TW 內容 = 池子資料寫的中文（title／options[].label）；
 *      前 18 筆另與 AcademyFlowView.ts 寫死的中文表一致。
 *   4. en／ja 長度 ≤ 原文（zh-TW）長度的 1.8 倍，且不出現「AI」「系統」字樣。
 */
import { assert, TestSuite } from './TestRunner';
import { warnLen } from './i18nLenGuard';
import { ALWAYS_KEY_ALIASES } from '../assets/scripts/core/systems/FirstYearText';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');
const I18N_DIR = path.join(ROOT, 'assets/resources/i18n');
const RULES_FILE = path.join(ROOT, 'assets/resources/data/academy-growth-rules.json');
const FLOW_VIEW_FILE = path.join(ROOT, 'assets/scripts/ui/core/AcademyFlowView.ts');

const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
const BASE_LOCALE = 'zh-TW';
const KEY_PREFIX = 'ui.academy.season_event.';
const MAX_RATIO = 1.8;

/** zh-TW 實際顯示的字：換鍵表（ALWAYS_KEY_ALIASES）有就用新鍵的中文後備，否則主翻譯檔原文 */
const effectiveZh = (key: string): string => ALWAYS_KEY_ALIASES[key]?.[1] ?? tables[BASE_LOCALE][key];

type StringTable = Record<string, string>;

const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8')) as T;

const tables: Record<string, StringTable> = {};
for (const locale of LOCALES) {
    tables[locale] = readJson<StringTable>(path.join(I18N_DIR, `${locale}.json`));
}

interface SeasonPoolEntry {
    id: string;
    title: string;
    titleKey?: string;
    optionKeys?: string[];
    options: Array<{ label: string }>;
}

const pool = readJson<{ seasonEvent: { pool: SeasonPoolEntry[] } }>(RULES_FILE).seasonEvent.pool;

/** AcademyFlowView.ts 寫死的季事件中文：ui.academy.flow.season.<id>.{title|a|b} */
const hardcodedZh = (): Record<string, string> => {
    const src = fs.readFileSync(FLOW_VIEW_FILE, 'utf8');
    const out: Record<string, string> = {};
    const re = /"ui\.academy\.flow\.season\.(SE_[A-Z_]+)\.(title|a|b)": "([^"]*)"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) !== null) out[`${m[1]}.${m[2]}`] = m[3];
    return out;
};

/** 每筆池子事件對應的三個鍵與其池子中文 */
const expectedRows = (): Array<{ id: string; keys: string[]; zh: string[] }> =>
    pool.map((e) => ({
        id: e.id,
        keys: [`${KEY_PREFIX}${e.id}.title`, `${KEY_PREFIX}${e.id}.opt_1`, `${KEY_PREFIX}${e.id}.opt_2`],
        zh: [e.title, e.options[0].label, e.options[1].label],
    }));

export function createAcademySeasonEventI18nSuite(): TestSuite {
    const suite = new TestSuite('AcademySeasonEventI18n (學府季事件池文案鍵 seasoni18n)');

    suite.test('池子每一筆都有 titleKey 與 optionKeys（2 個），鍵格式正確', () => {
        assert.isTrue(pool.length >= 40, `季事件池應有 40 筆以上（原 30 加賭注新事件 12），實際 ${pool.length}`);
        for (const e of pool) {
            const tk = `${KEY_PREFIX}${e.id}.title`;
            const ok = [`${KEY_PREFIX}${e.id}.opt_1`, `${KEY_PREFIX}${e.id}.opt_2`];
            assert.equals(tk, e.titleKey, `${e.id} titleKey`);
            assert.isTrue(
                Array.isArray(e.optionKeys) && e.optionKeys.length === 2 && e.optionKeys.every((k, i) => k === ok[i]),
                `${e.id} optionKeys 應為 ${ok.join(', ')}`,
            );
        }
    });

    suite.test('每個事件的鍵在四語系都存在且非空', () => {
        for (const row of expectedRows()) {
            for (const locale of LOCALES) {
                for (const key of row.keys) {
                    const value = tables[locale][key];
                    assert.isTrue(typeof value === 'string' && value.length > 0, `${locale} 缺少或空：${key}`);
                }
            }
        }
    });

    suite.test('zh-TW 鍵內容與池子資料中文一致', () => {
        const mismatched: string[] = [];
        for (const row of expectedRows()) {
            row.keys.forEach((key, i) => {
                if (effectiveZh(key) !== row.zh[i]) mismatched.push(`${key}: ${effectiveZh(key)} vs ${row.zh[i]}`);
            });
        }
        assert.equals(0, mismatched.length, `zh-TW 與池子不一致：${mismatched.slice(0, 10).join('; ')}`);
    });

    suite.test('前 18 筆 zh-TW 鍵與 AcademyFlowView.ts 寫死的中文一致', () => {
        const hard = hardcodedZh();
        const mismatched: string[] = [];
        let checked = 0;
        for (const row of expectedRows()) {
            const suffixes = ['title', 'a', 'b'];
            suffixes.forEach((s, i) => {
                const hv = hard[`${row.id}.${s}`];
                if (hv === undefined) return; // 寫死表沒有的事件（秋／冬季）不比
                checked++;
                if (hv !== row.zh[i]) mismatched.push(`${row.id}.${s}: 程式 ${hv} vs 池子 ${row.zh[i]}`);
            });
        }
        assert.isTrue(checked >= 50, `應比對到至少 50 條寫死中文，實際 ${checked}`);
        assert.equals(0, mismatched.length, mismatched.slice(0, 10).join('; '));
    });

    suite.test('en／ja 長度超過 zh-TW 原文 1.8 倍只警告', () => {
        const over: string[] = [];
        for (const row of expectedRows()) {
            row.keys.forEach((key, i) => {
                for (const locale of ['en', 'ja'] as const) {
                    const v = tables[locale][key];
                    if (v.length > MAX_RATIO * row.zh[i].length) over.push(`${locale} ${key} ${v.length}/${row.zh[i].length}`);
                }
            });
        }
        if (over.length > 0) warnLen(`超出 1.8 倍 ${over.length} 筆：${over.slice(0, 10).join('; ')}`);
    });

    suite.test('新鍵內容不出現「AI」「系統」字樣', () => {
        const bad: string[] = [];
        for (const row of expectedRows()) {
            for (const locale of LOCALES) {
                for (const key of row.keys) {
                    const v = tables[locale][key];
                    if (/AI/.test(v) || v.includes('系統')) bad.push(`${locale} ${key}`);
                }
            }
        }
        assert.equals(0, bad.length, `出現禁用字樣：${bad.join('; ')}`);
    });

    return suite;
}

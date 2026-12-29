/**
 * 第一年正事文案寬度檢查：year1.first.* 有 maxWidth 的鍵，四語系換算寬度不得超過上限。
 *
 * 量測規則（T 裁示）：上限以中文字寬計。ASCII（英數、半形標點、空白）與半形片假名算半寬 0.5；
 * 其餘（中日韓、全形字）算全寬 1。比較「換算後寬度」與該文案的 maxWidth（等於上限算通過）。
 *
 * 來源：zh-TW 取 PROG 請求檔的 zhTW；en／ja／zh-CN 取同任務的 .translations.json。
 * 沒有 maxWidth 的鍵不檢查（無上限）。
 *
 * KNOWN_OVER 設計：列出「寫測試當下已超長」的項目（鍵、語系、換算寬度、上限）。
 *   - 測試 1 只對「不在 KNOWN_OVER 的新超長」失敗，已知項目不擋。
 *   - 測試 2 確認 KNOWN_OVER 每一項仍確實超長；若文案已修好，這裡會失敗，提醒把該項從清單移除。
 * 寫測試當下（2026-12-29，基底 674c624c53 ＋ r57 補丁）實測無超長，KNOWN_OVER 為空。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';

type Lang = 'zh-TW' | 'en' | 'ja' | 'zh-CN';

interface KnownOver {
    key: string;
    lang: Lang;
    width: number;
    maxWidth: number;
}

/** 目前已知超長清單（寫測試當下為空）。修文案時請同步移除對應項目。 */
const KNOWN_OVER: KnownOver[] = [];

const REQUEST_FILES = [
    'PROG-first-year-final-text-1229a.json',
    'PROG-r57-first-year-free-practice.json',
];
const TRANSLATION_FILES = [
    'PROG-first-year-final-text-1229a.translations.json',
    'PROG-r57-first-year-free-practice.translations.json',
];
const PREFIX = 'year1.first.';

/** 以相對於本測試檔的固定路徑讀 i18n-requests/ 下的檔 */
const readJson = (name: string): any => JSON.parse(readFileSync(join(__dirname, '..', 'i18n-requests', name), 'utf-8'));

/** 換算寬度：ASCII 與半形片假名 0.5，其餘 1 */
export function copyWidth(text: string): number {
    let w = 0;
    for (const ch of text) {
        const c = ch.codePointAt(0)!;
        w += (c <= 0x7f || (c >= 0xff61 && c <= 0xff9f)) ? 0.5 : 1;
    }
    return w;
}

interface Measured {
    key: string;
    lang: Lang;
    width: number;
    maxWidth: number;
    over: boolean;
}

/** 收集所有 year1.first.* 且有 maxWidth 的鍵，量四語系；缺譯文的語系略過 */
function measureAll(): Measured[] {
    const zhByKey = new Map<string, { zhTW: string; maxWidth: number }>();
    for (const f of REQUEST_FILES) {
        for (const r of readJson(f).requests) {
            if (typeof r.key !== 'string' || !r.key.startsWith(PREFIX)) continue;
            if (typeof r.maxWidth !== 'number') continue;
            zhByKey.set(r.key, { zhTW: r.zhTW, maxWidth: r.maxWidth });
        }
    }
    const tr: Record<string, Record<string, string>> = {};
    for (const f of TRANSLATION_FILES) {
        const t = readJson(f).translations ?? {};
        for (const lang of Object.keys(t)) tr[lang] = { ...(tr[lang] ?? {}), ...t[lang] };
    }
    const out: Measured[] = [];
    for (const [key, { zhTW, maxWidth }] of zhByKey) {
        const texts: [Lang, string | undefined][] = [
            ['zh-TW', zhTW], ['en', tr.en?.[key]], ['ja', tr.ja?.[key]], ['zh-CN', tr['zh-CN']?.[key]],
        ];
        for (const [lang, text] of texts) {
            if (typeof text !== 'string') continue;
            const width = copyWidth(text);
            out.push({ key, lang, width, maxWidth, over: width > maxWidth });
        }
    }
    return out.sort((a, b) => a.key.localeCompare(b.key) || a.lang.localeCompare(b.lang));
}

const fmt = (m: Measured): string => `${m.key} [${m.lang}] 寬 ${m.width} > maxWidth ${m.maxWidth}`;

export function createFirstYearCopyWidthSuite(): TestSuite {
    const suite = new TestSuite('FirstYearCopyWidth');

    suite.test('量測規則：ASCII 半寬、全形全寬（39 英文字母約 19.5，不超過 20 中文字）', () => {
        assert.equals(0.5, copyWidth('a'));
        assert.equals(1, copyWidth('中'));
        assert.equals(0.5, copyWidth(' '));
        assert.equals(19.5, copyWidth('abcdefghijklmnopqrstuvwxyzabcdefghijklm'));
        assert.equals(1.5, copyWidth('中a'));
    });

    suite.test('第一年正事文案四語系換算寬度不超過 maxWidth（KNOWN_OVER 以外）', () => {
        const known = new Set(KNOWN_OVER.map((k) => `${k.key}|${k.lang}`));
        const fresh = measureAll().filter((m) => m.over && !known.has(`${m.key}|${m.lang}`));
        assert.equals(0, fresh.length, `新超長 ${fresh.length} 條：\n  ${fresh.map(fmt).join('\n  ')}`);
    });

    suite.test('KNOWN_OVER 每一項仍確實超長（清單未失效）', () => {
        const all = measureAll();
        for (const k of KNOWN_OVER) {
            const hit = all.find((m) => m.key === k.key && m.lang === k.lang);
            assert.isTrue(!!hit, `KNOWN_OVER 項目找不到文案：${k.key} [${k.lang}]`);
            assert.isTrue(hit!.width > hit!.maxWidth, `KNOWN_OVER 已不超長，請移除：${k.key} [${k.lang}] 寬 ${hit!.width} ≤ ${hit!.maxWidth}`);
        }
    });

    return suite;
}

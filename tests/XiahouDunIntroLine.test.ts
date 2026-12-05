/**
 * XiahouDunIntroLine.test.ts — 夏侯惇登場台詞不與獨眼立繪矛盾（PROG-2-10789）
 *
 * 鎖住：夏侯惇立繪戴左眼罩（只剩一隻眼），登場台詞不可再說「雙眼尚在」；
 * 新句子四語系 i18n 都有，且各處（趣味台詞、初始展示卡、宿命開場、轉蛋台詞表）用的是同一句 zh-TW 原文。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { FUN_LINES } from '../assets/scripts/core/systems/FunLineLibrary';
import { INITIAL_SHOWCASE_ENTRIES } from '../assets/scripts/core/systems/InitialGeneralShowcase';
import { DESTINY_INTRO } from '../assets/scripts/ui/core/DestinyOpeningController';

const ROOT = path.resolve(__dirname, '..');
const I18N_KEY = 'ui.general.intro.xiahou-dun';
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;

function readJson(rel: string): Record<string, unknown> {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf-8')) as Record<string, unknown>;
}

export function createXiahouDunIntroLineSuite(): TestSuite {
    const suite = new TestSuite('XiahouDunIntroLine (夏侯惇登場台詞 PROG-2-10789)');

    suite.test('新台詞不再說「雙眼尚在」，也不寫「雙眼」', () => {
        const line = (readJson('assets/resources/i18n/zh-TW.json')[I18N_KEY] as string) ?? '';
        assert.isTrue(line.length > 0, '缺少 zh-TW 台詞鍵');
        assert.isTrue(!line.includes('雙眼'), `台詞仍有「雙眼」：${line}`);
        assert.isTrue(!line.includes('尚在'), `台詞仍有「尚在」：${line}`);
    });

    suite.test('四語系 i18n 都有夏侯惇登場台詞，且非空', () => {
        for (const lang of LANGS) {
            const value = readJson(`assets/resources/i18n/${lang}.json`)[I18N_KEY];
            assert.isTrue(typeof value === 'string' && value.trim().length > 0, `${lang} 缺少 ${I18N_KEY}`);
        }
    });

    suite.test('各處使用的夏侯惇台詞都與 zh-TW i18n 原文一致', () => {
        const zhTw = readJson('assets/resources/i18n/zh-TW.json')[I18N_KEY] as string;
        const fun = FUN_LINES.find((l) => l.id === 'fun.xiahou-dun.01');
        const showcase = INITIAL_SHOWCASE_ENTRIES.find((e) => e.generalId === 'xiahou-dun');
        const gacha = (readJson('assets/resources/data/general-gacha-lines.json').lines as Record<string, string>)['xiahou-dun'];
        assert.equals(zhTw, fun?.text);
        assert.equals(zhTw, showcase?.line);
        assert.equals(zhTw, DESTINY_INTRO['xiahou-dun'].quote);
        assert.equals(zhTw, gacha);
    });

    suite.test('台詞不含「AI」「系統」等字樣', () => {
        for (const lang of LANGS) {
            const value = String(readJson(`assets/resources/i18n/${lang}.json`)[I18N_KEY] ?? '');
            assert.isTrue(!/AI|系統|System/.test(value), `${lang} 台詞含禁用字：${value}`);
        }
    });

    return suite;
}

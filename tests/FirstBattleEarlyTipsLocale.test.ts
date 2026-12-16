// @spec-source → 開場首戰五路教學戰流程控制器與提示浮窗狀態機規格書；PROG-2-11717 首戰提示四語系驗證
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { EARLY_TIPS_CONFIG } from '../assets/scripts/core/systems/FirstBattleEarlyTips';

const ROOT = path.resolve(__dirname, '..');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const PLACEHOLDER = /\{[^{}]*\}/g;

function loadLocale(lang: string): Record<string, unknown> {
    const file = path.join(ROOT, `assets/resources/i18n/parts/BTLTIPS.${lang}.json`);
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
}

function placeholdersOf(text: string): string {
    return (text.match(PLACEHOLDER) ?? []).slice().sort().join('|');
}

export function createFirstBattleEarlyTipsLocaleSuite(): TestSuite {
    const suite = new TestSuite('FirstBattleEarlyTips 四語系文字 (PROG-2-11717)');
    const locales = Object.fromEntries(LANGS.map(l => [l, loadLocale(l)])) as Record<string, Record<string, unknown>>;

    suite.test('每個提示 key 在四語系都存在且為非空字串', () => {
        for (const tip of EARLY_TIPS_CONFIG.tips) {
            for (const lang of LANGS) {
                const text = locales[lang][tip.key];
                assert.isTrue(typeof text === 'string', `${lang} 缺 ${tip.key}`);
                assert.isTrue((text as string).trim().length > 0, `${lang} ${tip.key} 為空`);
            }
        }
    });

    suite.test('ja 不可沿用 zh-TW 原文（避免中文直接當日文）', () => {
        for (const tip of EARLY_TIPS_CONFIG.tips) {
            assert.isTrue(locales.ja[tip.key] !== locales['zh-TW'][tip.key], `ja ${tip.key} 與 zh-TW 相同`);
        }
    });

    suite.test('變數佔位符（{…}）在四語系與 zh-TW 一致', () => {
        for (const tip of EARLY_TIPS_CONFIG.tips) {
            const expected = placeholdersOf(locales['zh-TW'][tip.key] as string);
            for (const lang of LANGS) {
                const actual = placeholdersOf(locales[lang][tip.key] as string);
                assert.equals(expected, actual, `${lang} ${tip.key} 佔位符不一致`);
            }
        }
    });

    suite.test('zh-TW 與提示資料後備文字一致', () => {
        for (const tip of EARLY_TIPS_CONFIG.tips) {
            assert.equals(tip.message, locales['zh-TW'][tip.key] as string, `${tip.key} 後備文字與 zh-TW 不同`);
        }
    });

    return suite;
}

/**
 * Year1PanelI18n.test.ts — 首年目標面板的文字鍵四語系都要有譯文（12/09 整合截圖：大廳顯示原始鍵名）
 *
 * 鎖住：year1.panel.* 五個鍵（progress／next／done／wrapup／go）在 zh-TW、zh-CN、en、ja 併入分檔後都有非空譯文。
 */
import { assert, TestSuite } from './TestRunner';
import { mergeLocalePartStrings, parsePartName, PartFile } from '../assets/scripts/core/systems/I18nPartsMerge';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const I18N_DIR = path.resolve(__dirname, '..', 'assets/resources/i18n');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const PART_DIR = path.join(I18N_DIR, 'parts');
const PANEL_KEYS = ['year1.panel.progress', 'year1.panel.next', 'year1.panel.done', 'year1.panel.wrapup', 'year1.panel.go'];

export function createYear1PanelI18nSuite(): TestSuite {
    const suite = new TestSuite('Year1PanelI18n (首年目標面板四語系 12/09)');

    suite.test('year1.panel.* 五個鍵在四語系（主檔併入分檔）都有非空譯文', () => {
        for (const lang of LANGS) {
            const main = JSON.parse(fs.readFileSync(path.join(I18N_DIR, `${lang}.json`), 'utf8')) as Record<string, string>;
            const parts: PartFile[] = fs.readdirSync(PART_DIR)
                .filter((f: string) => f.endsWith('.json'))
                .map((f: string) => ({ name: f.replace(/\.json$/, ''), strings: JSON.parse(fs.readFileSync(path.join(PART_DIR, f), 'utf8')) as Record<string, string> }))
                .filter((p: PartFile) => parsePartName(p.name) !== null);
            const strings = mergeLocalePartStrings(lang, parts, main).strings;
            for (const key of PANEL_KEYS) {
                const value = strings[key];
                assert.isTrue(typeof value === 'string' && value.trim().length > 0, `${lang} 缺 ${key}`);
                assert.isTrue(value !== key, `${lang} 的 ${key} 不可回填鍵名本身`);
            }
        }
    });

    return suite;
}

/**
 * 出身選擇的人名與開場白改查開局畫面的現有鍵：四語系各拿到該語言文字，不落回中文墊底。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { ORIGIN_REGION_COPY, originPickText } from '../assets/scripts/ui/coreux/OriginPickText';
import { withSpiritCardDetailFallback } from '../assets/scripts/ui/core/SpiritCardDetailTexts';

const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];

function table(locale: string): Record<string, string> {
    const out: Record<string, string> = {};
    const walk = (node: Record<string, unknown>, prefix: string): void => {
        for (const [key, value] of Object.entries(node)) {
            if (value && typeof value === 'object') walk(value as Record<string, unknown>, `${prefix}${key}.`);
            else out[prefix + key] = String(value);
        }
    };
    const base = path.join(__dirname, '../assets/resources/i18n');
    const parts = fs.readdirSync(path.join(base, 'parts')).filter((f) => f.endsWith(`.${locale}.json`)).map((f) => `parts/${f}`);
    for (const file of [`${locale}.json`, ...parts]) {
        const data = JSON.parse(fs.readFileSync(path.join(base, file), 'utf8'));
        walk(data.strings ?? data, '');
    }
    return out;
}

export function createOriginPickSharedTextSuite(): TestSuite {
    const suite = new TestSuite('OriginPickSharedText（出身文字沿用現有鍵）');
    for (const locale of LOCALES) {
        suite.test(`${locale}：12 種出身的人名與開場白、英靈卡關閉鈕`, () => {
            const strings = table(locale);
            const lookup = (key: string): string => strings[key] ?? key;
            const text = originPickText(lookup);
            const ids = Object.keys(ORIGIN_REGION_COPY.origins);
            assert.equals(12, ids.length);
            for (const id of ids) {
                const opening = id === 'teacher' ? 'scholar' : id.replace(/-/g, '_');
                for (const [mine, theirs] of [['picker', 'npc'], ['line', 'find1']]) {
                    const expected = strings[`ui.origin.opening.${opening}.${theirs}`];
                    assert.isTrue(!!expected, `${locale} ${opening}.${theirs} 有譯文`);
                    assert.equals(expected, text(`ui.origin.${id}.${mine}`), `${locale} ${id}.${mine}`);
                }
            }
            assert.equals(strings['common.close'], withSpiritCardDetailFallback(lookup)('ui.spirit_card.close'));
        });
    }
    suite.test('查不到任何語系時仍顯示中文墊底，不露鍵名', () => {
        const text = originPickText((key: string) => key);
        assert.equals(ORIGIN_REGION_COPY.origins.gentry.picker, text('ui.origin.gentry.picker'));
        assert.equals('關閉', withSpiritCardDetailFallback((key) => key)('ui.spirit_card.close'));
    });
    return suite;
}

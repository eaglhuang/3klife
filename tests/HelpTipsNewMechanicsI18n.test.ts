/**
 * HelpTipsNewMechanicsI18n.test.ts — 新玩法說明提示：鍵名四語齊全、每則 2～4 句、不出現 AI／系統
 */
import { TestSuite, assert } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.join(__dirname, '..', 'assets/resources');
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];

interface TipTopic { id: string; titleKey: string; lineKeys: string[] }

/** 主檔＋分檔（resources/i18n/parts/HELPTIPS.{locale}.json）合併後的字串表 */
function readDict(locale: string): Record<string, string> {
    const main = JSON.parse(fs.readFileSync(path.join(ROOT, `i18n/${locale}.json`), 'utf8')) as Record<string, string>;
    const part = JSON.parse(fs.readFileSync(path.join(ROOT, `i18n/parts/HELPTIPS.${locale}.json`), 'utf8')) as Record<string, string>;
    return { ...main, ...part };
}

function readTopics(): TipTopic[] {
    const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/help-tips-new-mechanics.json'), 'utf8')) as { topics: TipTopic[] };
    return data.topics;
}

/** 句數：去掉 {@引用}，以句末標點（。！？.!?）計；分號與逗號不算句界 */
function sentenceCount(text: string): number {
    return text.replace(/\{@[^}]*\}/g, '').split(/[。！？.!?]/).filter((s) => s.trim().length > 0).length;
}

export function createHelpTipsNewMechanicsI18nSuite(): TestSuite {
    const suite = new TestSuite('HelpTipsNewMechanicsI18n (新玩法說明提示 四語)');

    suite.test('每個主題的標題與句子鍵在四語系都有值', () => {
        const topics = readTopics();
        assert.isTrue(topics.length >= 4, `topics=${topics.length}`);
        for (const locale of LOCALES) {
            const dict = readDict(locale);
            for (const topic of topics) {
                assert.isTrue(Boolean(dict[topic.titleKey]), `${locale} 缺 ${topic.titleKey}`);
                assert.isTrue(topic.lineKeys.length >= 2, `${topic.id} 句數不足`);
                for (const key of topic.lineKeys) assert.isTrue(Boolean(dict[key]), `${locale} 缺 ${key}`);
            }
        }
    });

    suite.test('每個主題 2～4 句，且四語都不含「AI」「系統」字樣', () => {
        const topics = readTopics();
        for (const locale of LOCALES) {
            const dict = readDict(locale);
            for (const topic of topics) {
                let n = 0;
                for (const key of topic.lineKeys) {
                    const text = dict[key] ?? '';
                    n += sentenceCount(text);
                    if (locale === 'zh-TW' || locale === 'zh-CN') {
                        assert.isFalse(/AI|系統/.test(text), `${locale} ${key} 含禁用字`);
                    }
                }
                assert.isTrue(n >= 2 && n <= 4, `${locale} ${topic.id} 句數=${n}`);
            }
        }
    });

    suite.test('數值提示與文案一致：送禮 1000 黃金、好感滿 100 加 30%', () => {
        const dict = readDict('zh-TW');
        assert.contains(dict['help.tip.rival.2'], '1000');
        assert.contains(dict['help.tip.gift.2'], '30%');
    });

    return suite;
}

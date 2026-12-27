// @spec-source → 同僚閒聊稱呼訂正（字號表 tools_node/pair-courtesy-names.json）
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const DIR = path.join(__dirname, '..', 'assets', 'resources', 'data', 'pair-dialogues');

/** 叫錯過的名字：組合 → 各語系不該再出現的寫法 */
const WRONG: Record<string, readonly string[]> = {
    'cheng-yu__zhong-hui': ['仲春'],
    'liu-ye__xun-yu': ['公台', 'Gongtai'],
    'cao-cao__deng-ai': ['德載', '德载'],
    'cheng-yu__deng-ai': ['德載', '德载'],
    'cao-zhang__liu-ye': ['子陽', '子阳'],
    'liu-ye__sima-yi': ['子陽', '子阳'],
    'dong-zhao__guo-jia': ['公世', 'Gongshi'],
    'lu-xun__taishi-ci': ['General Ci'],
    'sun-shao__taishi-ci': ['General Ci'],
};

export function createPairDialogueNamesSuite(): TestSuite {
    const suite = new TestSuite('PairDialogueNames (同僚閒聊稱呼)');
    suite.test('四語系：叫錯過的稱呼不再出現', () => {
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const data = JSON.parse(fs.readFileSync(path.join(DIR, `${locale}.json`), 'utf8')).data;
            for (const [key, words] of Object.entries(WRONG)) {
                const text = JSON.stringify(data[key].lines);
                for (const word of words) assert.isFalse(text.includes(word), `${locale} ${key} 仍有「${word}」`);
            }
        }
    });
    return suite;
}

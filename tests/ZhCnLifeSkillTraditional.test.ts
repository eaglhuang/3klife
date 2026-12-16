/**
 * ZhCnLifeSkillTraditional.test.ts — 生活技能台詞 zh-CN 不得殘留繁體字（headless）
 *
 * 鎖住：assets/resources/data/life-skill-lines/zh-CN/*.json 內含繁體專用字的字串比例低於門檻。
 * 偵測邏輯與字表集中在 tools_node/zh-cn-traditional-check.js（可獨立執行看報告）。
 */
import { assert, TestSuite } from './TestRunner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const checker = require('../tools_node/zh-cn-traditional-check.js') as {
    scanZhCn: (targets?: string[], threshold?: number) => {
        cjkStrings: number;
        tradStrings: number;
        identicalTrad: number;
        ratio: number;
        threshold: number;
        pass: boolean;
        samples: string[];
    };
    hasTrad: (text: string) => boolean;
    DEFAULT_TARGETS: string[];
    DEFAULT_THRESHOLD: number;
};

export function createZhCnLifeSkillTraditionalSuite(): TestSuite {
    const suite = new TestSuite('ZhCnLifeSkillTraditional (生活技能台詞簡體不殘留繁體)');

    suite.test('偵測器本身有效：繁體句會被判定、簡體句不會', () => {
        assert.isTrue(checker.hasTrad('這個學問還沒做完'), '繁體句應被偵測');
        assert.isTrue(!checker.hasTrad('这个学问还没做完'), '簡體句不應被誤判');
    });

    suite.test('zh-CN 生活技能台詞：含繁體專用字的字串比例低於門檻', () => {
        const result = checker.scanZhCn(checker.DEFAULT_TARGETS, checker.DEFAULT_THRESHOLD);
        assert.isTrue(result.cjkStrings > 0, '應掃到 zh-CN 中文字串');
        assert.isTrue(
            result.pass,
            `zh-CN 繁體殘留比例 ${(result.ratio * 100).toFixed(2)}% 超過門檻 ` +
                `${(result.threshold * 100).toFixed(2)}%（與 zh-TW 相同 ${result.identicalTrad} 筆）：${result.samples.slice(0, 5).join(' | ')}`,
        );
    });

    return suite;
}

/**
 * 提親細查箱與鄉評文字改走翻譯鍵；不給翻譯時繁中原文一字不變。
 */
import { TestSuite, assert } from './TestRunner';
import { RUMOR_STAT_KEYS, matchRumorLine, rumorRouteName } from '../assets/scripts/core/systems/MatchRumor';
import { statProbeLine } from '../assets/scripts/core/systems/PedigreeProbe';

const marker = (key: string, zh: string): string => `<${key}|${zh}>`;
const side = { name: '甲', stats: {}, probed: false };

export function createMarriageRumorKeysSuite(): TestSuite {
    const suite = new TestSuite('提親細查與鄉評翻譯鍵');
    suite.test('statProbeLine 有翻譯時走翻譯鍵', () => {
        const line = statProbeLine(RUMOR_STAT_KEYS[0], marker, side);
        assert.isTrue(line.includes('<ui.probe.stat_unprobed|未查>'), line);
        assert.isTrue(line.includes('<ui.probe.stat_box|細箱：>'), line);
    });
    suite.test('statProbeLine 沒有翻譯時繁中原文不變', () => {
        const line = statProbeLine(RUMOR_STAT_KEYS[0], side);
        assert.isTrue(line.includes('未查') && line.includes('細箱：'), line);
        assert.isFalse(line.includes('<'), line);
    });
    suite.test('rumorRouteName 三種路線有翻譯鍵，無翻譯時仍是原文', () => {
        assert.isTrue(rumorRouteName(null, marker) === '<ui.rumor.route_all|不限>');
        assert.isTrue(rumorRouteName('total', marker) === '<ui.rumor.route_total|全才>');
        assert.isTrue(rumorRouteName(null) === '不限' && rumorRouteName('total') === '全才');
    });
    suite.test('matchRumorLine 有翻譯時走翻譯鍵，無翻譯時仍含原文前綴', () => {
        assert.isTrue(matchRumorLine({}, marker) === '<ui.rumor.line|鄉評風聞：{0}｜顯著家風：{1}>');
        const line = matchRumorLine({});
        assert.isTrue(line.startsWith('鄉評風聞：') && line.includes('｜顯著家風：'), line);
    });
    return suite;
}

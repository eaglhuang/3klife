/**
 * LifeStreetClosedSignStyle.test.ts — 店招牌「打烊」字樣要看得清（純邏輯）
 * 鎖住：打烊的字比營業中大、帶深色外框；營業中不變；放大有上限，不會撐破牌子。
 */
import { assert, TestSuite } from './TestRunner';
import { closedSignStyle } from '../assets/scripts/ui/life/cocos/LifeStreetLongArt';

export function createLifeStreetClosedSignStyleSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetClosedSignStyle (打烊字樣)');

    suite.test('營業中：字級與外框不變', () => {
        const s = closedSignStyle(24, false);
        assert.equals(24, s.fontSize);
        assert.equals(0, s.outlineWidth);
    });

    suite.test('打烊：字放大、帶深色外框；放大有上限', () => {
        const s = closedSignStyle(24, true);
        assert.isTrue(s.fontSize > 24);
        assert.isTrue(s.fontSize <= 24 * 1.3);
        assert.isTrue(s.outlineWidth > 0);
    });

    return suite;
}

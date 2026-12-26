/**
 * LifeVenueRosterPick — 頭像欄用座標查是哪個人（選單底板蓋住頭像欄時換人用）
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { LifeVenueRosterRailView } from '../assets/scripts/ui/life/cocos/LifeVenueRosterRailView';

export function createLifeVenueRosterPickSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueRosterPick (頭像欄座標查人)');

    suite.test('看捲動位置；格外、空格、收起時查不到', () => {
        const pick = (LifeVenueRosterRailView.prototype as unknown as Record<string, (...a: unknown[]) => string | null>).pickAt;
        const self = {
            dead: false,
            root: { isValid: true, active: true },
            slots: [{ x: 0, y: 200, w: 100, h: 100 }, { x: 0, y: 80, w: 100, h: 100 }],
            scroll: { offset: 1 },
            items: [{ id: 'a' }, { id: 'b' }],
        };
        assert.equals('b', pick.call(self, 50, 250));
        assert.equals(null, pick.call(self, 50, 130));
        assert.equals(null, pick.call(self, 300, 250));
        const arrow = (LifeVenueRosterRailView.prototype as unknown as Record<string, (...a: unknown[]) => boolean>).onArrow;
        const withArrows = { ...self, arrows: [{ x: 0, y: 320, w: 100, h: 40 }] };
        assert.isTrue(arrow.call(withArrows, 50, 340));
        assert.isFalse(arrow.call(withArrows, 50, 250));
        self.root.active = false;
        assert.equals(null, pick.call(self, 50, 250));
    });

    return suite;
}

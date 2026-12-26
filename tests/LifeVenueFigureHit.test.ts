/**
 * LifeVenueFigureHit — 店內小人點擊範圍測試（橫拿當班武將點不開）
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { VENUE_HIT_MIN_PX, pickVenueHit, venueHitBox, venueHitContains, type VenueHitEntry } from '../assets/scripts/ui/life/LifeVenueFigureHit';

export function createLifeVenueFigureHitSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueFigureHit (店內小人點擊範圍)');

    suite.test('點擊框取身體中間 6 成寬、水平置中，高度為整張圖高', () => {
        const b = venueHitBox(300, 10, 200, 400);
        assert.equals(120, b.w);
        assert.equals(400, b.h);
        assert.equals(240, b.x);
        assert.equals(10, b.y);
    });

    suite.test('熱區最小 44 px：窄的小人與矮的小人都補到 44', () => {
        const narrow = venueHitBox(100, 0, 30, 200);
        assert.equals(VENUE_HIT_MIN_PX, narrow.w);
        const flat = venueHitBox(100, 0, 200, 20);
        assert.equals(VENUE_HIT_MIN_PX, flat.h);
        const tiny = venueHitBox(0, 0, 5, 5);
        assert.isTrue(tiny.w >= 44 && tiny.h >= 44, '熱區不足 44');
    });

    suite.test('相鄰兩人：各自中心點只落在自己的框內，不被對方吃掉', () => {
        // 兩人全圖寬 200、彼此只差 80 px，整張圖的框會互相重疊
        const a = venueHitBox(260, 0, 200, 400);
        const b = venueHitBox(340, 0, 200, 400);
        assert.isTrue(venueHitContains(a, 260, 200), 'A 中心應點到 A');
        assert.isTrue(venueHitContains(b, 340, 200), 'B 中心應點到 B');
        assert.isFalse(venueHitContains(b, 260, 200), 'A 中心不該點到 B');
        assert.isFalse(venueHitContains(a, 340, 200), 'B 中心不該點到 A');
    });

    suite.test('框重疊時：當班武將優先；同為一般則 y 靠前（order 大）者優先', () => {
        const a = venueHitBox(260, 0, 200, 400);
        const b = venueHitBox(340, 0, 200, 400);
        const overlapX = 300; // 兩框都蓋到
        const dutyA: VenueHitEntry[] = [
            { id: 'A', box: a, duty: true, order: 1 },
            { id: 'B', box: b, duty: false, order: 2 },
        ];
        assert.equals('A', pickVenueHit(dutyA, overlapX, 200));
        const plain: VenueHitEntry[] = [
            { id: 'A', box: a, duty: false, order: 1 },
            { id: 'B', box: b, duty: false, order: 2 },
        ];
        assert.equals('B', pickVenueHit(plain, overlapX, 200));
        assert.equals(null, pickVenueHit(plain, 10, 10));
    });

    return suite;
}

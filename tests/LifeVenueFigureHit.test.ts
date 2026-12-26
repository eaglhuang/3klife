/**
 * LifeVenueFigureHit — 店內小人點擊範圍測試（橫拿當班武將點不開）
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { clearOfFigures, placeSpot } from '../assets/scripts/ui/life/LifeVenueCardLayout';
import { LifeVenueFigureLayer } from '../assets/scripts/ui/life/cocos/LifeVenueFigureLayer';
import { VENUE_HIT_MIN_PX, pickVenueHit, venueFaceRect, venueHitBox, venueHitContains, venueHitReserves, type VenueHitEntry } from '../assets/scripts/ui/life/LifeVenueFigureHit';

export function createLifeVenueFigureHitSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueFigureHit (店內小人點擊範圍)');

    suite.test('點擊框取身體中間 6 成寬、水平置中，高度為整張圖高', () => {
        const b = venueHitBox(300, 10, 400, 400);
        assert.equals(240, b.w);
        assert.equals(400, b.h);
        assert.equals(180, b.x);
        assert.equals(10, b.y);
    });

    suite.test('熱區最小值（手機 44 CSS px）：窄的小人與矮的小人都補到最小值', () => {
        const narrow = venueHitBox(100, 0, 30, 200);
        assert.equals(VENUE_HIT_MIN_PX, narrow.w);
        const flat = venueHitBox(100, 0, 200, 20);
        assert.equals(VENUE_HIT_MIN_PX, flat.h);
        const tiny = venueHitBox(0, 0, 5, 5);
        assert.isTrue(tiny.w * 360 / 1080 >= 44 && tiny.h * 360 / 1080 >= 44, '360 寬手機上熱區不足 44 CSS px');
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

    suite.test('前後站：點前排的頭與腳都選前排（前排優先）', () => {
        const hits: VenueHitEntry[] = [
            { id: 'back', box: venueHitBox(300, 120, 400, 400), duty: true, order: 1 },
            { id: 'front', box: venueHitBox(360, 0, 500, 520), duty: false, order: 2 },
        ];
        assert.equals('front', pickVenueHit(hits, 360, 500));
        assert.equals('front', pickVenueHit(hits, 360, 10));
        assert.equals('front', pickVenueHit(hits, 300, 300));
    });

    suite.test('每人至少有一塊 44×44 CSS px（寬高都要）：後排整個被前排蓋住時另劃專屬區', () => {
        const hits: VenueHitEntry[] = [
            { id: 'back', box: venueHitBox(300, 100, 200, 300), duty: false, order: 1 },
            { id: 'front', box: venueHitBox(300, 0, 500, 600), duty: false, order: 2 },
        ];
        const own = venueHitReserves(hits).find((r) => r.id === 'back');
        assert.isTrue(!!own, '沒有專屬區');
        const b = own!.box;
        assert.isTrue(b.w * 360 / 1080 >= 44 && b.h * 360 / 1080 >= 44, '專屬區不足 44×44');
        for (const [fx, fy] of [[0.05, 0.05], [0.5, 0.5], [0.95, 0.95]]) assert.equals('back', pickVenueHit(hits, b.x + b.w * fx, b.y + b.h * fy));
        assert.equals('front', pickVenueHit(hits, 300, 10));
        assert.equals('front', pickVenueHit(hits, 300, 590));
    });

    suite.test('別人頭頂的專屬區也算占位：三人交疊時每人仍有 132 見方', () => {
        const at = (x: number, y: number, h: number) => ({ x, y, w: 132, h });
        const hits: VenueHitEntry[] = [
            { id: 'p1', box: at(245, 45, 326), duty: false, order: 3 },
            { id: 'p0', box: at(224, 152, 328), duty: false, order: 2 },
            { id: 'p2', box: at(316, 233, 390), duty: false, order: 1 },
        ];
        for (const h of hits) {
            let found = false;
            for (let y = h.box.y; y <= h.box.y + h.box.h && !found; y += 1) {
                found = [0, 0.5, 1].every((fx) => [0, 0.5, 1].every((fy) => pickVenueHit(hits, h.box.x + 1 + 130 * fx, y + 1 + 130 * fy) === h.id));
            }
            assert.isTrue(found, `${h.id} 沒有 132 見方`);
        }
    });

    suite.test('練習熱點讓位：整個人都避得開就整個避開', () => {
        const fig = { x: -200, y: -500, w: 400, h: 1000 };
        const to = clearOfFigures({ x: -100, y: 300, w: 200, h: 100 }, [fig], 1080, 1920, [{ x: -100, y: 300, w: 200, h: 200 }]);
        assert.isTrue(to.x + to.w <= fig.x || to.x >= fig.x + fig.w || to.y >= fig.y + fig.h || to.y + to.h <= fig.y);
    });

    suite.test('練習熱點讓位：人佔滿畫面時只避臉，也不壓鈕、不出畫面', () => {
        const figure = { x: -540, y: -960, w: 1080, h: 1920 };
        const face = { x: -300, y: 300, w: 600, h: 500 };
        const button = { x: -540, y: -960, w: 1080, h: 1000 };
        const to = clearOfFigures({ x: -100, y: 400, w: 200, h: 100 }, [figure], 1080, 1920, [face], [button], 122);
        const hit = (o: { x: number; y: number; w: number; h: number }): boolean => to.x < o.x + o.w && o.x < to.x + to.w && to.y < o.y + o.h && o.y < to.y + to.h;
        assert.isFalse(hit(face), '壓到臉');
        assert.isFalse(hit(button), '壓到鈕');
        assert.isTrue(to.x >= -540 && to.x + to.w <= 540 && to.y >= -960 && to.y + to.h <= 960, '出畫面');
    });

    suite.test('練習熱點讓位：放不下原尺寸就縮到 44 CSS px，仍不壓臉', () => {
        const face = { x: -540, y: -760, w: 1080, h: 1720 };
        const to = clearOfFigures({ x: -200, y: 0, w: 400, h: 300 }, [], 1080, 1920, [face], [], 122);
        assert.equals(122, to.w);
        assert.equals(122, to.h);
        assert.isTrue(to.y + to.h <= face.y, '壓到臉');
    });

    suite.test('練習熱點點擊區至少 44 CSS px 見方且不出畫面，木牌置中不放大', () => {
        const to = placeSpot({ x: 340, y: -960, w: 200, h: 70 }, [], 1080, 1920, [], [], 122);
        assert.equals(122, to.hit.h);
        assert.equals(70, to.node.h);
        assert.equals(200, to.node.w);
        assert.isTrue(to.hit.y >= -960, '點擊區出畫面');
    });

    suite.test('練習熱點寧可縮小也不壓人身；放好的熱點下一個會避開', () => {
        // 人身以外只剩上方 150 高的空帶：原尺寸（高 300）放不下，縮小放得下
        const figure = { x: -540, y: -960, w: 1080, h: 1770 };
        const base = { x: -200, y: 0, w: 400, h: 300 };
        const first = placeSpot(base, [figure], 1080, 1920, [], [], 122).hit;
        assert.isTrue(first.y >= figure.y + figure.h, '壓到人身');
        const second = placeSpot(base, [figure], 1080, 1920, [], [first], 122).hit;
        assert.isTrue(second.y >= figure.y + figure.h, '壓到人身');
        assert.isTrue(second.x + second.w <= first.x || second.x >= first.x + first.w, '兩個熱點互疊');
    });

    suite.test('臉的矩形用圖上的頭部框，不含兵器側', () => {
        const data = { bodies: { a: { head: 0.1 } }, faces: { a: [0.3, 0.7, 0.4] } };
        const f = venueFaceRect(data, 'sprites/generals/chibi/a_chibi', 100, 0, 200, 400);
        assert.equals(160, Math.round(f.x));
        assert.equals(80, Math.round(f.w));
        assert.equals(240, Math.round(f.y));
        assert.equals(120, Math.round(f.h));
    });

    suite.test('收到觸控的是上層框，仍依 pickVenueHit 決定是誰', () => {
        const hits: VenueHitEntry[] = [
            { id: 'A', box: venueHitBox(260, 0, 400, 400), duty: false, order: 2 },
            { id: 'B', box: venueHitBox(340, 0, 400, 400), duty: false, order: 1 },
        ];
        const self = { hits, root: { getComponent: () => ({ convertToNodeSpaceAR: (v: { x: number; y: number }) => v }) } };
        const tap = (LifeVenueFigureLayer.prototype as unknown as Record<string, (...a: unknown[]) => string>).tapTarget;
        assert.equals('A', tap.call(self, 'B', { getUILocation: () => ({ x: 270, y: 200 }) }));
        assert.equals('B', tap.call(self, 'B'));
    });

    suite.test('開卡鏡頭上移後，畫面座標仍點得到同一個人', () => {
        const hits: VenueHitEntry[] = [
            { id: 'A', box: venueHitBox(260, 0, 400, 400), duty: false, order: 1 },
            { id: 'B', box: venueHitBox(340, 0, 400, 400), duty: false, order: 2 },
        ];
        const pickAt = (LifeVenueFigureLayer.prototype as unknown as Record<string, (...a: unknown[]) => string | null>).pickAt;
        for (const dy of [0, 500]) {
            const self = { hits, root: { isValid: true, position: { y: dy } } };
            assert.equals('A', pickAt.call(self, 150, dy + 200));
            assert.equals('B', pickAt.call(self, 450, dy + 200));
        }
        assert.equals(null, pickAt.call({ hits, root: { isValid: true, position: { y: 500 } } }, 150, 200));
    });

    return suite;
}

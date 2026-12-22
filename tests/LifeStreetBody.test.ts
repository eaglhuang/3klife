/** LifeStreetBodyModel — 大街全身小人的遠近大小、排開、前後順序與點選 */
import { assert, TestSuite } from './TestRunner';
import { hitStreetBody, placeStreetBodies, STREET_BODY_ASPECT, streetBodyDrawOrder, streetBodyHeight, type StreetBodyActor, type StreetBodyView } from '../assets/scripts/ui/life/LifeStreetBodyModel';

const LAND: StreetBodyView = { w: 1920, h: 1080, groundTopY: -76, groundBottomY: -356, portrait: false };
const PORT: StreetBodyView = { w: 1080, h: 2337, groundTopY: -47, groundBottomY: -795, portrait: true };
const at = (id: string, x: number, y: number, more: Partial<StreetBodyActor> = {}): StreetBodyActor => ({ id, path: 'p', x, y, facing: 1, walking: false, ...more });

export function createLifeStreetBodySuite(): TestSuite {
    const suite = new TestSuite('LifeStreetBody (大街全身小人元件)');

    suite.test('近大遠小：最近約畫面三成（直式兩成），最遠不到一半，超出地面會夾住', () => {
        for (const v of [LAND, PORT]) {
            const near = streetBodyHeight(v, v.groundBottomY);
            const far = streetBodyHeight(v, v.groundTopY);
            assert.isTrue(Math.abs(near / v.h - (v.portrait ? 0.2 : 0.3)) < 1e-6);
            assert.isTrue(far < near * 0.4);
            assert.equals(far, streetBodyHeight(v, v.groundTopY + 500));
            assert.equals(near, streetBodyHeight(v, v.groundBottomY - 500));
        }
    });

    suite.test('八個人站在同一點也會散開：左右不重疊、前後不成一線、不出地面與畫面', () => {
        for (const v of [LAND, PORT]) {
            const y = (v.groundTopY + v.groundBottomY) / 2;
            const out = placeStreetBodies(Array.from({ length: 8 }, (_, i) => at(`g${i}`, 0, y)), v);
            assert.equals(8, new Set(out.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`)).size);
            assert.isTrue(Math.max(...out.map((p) => p.y)) - Math.min(...out.map((p) => p.y)) > (v.groundTopY - v.groundBottomY) * 0.3);
            for (const p of out) {
                assert.isTrue(p.y >= v.groundBottomY && p.y <= v.groundTopY);
                assert.isTrue(Math.abs(p.x) <= v.w / 2);
            }
        }
    });

    suite.test('站成一排的鄰居會前後錯開；本來就分開的人不動', () => {
        const out = placeStreetBodies([at('a', -150, -200), at('b', 0, -200), at('c', 150, -200)], LAND);
        assert.isTrue(Math.abs(out[0].y - out[1].y) > 20 && Math.abs(out[1].y - out[2].y) > 20);
        const apart = placeStreetBodies([at('a', -700, -200), at('b', 700, -200)], LAND);
        assert.equals('-700,-200|700,-200', apart.map((p) => `${p.x},${p.y}`).join('|'));
    });

    suite.test('走路的、被抓著的位置照傳入值；結果與傳入順序無關', () => {
        const list = [at('a', 0, -200, { walking: true }), at('b', 0, -200, { grabbed: true }), at('c', 0, -200), at('d', 5, -205)];
        const out = placeStreetBodies(list, LAND);
        assert.equals('0,-200|0,-200', out.slice(0, 2).map((p) => `${p.x},${p.y}`).join('|'));
        const back = placeStreetBodies(list.slice().reverse(), LAND).reverse();
        assert.equals(JSON.stringify(out), JSON.stringify(back));
    });

    suite.test('街道比畫面寬時，畫面外的人不會被拉回來', () => {
        assert.equals(1500, placeStreetBodies([at('a', 1500, -200)], LAND)[0].x);
    });

    suite.test('近的蓋住遠的，點重疊處選近的；空地沒有人；遠處小人有最小點選範圍', () => {
        const far = { id: 'far', x: 0, y: -100, h: 120 };
        const near = { id: 'near', x: 10, y: -300, h: 300 };
        assert.equals('far,near', streetBodyDrawOrder([near, far]).join(','));
        assert.equals('near', hitStreetBody(5, -50, [near, far]));
        assert.equals('far', hitStreetBody(0, 15, [near, far]));
        assert.equals(null, hitStreetBody(600, -100, [near, far]));
        const edge = far.h * STREET_BODY_ASPECT / 2 + 5;
        assert.equals(null, hitStreetBody(-edge, 15, [far]));
        assert.equals('far', hitStreetBody(-edge, 15, [far], edge + 1));
    });

    return suite;
}

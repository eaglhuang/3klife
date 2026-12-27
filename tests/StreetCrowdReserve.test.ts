/**
 * StreetCrowdReserve — 大街路面點分配：無名路人保留名額，街坊與狗不可把路人占滿
 */
import { assert, TestSuite } from './TestRunner';
import { passerbyMaxVisible, passerbyReserve, residentCrowdCap } from '../assets/scripts/ui/civilian/CivilianStreetLayer';
import { splitCrowdSpots } from '../assets/scripts/ui/life/StreetCrowdPlacement';

type Spot = { x: number; y: number };
const spotsOf = (n: number): Spot[] => Array.from({ length: n }, (_, i) => ({ x: i, y: 0 }));

export function createStreetCrowdReserveSuite(): TestSuite {
    const suite = new TestSuite('StreetCrowdReserve（路人保留名額）');

    suite.test('保留名額：直拿 2、橫拿 3；街坊上限＝同畫面上限扣保留（直 4、橫 5）', () => {
        assert.equals(2, passerbyReserve(390, 844));
        assert.equals(3, passerbyReserve(844, 390));
        assert.equals(4, residentCrowdCap(390, 844));
        assert.equals(5, residentCrowdCap(844, 390));
    });

    suite.test('街坊上限加保留不超過同畫面路人上限', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            assert.isTrue(residentCrowdCap(w, h) + passerbyReserve(w, h) <= passerbyMaxVisible(w, h), `${w}x${h}`);
        }
    });

    suite.test('路面點夠時：街坊先排、狗接在後、路人拿到保留名額以上', () => {
        const spots = spotsOf(12);
        const part = splitCrowdSpots(spots, 4, 2);
        assert.equals(4, part.residents.length);
        assert.equals(3, part.residents[3].x);
        assert.equals(4, part.dog?.x ?? -1);
        assert.equals(5, part.passerby[0].x);
        assert.equals(7, part.passerby.length);
    });

    suite.test('路面點不夠：街坊讓出保留名額，路人至少拿到保留數', () => {
        const part = splitCrowdSpots(spotsOf(6), 6, 2);
        assert.equals(3, part.residents.length);
        assert.equals(3, part.dog?.x ?? -1);
        assert.equals(2, part.passerby.length);
    });

    suite.test('點數連保留都不夠：狗不上場，路人拿剩下的全部', () => {
        const part = splitCrowdSpots(spotsOf(2), 4, 2);
        assert.equals(0, part.residents.length);
        assert.equals(null, part.dog);
        assert.equals(2, part.passerby.length);
    });

    suite.test('任意組合：不重疊、不超出路面點、路人至少拿到 min(保留, 點數)', () => {
        for (let n = 0; n <= 14; n++) {
            for (let res = 0; res <= 8; res++) {
                for (const reserve of [2, 3]) {
                    const spots = spotsOf(n);
                    const part = splitCrowdSpots(spots, res, reserve);
                    const used = [...part.residents, ...(part.dog ? [part.dog] : []), ...part.passerby].map((s) => s.x);
                    assert.equals(new Set(used).size, used.length, `重疊 n=${n} res=${res}`);
                    assert.isTrue(used.every((x) => x >= 0 && x < n), `超出 n=${n}`);
                    assert.isTrue(part.passerby.length >= Math.min(reserve, n), `路人不足 n=${n} res=${res} r=${reserve}`);
                    assert.isTrue(part.residents.length <= Math.max(0, n - reserve), `街坊占到保留 n=${n} res=${res}`);
                }
            }
        }
    });

    return suite;
}

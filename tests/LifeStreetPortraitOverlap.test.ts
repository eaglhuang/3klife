/**
 * LifeStreetPortraitOverlap.test.ts — 直拿大頭大街：兩排人不可因「前後錯開」而不扣身寬（會疊到另一排的頭上）
 *
 * 鎖住：直拿大頭建出的走動場兩排都算擠、pickStrollTarget 不選疊到另一排人身上的位置、人多時仍有解。
 */
import { assert, TestSuite } from './TestRunner';
import { createWalker } from '../assets/scripts/ui/life/LifeStreetModel';
import { clearance, pickStrollTarget, portraitHeadField } from '../assets/scripts/ui/life/LifeStreetMotion';
import type { MotionField, MotionPerson } from '../assets/scripts/ui/life/LifeStreetMotion';


function seeded(seed: number): () => number {
    let s = seed >>> 0 || 1;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

/** 測試用的底場（舊版直拿會給的 depth＝約 22.6，兩排只差約 23px） */
function baseField(): MotionField {
    return { x0: -400, x1: 400, y0: 0, y1: 1, bodyW: () => 60, depth: 22.6, doors: [], viewL: -410, viewR: 410 };
}

function person(id: string, x: number, y: number): MotionPerson {
    return { id, walker: createWalker(x, y), held: false };
}

export function createLifeStreetPortraitOverlapSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetPortraitOverlap（直拿大頭不疊到另一排）');

    suite.test('直拿大頭建出的場：前後錯開 23.6px 的兩人仍扣身寬', () => {
        const field = portraitHeadField(baseField(), 60);
        const d = clearance(field, 0, 0, 10, 23.6);
        assert.isTrue(d < 0, `應判太擠，實際餘裕 ${d}`);
        assert.isTrue(Math.abs(d - (10 - 60)) < 1e-9, `餘裕應為 10-60，實際 ${d}`);
    });

    suite.test('直拿大頭建出的場：不留 depth（兩排都算擠）', () => {
        const field = portraitHeadField(baseField(), 60);
        assert.isTrue(field.depth === undefined, '直拿大頭場不應帶 depth');
        assert.isTrue(field.bodyW(0) === 60 && field.bodyW(999) === 60, 'bodyW 應為大頭寬');
    });

    suite.test('pickStrollTarget：另一排 x=0 有人時不選 |x|<身寬的位置', () => {
        const field = portraitHeadField(baseField(), 60);
        const self = person('self', -300, 0.1);
        const other = person('other', 0, 0.9);
        for (let seed = 1; seed <= 20; seed++) {
            const t = pickStrollTarget(field, self, [self, other], seeded(seed));
            assert.isTrue(Math.abs(t.x) >= 60, `seed ${seed} 選到疊在 x=0 的位置 ${t.x}`);
        }
    });

    suite.test('人多（6 人）時仍選得到有限的位置，不拋錯', () => {
        const field = portraitHeadField(baseField(), 60);
        const xs = [-300, -180, -60, 60, 180, 300];
        const ys = [0.1, 0.9, 0.45, 0.1, 0.9, 0.45];
        const people = xs.map((x, i) => person(`p${i}`, x, ys[i]));
        for (let i = 0; i < people.length; i++) {
            const t = pickStrollTarget(field, people[i], people, seeded(100 + i));
            assert.isTrue(Number.isFinite(t.x) && Number.isFinite(t.y), `p${i} 目標不是有限數`);
            assert.isTrue(t.x >= field.x0 - 1e-9 && t.x <= field.x1 + 1e-9 || t.x === people[i].walker.x, `p${i} 目標超出場地 ${t.x}`);
        }
    });

    return suite;
}

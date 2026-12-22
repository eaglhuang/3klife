/**
 * LifeStreetSpread.test.ts — 橫式大街全身小人站位（純函式）
 * 鎖住：4～6 位不重疊、左中右都有人、不壓頭像欄、不碰右下按鈕列、左右各留半個身寬、走動範圍在格內、結果固定。
 */
import { assert, TestSuite } from './TestRunner';
import { bodiesCrowded, streetBodyWidth, streetFigureHeight } from '../assets/scripts/ui/life/LifeStreetFigure';
import { landscapeSpreadBounds, spreadLandscapeFigures } from '../assets/scripts/ui/life/LifeStreetSpread';

const SIZES: ReadonlyArray<readonly [number, number]> = [[844, 390], [1688, 780], [1920, 1080]];
const ids = (n: number) => Array.from({ length: n }, (_, i) => `g${i}`);
const EPS = 1e-6;

interface Box { x: number; y: number; w: number; h: number }

/** 人物的身體矩形（腳在 y，身體往上長） */
function bodyOf(x: number, y: number, H: number): Box {
    return { x, y, w: streetBodyWidth(H, false, y), h: streetFigureHeight(H, false, y) };
}

function intersects(a: Box, b: Box): boolean {
    const hOv = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2);
    const vOv = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return hOv > 0 && vOv > 0;
}

export function createLifeStreetSpreadSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetSpread (橫式大街站位)');

    suite.test('4～6 位：身體彼此不重疊（站位與走動範圍的四個角都查）', () => {
        for (const [W, H] of SIZES) {
            for (let n = 4; n <= 6; n++) {
                const spots = spreadLandscapeFigures(ids(n), W, H);
                const list = Object.values(spots);
                assert.equals(n, list.length);
                for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
                    for (const xa of [list[i].yard.x, list[i].yard.x + list[i].yard.w]) for (const xb of [list[j].yard.x, list[j].yard.x + list[j].yard.w])
                        for (const fa of [0, 1]) for (const fb of [0, 1]) {
                            const a = bodyOf(xa, list[i].yard.y + list[i].yard.h * fa, H);
                            const b = bodyOf(xb, list[j].yard.y + list[j].yard.h * fb, H);
                            assert.isFalse(bodiesCrowded(a, b), `${W}x${H} n=${n} 重疊`);
                        }
                }
            }
        }
    });

    suite.test('左、中、右三段都有人，近處與遠處各有', () => {
        for (const [W, H] of SIZES) {
            for (let n = 4; n <= 6; n++) {
                const list = Object.values(spreadLandscapeFigures(ids(n), W, H));
                assert.isTrue(list.some((s) => s.x < -W / 6), `${W}x${H} n=${n} 左段沒人`);
                assert.isTrue(list.some((s) => Math.abs(s.x) < W / 6), `${W}x${H} n=${n} 中段沒人`);
                assert.isTrue(list.some((s) => s.x > W / 6), `${W}x${H} n=${n} 右段沒人`);
                const lows = list.filter((s) => s.y === Math.min(...list.map((t) => t.y))).length;
                const highs = list.filter((s) => s.y === Math.max(...list.map((t) => t.y))).length;
                assert.isTrue(lows >= 2 && highs >= 2, `${W}x${H} n=${n} 近／遠各要 2 位以上`);
            }
        }
    });

    suite.test('不壓左側頭像欄；左右各留半個身寬（身體不超出可用範圍）', () => {
        for (const [W, H] of SIZES) {
            const b = landscapeSpreadBounds(W, H);
            assert.isTrue(b.xMin > b.railRight, `${W}x${H} 可用範圍要在頭像欄右邊`);
            for (let n = 4; n <= 6; n++) {
                for (const s of Object.values(spreadLandscapeFigures(ids(n), W, H))) {
                    const body = bodyOf(s.x, s.y, H);
                    assert.isTrue(body.x - body.w / 2 >= b.railRight - EPS, `${W}x${H} 壓到頭像欄`);
                    assert.isTrue(body.x + body.w / 2 <= W / 2 + EPS, `${W}x${H} 超出右緣`);
                    assert.isFalse(intersects(body, b.button), `${W}x${H} 身體碰到右下按鈕列`);
                    assert.isTrue(s.yard.x >= b.xMin - EPS && s.yard.x + s.yard.w <= b.xMax + EPS, `${W}x${H} 走動範圍超出可用範圍`);
                    assert.isTrue(s.yard.y >= b.ground.y - EPS && s.yard.y + s.yard.h <= b.ground.y + b.ground.h + EPS, `${W}x${H} 走動超出走動帶`);
                }
            }
        }
    });

    suite.test('結果固定：同一批人（順序不同）每次一樣', () => {
        const a = spreadLandscapeFigures(['c', 'a', 'b', 'd', 'e'], 1688, 780);
        const b = spreadLandscapeFigures(['e', 'd', 'b', 'a', 'c'], 1688, 780);
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        assert.equals(0, Object.keys(spreadLandscapeFigures([], 1688, 780)).length);
    });

    return suite;
}

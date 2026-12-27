/** StreetCrowdPlacement — 實拍畫面（直 390x844、橫 844x390）：街坊／路人／狗不疊、不壓武將與店名、直版進街看得到 */
import { assert, TestSuite } from './TestRunner';
import { passerbyDiameter, passerbyMaxVisible } from '../assets/scripts/ui/civilian/CivilianStreetLayer';
import { rectsOverlap, type TalkRect } from '../assets/scripts/ui/civilian/PasserbyTalkModel';
import { bigHeadSize, bigHeadTagPx, LONG_STREET, longStreetFeetBand, longStreetFit, longStreetWorldWidth } from '../assets/scripts/ui/life/LifeStreetStyle';
import { landscapeHeadBand, spreadLandscapeHeads, spreadPortraitHeads } from '../assets/scripts/ui/life/LifeStreetSpread';
import { crowdBox, generalYardRect, placeStreetCrowd, rectHeadCircles, roadSpots, ROAD_POINTS_LANDSCAPE, ROAD_POINTS_PORTRAIT } from '../assets/scripts/ui/life/StreetCrowdPlacement';
import { signBox, type MarketMapFile } from '../assets/scripts/ui/life/LifeMarketMapModel';
import mapJson from '../assets/resources/data/life-market-street.json';
import { circleHitsRect, circlesHit, ringLayout } from '../assets/scripts/ui/life/LifeRingMenuModel';

const GENERALS = ['a', 'b', 'c', 'd', 'e', 'f'];

/** 店名牌實際佔的框（同 LifeStreetLongArt.plateRects；名字取最長的） */
function plateRects(w: number, h: number, name = '論道茶館・打烊'): TalkRect[] {
    const fit = longStreetFit(longStreetWorldWidth(w, h), h);
    return (mapJson as unknown as MarketMapFile).shops.filter((v) => v.spot).map((v) => {
        const b = signBox(v, name, { w: LONG_STREET.w, h: LONG_STREET.h });
        return { x: fit.x + b.x * fit.k, y: fit.y + b.y * fit.k, w: b.w * fit.k, h: b.h * fit.k };
    });
}

function scene(w: number, h: number, generals: string[] = GENERALS, sign?: string) {
    const portrait = h > w;
    const world = longStreetWorldWidth(w, h);
    const band = portrait ? longStreetFeetBand(world, h, bigHeadTagPx(w, h), true) : landscapeHeadBand(h);
    const spots = portrait ? spreadPortraitHeads(generals, w, h, world, band) : spreadLandscapeHeads(generals, w, h, band);
    const size = bigHeadSize(h);
    const avoid: TalkRect[] = Object.keys(spots).map((k) => generalYardRect(spots[k], size, bigHeadTagPx(w, h), 44));
    avoid.push(...plateRects(w, h, sign));
    const view = { x: portrait ? -world / 2 : -w / 2, w };
    const d = passerbyDiameter(w, h);
    const fontSize = Math.max(18, Math.round(d * 0.3));
    const count = passerbyMaxVisible(w, h) + 1;
    const points = roadSpots(portrait, world, h);
    const out = placeStreetCrowd({ count, d, fontSize, view, points, avoid });
    return { out, avoid, view, count, points, boxes: out.map((s) => crowdBox(s.x, s.y, d, fontSize)) };
}

export function createStreetCrowdPlacementSuite(): TestSuite {
    const suite = new TestSuite('StreetCrowdPlacement (街坊／路人落點)');

    for (const [w, h] of [[390, 844], [844, 390]]) {
        suite.test(`${w}x${h}：互不重疊、不壓武將與店名`, () => {
            const s = scene(w, h);
            // 橫版站滿六位武將時路面只剩 8 位，多的一位路人不上場
            assert.equals(h > w ? s.count : s.count - 1, s.out.length);
            s.boxes.forEach((a, i) => {
                assert.isTrue(!s.avoid.some((r) => rectsOverlap(a, r)), `第 ${i} 位壓到避讓框`);
                assert.isTrue(!s.boxes.some((b, j) => j !== i && rectsOverlap(a, b)), `第 ${i} 位與別人重疊`);
            });
        });
    }

    // 底圖上不能站的區塊（地圖單位 x0, y0, x1, y1）
    const PORTRAIT_BLOCKS = [[55, 578, 340, 720], [95, 405, 320, 550], [322, 405, 400, 545], [0, 225, 90, 405], [97, 125, 395, 316]];
    const LANDSCAPE_BLOCKS = [[0, 120, 895, 300], [1110, 120, 2048, 300], [0, 405, 895, 545], [1105, 405, 2048, 545], [385, 312, 840, 385], [1310, 312, 1790, 385]];
    for (const [name, points, blocks] of [['直版', ROAD_POINTS_PORTRAIT, PORTRAIT_BLOCKS], ['橫版', ROAD_POINTS_LANDSCAPE, LANDSCAPE_BLOCKS]] as const) {
        suite.test(`${name}：路面點不落在建築、舞台、攤位上`, () => {
            for (const [x, y] of points) assert.isTrue(!blocks.some((b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]), `${x},${y}`);
        });
    }

    for (const [w, h] of [[390, 844], [844, 390]]) {
        suite.test(`${w}x${h}：街坊與狗只站路面點，不壓屋頂招牌與店名牌`, () => {
            const s = scene(w, h);
            const fit = longStreetFit(longStreetWorldWidth(w, h), h);
            const rect = (x: number, y: number, bw: number, bh: number) => ({ x: fit.x + x * fit.k, y: fit.y + y * fit.k, w: bw * fit.k, h: bh * fit.k });
            const signs = plateRects(w, h);
            // 直版開場那一屏屋頂上畫的招牌：客棧、布莊、戲台
            if (h > w) signs.push(rect(198, 678, 72, 35), rect(172, 482, 83, 48), rect(220, 250, 90, 45));
            for (const p of s.out) {
                assert.isTrue(s.points.some((q) => q.x === p.x && q.y === p.y), '不在路面點上');
            }
            s.boxes.forEach((a, i) => assert.isTrue(!signs.some((r) => rectsOverlap(a, r)), `第 ${i} 位壓到招牌`));
        });
    }

    suite.test('直版：進街畫面內至少 4 位', () => {
        const s = scene(390, 844);
        const seen = s.boxes.filter((b) => b.x >= s.view.x && b.x + b.w <= s.view.x + s.view.w).length;
        assert.isTrue(seen >= 4, `只看得到 ${seen} 位`);
    });

    // 前四位＝街坊；店名牌用實機長度（兩三字店名加「・打烊」）。武將四位以上時中段站滿，只要求左右
    for (const [w, h] of [[390, 844], [360, 640], [430, 932]]) {
        suite.test(`${w}x${h}：街坊左右都有人、前後錯開；武將兩位以下時中間也有`, () => {
            for (let n = 0; n <= GENERALS.length; n++) {
                const s = scene(w, h, GENERALS.slice(0, n), '客棧・打烊');
                const four = s.out.slice(0, 4);
                const third = (p: { x: number }) => Math.floor((p.x - s.view.x) / (s.view.w / 3));
                assert.isTrue(four.some((p) => third(p) === 0), `n=${n} 左邊沒人`);
                assert.isTrue(four.some((p) => third(p) === 2), `n=${n} 右邊沒人`);
                if (n === 0 || n === 2) assert.isTrue(four.some((p) => third(p) === 1), `n=${n} 中間沒人`);
                assert.isTrue(new Set(four.map((p) => Math.round(p.y))).size >= 2, `n=${n} 排成一橫線`);
                s.boxes.forEach((a, i) => {
                    assert.isTrue(!s.avoid.some((r) => rectsOverlap(a, r)), `n=${n} 第 ${i} 位壓到避讓框`);
                    assert.isTrue(!s.boxes.some((b, j) => j !== i && rectsOverlap(a, b)), `n=${n} 第 ${i} 位重疊`);
                });
            }
        });
    }

    for (const [w, h] of [[390, 844], [844, 390]]) {
        suite.test(`${w}x${h}：環形選單不壓街坊／路人／狗的頭，也不蓋跳過鈕`, () => {
            const d = passerbyDiameter(w, h);
            const rects = scene(w, h).out.map((s) => ({ x: s.x - d / 2, y: s.y, w: d, h: d }))
                // 只留畫面內的
                .filter((r) => r.x + r.w > -w / 2 && r.x < w / 2);
            const heads = rectHeadCircles(rects);
            const skip = { x: w / 2 - 92, y: -h * 0.2, w: 80, h: 46 };
            const head = { x: 0, y: -h * 0.2, r: bigHeadSize(h) * 0.56 };
            const ring = ringLayout({ head, area: { x: -w / 2, y: -h / 2 + h * 0.16, w, h: h * 0.7 }, keepOut: [skip], keepOutCircles: heads, count: 6, unit: 1, maxR: 100 });
            assert.equals(6, ring.buttons.length);
            for (const b of ring.buttons) {
                const c = { x: b.x, y: b.y, r: ring.d / 2 };
                assert.isTrue(!heads.some((k) => circlesHit(c, k)), '壓到頭');
                assert.isTrue(!circleHitsRect(c, skip), '蓋到跳過鈕');
            }
        });
    }

    return suite;
}
if (require.main === module) {
    createStreetCrowdPlacementSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                const mark = r.passed ? 'PASS' : 'FAIL';
                console.log(`[${mark}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed === 0 ? 0 : 1);
        });
}

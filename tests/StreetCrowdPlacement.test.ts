/** StreetCrowdPlacement — 實拍畫面（直 390x844、橫 844x390）：街坊／路人／狗不疊、不壓武將與店名、直版進街看得到 */
import { assert, TestSuite } from './TestRunner';
import { passerbyDiameter, passerbyMaxVisible } from '../assets/scripts/ui/civilian/CivilianStreetLayer';
import { rectsOverlap, type TalkRect } from '../assets/scripts/ui/civilian/PasserbyTalkModel';
import { bigHeadSize, bigHeadTagPx, longStreetFeetBand, longStreetWorldWidth } from '../assets/scripts/ui/life/LifeStreetStyle';
import { landscapeHeadBand, spreadLandscapeHeads, spreadPortraitHeads } from '../assets/scripts/ui/life/LifeStreetSpread';
import { crowdBox, generalYardRect, placeStreetCrowd, rectHeadCircles } from '../assets/scripts/ui/life/StreetCrowdPlacement';
import { circleHitsRect, circlesHit, ringLayout } from '../assets/scripts/ui/life/LifeRingMenuModel';

const GENERALS = ['a', 'b', 'c', 'd', 'e', 'f'];

function scene(w: number, h: number) {
    const portrait = h > w;
    const world = longStreetWorldWidth(w, h);
    const band = portrait ? longStreetFeetBand(world, h, bigHeadTagPx(w, h), true) : landscapeHeadBand(h);
    const spots = portrait ? spreadPortraitHeads(GENERALS, w, h, world, band) : spreadLandscapeHeads(GENERALS, w, h, band);
    const size = bigHeadSize(h);
    const avoid: TalkRect[] = Object.keys(spots).map((k) => generalYardRect(spots[k], size, bigHeadTagPx(w, h), 44));
    // 店名牌：腳站帶上方一塊
    avoid.push({ x: -world / 2, y: h * 0.12, w, h: 24 });
    const view = { x: portrait ? -world / 2 : -w / 2, w };
    const d = passerbyDiameter(w, h);
    const fontSize = Math.max(18, Math.round(d * 0.3));
    const count = passerbyMaxVisible(w, h) + 1;
    const out = placeStreetCrowd({ count, d, fontSize, view, world: { x: -world / 2, w: world }, minY: -h * 0.3, maxTop: h * 0.3, baseY: band.bottom, avoid });
    return { out, avoid, view, count, boxes: out.map((s) => crowdBox(s.x, s.y, d, fontSize)) };
}

export function createStreetCrowdPlacementSuite(): TestSuite {
    const suite = new TestSuite('StreetCrowdPlacement (街坊／路人落點)');

    for (const [w, h] of [[390, 844], [844, 390]]) {
        suite.test(`${w}x${h}：全部排得下、互不重疊、不壓武將與店名`, () => {
            const s = scene(w, h);
            assert.equals(s.count, s.out.length);
            s.boxes.forEach((a, i) => {
                assert.isTrue(!s.avoid.some((r) => rectsOverlap(a, r)), `第 ${i} 位壓到避讓框`);
                assert.isTrue(!s.boxes.some((b, j) => j !== i && rectsOverlap(a, b)), `第 ${i} 位與別人重疊`);
            });
        });
    }

    suite.test('直版：進街畫面內至少 4 位', () => {
        const s = scene(390, 844);
        const seen = s.boxes.filter((b) => b.x >= s.view.x && b.x + b.w <= s.view.x + s.view.w).length;
        assert.isTrue(seen >= 4, `只看得到 ${seen} 位`);
    });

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

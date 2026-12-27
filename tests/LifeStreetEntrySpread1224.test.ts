/** 進街當下：6 位武將的頭與名牌互不重疊、不壓浮層與店名牌，街坊在場（直 390x844、橫 844x390） */
import { assert, TestSuite } from './TestRunner';
import mapJson from '../assets/resources/data/life-market-street.json';
import { signBox, type MarketMapFile } from '../assets/scripts/ui/life/LifeMarketMapModel';
import { passerbyDiameter } from '../assets/scripts/ui/civilian/CivilianStreetLayer';
import { rectsOverlap, type TalkRect } from '../assets/scripts/ui/civilian/PasserbyTalkModel';
import { landscapeHeadBand, spreadLandscapeHeads, spreadPortraitHeads } from '../assets/scripts/ui/life/LifeStreetSpread';
import { clearance, type MotionField } from '../assets/scripts/ui/life/LifeStreetMotion';
import { bigHeadSize, bigHeadTagPx, LONG_STREET, longStreetFeetBand, longStreetFit, longStreetWorldWidth } from '../assets/scripts/ui/life/LifeStreetStyle';
import { crowdBox, generalYardRect, placeStreetCrowd, roadSpots, walkBandAvoid } from '../assets/scripts/ui/life/StreetCrowdPlacement';
import { layoutBottomRow, layoutFindButton } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { encounterBarRect, layoutMailEnvelope } from '../assets/scripts/ui/life/LifeMailEnvelopeLayout';
import { festivalEntryRect } from '../assets/scripts/ui/life/LifeFestivalPlay';
import { streetTopBarH, uiUnitH } from '../assets/scripts/ui/life/LifePortraitLayout';

export function createLifeStreetEntrySpread1224Suite(): TestSuite {
    const suite = new TestSuite('LifeStreetEntrySpread1224（進街初始站位）');

    for (const [w, h] of [[390, 844], [844, 390]]) {
        suite.test(`${w}x${h}：6 位初始位置不重疊、不壓浮層與店名牌，街坊在場`, () => {
            const portrait = h > w;
            const world = longStreetWorldWidth(w, h);
            const fit = longStreetFit(world, h);
            const band = portrait ? longStreetFeetBand(world, h, bigHeadTagPx(w, h), true) : landscapeHeadBand(h);
            const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
            const spots = portrait ? spreadPortraitHeads(ids, w, h, world, band) : spreadLandscapeHeads(ids, w, h, band);
            const d = bigHeadSize(h);
            const tag = bigHeadTagPx(w, h);
            // 街座標：頭（含彈跳）加名牌
            const boxes: TalkRect[] = ids.map((id) => ({ x: spots[id].x - d / 2, y: spots[id].y - tag, w: d, h: tag + d * 1.14 }));
            const panX = portrait ? (world - w) / 2 : 0;
            const toWorld = (r: TalkRect): TalkRect => ({ x: r.x - panX, y: r.y, w: r.w, h: r.h });
            const bar = encounterBarRect(w, h, uiUnitH(w, h), portrait);
            const find = layoutFindButton(w, h, []);
            const mail = layoutMailEnvelope(w, h, find, [bar]);
            const plates = (mapJson as unknown as MarketMapFile).shops.filter((s) => s.spot).map((s) => {
                const b = signBox(s, '論道茶館・打烊', LONG_STREET);
                return { x: fit.x + b.x * fit.k, y: fit.y + b.y * fit.k, w: b.w * fit.k, h: b.h * fit.k };
            });
            // 橫拿鏡頭另有倍率與上下位移，世界座標不能直接比店名牌；這裡只比直拿
            const solid = [bar, find, mail, festivalEntryRect(w, h, find.y + find.h + 12, mail),
                ...layoutBottomRow(w, h, portrait ? [0.36, 0.3] : [0.17, 0.105]).others].map(toWorld).concat(portrait ? plates : []);
            boxes.forEach((a, i) => {
                const x = a.x + panX;
                assert.isTrue(x >= -w / 2 && x + a.w <= w / 2 && a.y + a.h <= h / 2 - streetTopBarH(w, h), `第 ${i} 位出畫面`);
                assert.isTrue(!solid.some((r) => rectsOverlap(a, r)), `第 ${i} 位壓浮層或店名牌`);
                boxes.slice(i + 1).forEach((b) => assert.isTrue(!rectsOverlap(a, b), `第 ${i} 位與別人重疊`));
            });
            const rd = passerbyDiameter(w, h);
            const fs = Math.max(18, Math.round(rd * 0.3));
            const avoid = plates.concat(ids.map((id) => generalYardRect(spots[id], d, tag, 44)), portrait ? [walkBandAvoid(band, d, tag)] : []);
            const residents = placeStreetCrowd({ count: 5, d: rd, fontSize: fs, view: { x: portrait ? -world / 2 : -w / 2, w }, points: roadSpots(portrait, world, h), avoid, named: portrait ? 2 : 0 });
            // 街坊名字（圓框正下方一行）不壓到別人的頭
            residents.slice(0, 2).forEach((p, i) => {
                const name = { x: p.x - fs * 1.5, y: p.y - fs - 4, w: fs * 3, h: fs + 4 };
                assert.isTrue(!residents.some((q, j) => j !== i && rectsOverlap(name, { x: q.x - rd / 2, y: q.y, w: rd, h: rd })), `第 ${i} 位名字壓到頭`);
            });
            assert.isTrue(residents.length >= 5, `街坊與狗只排得下 ${residents.length}`);
            // 名字整行在圓框下方，且算進佔位框
            assert.isTrue(crowdBox(0, 0, rd, fs, true).y <= -(fs + 4));
        });
    }

    suite.test('直拿：同排隔一個頭寬；前後兩排進街不算擠（不必走開）', () => {
        const [w, h] = [390, 844];
        const world = longStreetWorldWidth(w, h);
        const spots = spreadPortraitHeads(['a', 'b', 'c', 'd', 'e', 'f'], w, h, world, longStreetFeetBand(world, h, bigHeadTagPx(w, h), true));
        const d = bigHeadSize(h);
        assert.isTrue(spots.c.x - spots.a.x >= d * 2);
        const field: MotionField = { x0: -900, x1: 900, y0: 0, y1: 60, bodyW: () => d * 2, depth: Math.abs(spots.b.y - spots.a.y) - 1, doors: [], viewL: -195, viewR: 195 };
        const all = Object.keys(spots).map((k) => spots[k]);
        all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.isTrue(clearance(field, a.x, a.y, b.x, b.y) >= -1, `第 ${i} 位被判太擠`)));
    });

    return suite;
}
if (require.main === module) {
    createLifeStreetEntrySpread1224Suite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                console.log(`[${r.passed ? 'PASS' : 'FAIL'}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed === 0 ? 0 : 1);
        });
}

/** 直拿大街：武將彼此隔開、街坊不站武將走動帶、中段有街坊（直 390x844、橫 844x390） */
import { TestSuite, assert } from './TestRunner';
import mapJson from '../assets/resources/data/life-market-street.json';
import { signBox, type MarketMapFile } from '../assets/scripts/ui/life/LifeMarketMapModel';
import { crowdBox, placeStreetCrowd, roadSpots, topBarAvoid, walkBandAvoid } from '../assets/scripts/ui/life/StreetCrowdPlacement';
import { PORTRAIT_HEAD_GAP_REL, landscapeHeadBand, spreadLandscapeHeads } from '../assets/scripts/ui/life/LifeStreetSpread';
import { meetingSpots } from '../assets/scripts/ui/life/LifeStreetMotion';
import { bigHeadSize, bigHeadTagPx, LONG_STREET, LONG_STREET_PLAZA, longStreetFit, longStreetWorldWidth } from '../assets/scripts/ui/life/LifeStreetStyle';
import { streetTopBarH } from '../assets/scripts/ui/life/LifePortraitLayout';

export function createLifeStreetPortraitGap1228Suite(): TestSuite {
    const suite = new TestSuite('LifeStreetPortraitGap1228（直拿不疊人）');

    suite.test('直拿：聊天兩人中間隔一個頭寬；中段有街坊、沒人站走動帶', () => {
        const [w, h] = [390, 844];
        const head = bigHeadSize(h);
        const field = { x0: -900, x1: 900, y0: 0, y1: 60, bodyW: () => head * PORTRAIT_HEAD_GAP_REL, doors: [], viewL: -195, viewR: 195 };
        const walker = { x: 0, y: 0 } as Parameters<typeof meetingSpots>[1];
        const m = meetingSpots(field, walker, walker)!;
        assert.isTrue(m.bx - m.ax >= head * 2, `間距 ${m.bx - m.ax}`);

        const worldW = longStreetWorldWidth(w, h);
        const fit = longStreetFit(worldW, h);
        const d = head * 0.98;
        const plates = (mapJson as unknown as MarketMapFile).shops.filter((s) => s.spot).map((s) => {
            const b = signBox(s, '客棧', LONG_STREET);
            return { x: fit.x + b.x * fit.k, y: fit.y + b.y * fit.k, w: b.w * fit.k, h: b.h * fit.k };
        });
        const walk = walkBandAvoid({ bottom: fit.y + LONG_STREET_PLAZA.bottom * fit.k, top: fit.y + LONG_STREET_PLAZA.top * fit.k }, head, bigHeadTagPx(w, h));
        const spots = placeStreetCrowd({
            count: 4, d, fontSize: 18, view: { x: -worldW / 2, w }, points: roadSpots(true, worldW, h),
            avoid: plates.concat(topBarAvoid(h, 1, 0, streetTopBarH(w, h)), walk),
        });
        const xs = spots.map((p) => p.x + worldW / 2);
        assert.isTrue(xs.some((x) => x > w / 3 && x < w * 2 / 3), `中段沒人 ${xs.map(Math.round)}`);
        assert.isTrue(spots.every((p) => { const b = crowdBox(p.x, p.y, d, 18); return b.y >= walk.y + walk.h || b.y + b.h <= walk.y; }), '站進走動帶');
    });

    suite.test('橫拿：三位武將的頭中間至少隔一個頭寬', () => {
        const spots = Object.values(spreadLandscapeHeads(['a', 'b', 'c'], 844, 390, landscapeHeadBand(390))).map((s) => s.x).sort((a, b) => a - b);
        assert.isTrue(spots.every((x, i) => i === 0 || x - spots[i - 1] >= bigHeadSize(390) * 2), `${spots}`);
    });

    return suite;
}

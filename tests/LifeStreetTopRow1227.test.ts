/** 街坊不被上方標題列切掉（直 390x844、橫 844x390，含上下滑到頂） */
import { TestSuite, assert } from './TestRunner';
import { crowdBox, placeStreetCrowd, roadSpots, topBarAvoid } from '../assets/scripts/ui/life/StreetCrowdPlacement';
import { streetTopBarH } from '../assets/scripts/ui/life/LifePortraitLayout';
import { camMaxY, streetCamZoom } from '../assets/scripts/ui/life/LifeStreetCamera';
import { bigHeadSize } from '../assets/scripts/ui/life/LifeStreetStyle';

export function createLifeStreetTopRow1227Suite(): TestSuite {
    const suite = new TestSuite('LifeStreetTopRow1227（上方列不切街坊）');

    suite.test('直橫：進街與拉到最上緣，站位都不在標題列底下', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const portrait = h > w;
            const k = streetCamZoom(w, h);
            const camY = camMaxY(h, k);
            const bar = streetTopBarH(w, h);
            const worldW = portrait ? h * (2048 / 768) : w;
            const d = bigHeadSize(h);
            const spots = placeStreetCrowd({
                count: 20, d, fontSize: 18, avoid: topBarAvoid(h, k, camY, bar),
                view: { x: -w / 2 / k, w: w / k }, points: roadSpots(portrait, worldW, h),
            });
            assert.isTrue(spots.length >= 4, `${w}x${h} 站得下 ${spots.length}`);
            for (const p of spots) {
                const box = crowdBox(p.x, p.y, d, 18);
                const top = box.y + box.h;
                const entryBar = (h / 2 - bar - camY) / k;
                assert.isTrue(top <= entryBar || box.y >= entryBar + bar / k, `${w}x${h} 進街被切`);
                assert.isTrue(top <= h / 2 - bar / k, `${w}x${h} 拉到頂仍被切`);
            }
        }
    });

    return suite;
}

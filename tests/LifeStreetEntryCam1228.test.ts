/** 進街初始畫面：店名牌不被標題列切（直 390x844、橫 844x390） */
import { TestSuite, assert } from './TestRunner';
import mapJson from '../assets/resources/data/life-market-street.json';
import { signBox, type MarketMapFile } from '../assets/scripts/ui/life/LifeMarketMapModel';
import { camMaxY, entryCamY, streetCamZoom } from '../assets/scripts/ui/life/LifeStreetCamera';
import { LONG_STREET, longStreetFit, longStreetWorldWidth } from '../assets/scripts/ui/life/LifeStreetStyle';
import { streetTopBarH } from '../assets/scripts/ui/life/LifePortraitLayout';

export function createLifeStreetEntryCam1228Suite(): TestSuite {
    const suite = new TestSuite('LifeStreetEntryCam1228（進街不切店招）');

    suite.test('直橫：畫面上的店名牌都完整在標題列下方', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const fit = longStreetFit(longStreetWorldWidth(w, h), h);
            const plates = (mapJson as unknown as MarketMapFile).shops.filter((s) => s.spot).map((s) => {
                const b = signBox(s, '藥鋪', LONG_STREET);
                return { x: fit.x + b.x * fit.k, y: fit.y + b.y * fit.k, w: b.w * fit.k, h: b.h * fit.k };
            });
            const k = streetCamZoom(w, h);
            const bar = streetTopBarH(w, h);
            const y = entryCamY(h, k, bar, plates);
            assert.isTrue(Math.abs(y) <= camMaxY(h, k), `${w}x${h} 在可拉範圍內`);
            if (h > w) continue; // 直拿不移鏡
            assert.isTrue(plates.every((p) => p.y * k + y >= h / 2 || (p.y + p.h) * k + y <= h / 2 - bar), `${w}x${h} y=${y}`);
        }
    });

    return suite;
}

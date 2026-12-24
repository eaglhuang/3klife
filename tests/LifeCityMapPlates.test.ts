/** LifeCityMapPlates — 直式城市地圖七區名牌：字級夠大、字寬不超框、名牌互不重疊、不出地圖 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { portraitPlateFontPx, plateSize, platesOverlap, portraitZonePlates, PlateSpec } from '../assets/scripts/ui/life/LifeCityMapPlates';
import { CITY_ZONES, fitMap, spotsInZone } from '../assets/scripts/core/life/citymap/LifeCityZones';
import { textWidthEm } from '../assets/scripts/ui/life/BuildingSignModel';
import type { CityMapData } from '../assets/scripts/core/life/citymap/LifeCityMap';

const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', rel), 'utf8'));
const city = read('life-city-map.luoyang.json') as CityMapData;
const areasJson = read('life-city-map-areas.json');
const ZH_HERE = '你在這裡';

/** 與 LifeCityMapPanel.renderWorld 同一套地圖框：頂端留 9% 標題列，地圖等比塞進剩下的區域 */
function mapBox(w: number, h: number) {
    const barH = h * 0.09;
    const size = fitMap(areasJson.portrait.imageWidth, areasJson.portrait.imageHeight, w, h - barH);
    const x0 = (w - size.w) / 2;
    const y0 = (h - barH - size.h) / 2;
    return { x0, y0, w: size.w, h: size.h };
}

function platesAt(w: number, h: number): { plates: PlateSpec[]; font: number } {
    const font = portraitPlateFontPx(w, h);
    const labelOf = (id: string): string => `${CITY_ZONES.find((z) => z.id === id)!.zh} ${spotsInZone(city, id).length} 處`;
    return { plates: portraitZonePlates(areasJson.portrait.areas, mapBox(w, h), labelOf, ZH_HERE, font), font };
}

export function createLifeCityMapPlatesSuite(): TestSuite {
    const suite = new TestSuite('LifeCityMapPlates（直式城市地圖名牌）');

    suite.test('直式字級至少 14px，412 寬約 16px', () => {
        assert.isTrue(portraitPlateFontPx(412, 892) >= 16 - 0.01, '412 寬要 16px');
        assert.isTrue(portraitPlateFontPx(360, 780) >= 14, '窄機不低於 14px');
        assert.isTrue(portraitPlateFontPx(1, 1) === 14, '下限 14px');
    });

    for (const [w, h] of [[412, 892], [390, 844], [360, 780]] as const) {
        const tag = `${w}x${h}`;

        suite.test(`${tag} 七區名牌＋你在這裡：字寬不超框、名牌在地圖內`, () => {
            const { plates, font } = platesAt(w, h);
            const box = mapBox(w, h);
            assert.equals(plates.length, CITY_ZONES.length + 1, `${tag} 名牌數`);
            for (const p of plates) {
                assert.isTrue(p.fontPx === font && p.h >= font * 2 - 0.01, `${tag} ${p.key} 字級/高`);
                assert.isTrue(textWidthEm(p.text) * font + 16 <= p.w + 0.5, `${tag} ${p.key} 字寬超框`);
                assert.isTrue(p.cx - p.w / 2 >= box.x0 - 0.5 && p.cx + p.w / 2 <= box.x0 + box.w + 0.5, `${tag} ${p.key} 出地圖左右`);
                assert.isTrue(p.cy - p.h / 2 >= box.y0 - 0.5 && p.cy + p.h / 2 <= box.y0 + box.h + 0.5, `${tag} ${p.key} 出地圖上下`);
            }
        });

        suite.test(`${tag} 名牌互不重疊`, () => {
            const { plates } = platesAt(w, h);
            for (let i = 0; i < plates.length; i++) {
                for (let j = i + 1; j < plates.length; j++) {
                    assert.isTrue(!platesOverlap(plates[i], plates[j]), `${tag} ${plates[i].key} 疊到 ${plates[j].key}`);
                }
            }
        });
    }

    suite.test('plateSize：寬隨字寬，英數半寬', () => {
        const zh = plateSize('官署區', 16);
        const en = plateSize('Gov', 16);
        assert.equals(3 * 16 + 16, zh.w, '三個中文字＝48px＋左右 8px');
        assert.isTrue(en.w < zh.w, '英數比同字數中文窄');
        assert.equals(32, zh.h, '高＝字級的兩倍');
    });

    return suite;
}
